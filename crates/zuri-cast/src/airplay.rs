//! AirPlay 1 (RAOP) unencrypted L16/44100/2 PCM audio streaming over RTSP + RTP/UDP.
//!
//! Works with open/unencrypted RAOP receivers advertising `et=0` (e.g. Shairport Sync
//! and compatible LAN speakers). Receivers that strictly require RSA-AES (`et=1`) or
//! AirPlay 2 HomeKit transient pairing report a clear error.

use crate::discovery::CastDevice;
use crate::stream::{AudioFormat, Capture, SampleQueue, local_ip_towards};
use std::net::{IpAddr, SocketAddr};
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpStream, UdpSocket};
use tokio::sync::oneshot;

const RAOP_SAMPLE_RATE: u32 = 44_100;
const RAOP_CHANNELS: u16 = 2;
const FRAMES_PER_PACKET: usize = 352;
const RTP_PAYLOAD_TYPE_L16: u8 = 96;

/// Returns true when the receiver's `et` TXT field allows unencrypted (`0`) streaming.
pub fn supports_unencrypted(et: &str) -> bool {
    let trimmed = et.trim();
    if trimmed.is_empty() {
        return true;
    }
    trimmed.split(',').any(|part| part.trim() == "0")
}

/// Runs a RAOP RTSP + RTP session until stopped or the peer closes the connection.
pub async fn run(
    device: &CastDevice,
    capture: &Capture,
    mut stop: oneshot::Receiver<()>,
    on_playing: impl FnOnce(),
) -> Result<(), String> {
    if !supports_unencrypted(&device.raop_encryption) {
        return Err(format!(
            "{} requires encrypted AirPlay pairing (et={}), which is not yet supported.",
            device.name, device.raop_encryption
        ));
    }

    let local_ip = local_ip_towards(device.ip).await?;
    let rtsp_addr = SocketAddr::new(IpAddr::V4(device.ip), device.port);
    let mut rtsp = tokio::time::timeout(Duration::from_secs(5), TcpStream::connect(rtsp_addr))
        .await
        .map_err(|_| format!("Timed out connecting to AirPlay receiver {}", device.name))?
        .map_err(|e| format!("Could not connect to {}: {e}", device.name))?;

    let control_sock = UdpSocket::bind(SocketAddr::new(IpAddr::V4(local_ip), 0))
        .await
        .map_err(|e| e.to_string())?;
    let timing_sock = UdpSocket::bind(SocketAddr::new(IpAddr::V4(local_ip), 0))
        .await
        .map_err(|e| e.to_string())?;
    let audio_sock = UdpSocket::bind(SocketAddr::new(IpAddr::V4(local_ip), 0))
        .await
        .map_err(|e| e.to_string())?;

    let control_port = control_sock.local_addr().map_err(|e| e.to_string())?.port();
    let timing_port = timing_sock.local_addr().map_err(|e| e.to_string())?.port();
    let rtsp_url = format!("rtsp://{local_ip}/1");
    let mut cseq = 1u32;

    // 1. OPTIONS
    let _ = rtsp_exchange(
        &mut rtsp,
        &format!(
            "OPTIONS * RTSP/1.0\r\nCSeq: {cseq}\r\nUser-Agent: Zuri/1.0\r\nDACP-ID: 1234567890ABCDEF\r\nActive-Remote: 123456789\r\n\r\n"
        ),
    )
    .await?;
    cseq += 1;

    // 2. ANNOUNCE (uncompressed 16-bit 44.1 kHz stereo PCM)
    let sdp = format!(
        "v=0\r\n\
o=iTunes 1 0 IN IP4 {local_ip}\r\n\
s=Zuri\r\n\
c=IN IP4 {}\r\n\
t=0 0\r\n\
m=audio 0 RTP/AVP {RTP_PAYLOAD_TYPE_L16}\r\n\
a=rtpmap:{RTP_PAYLOAD_TYPE_L16} L16/{RAOP_SAMPLE_RATE}/{RAOP_CHANNELS}\r\n\
a=min-latency:11025\r\n",
        device.ip
    );
    let _ = rtsp_exchange(
        &mut rtsp,
        &format!(
            "ANNOUNCE {rtsp_url} RTSP/1.0\r\nCSeq: {cseq}\r\nContent-Type: application/sdp\r\nContent-Length: {}\r\n\r\n{sdp}",
            sdp.len()
        ),
    )
    .await?;
    cseq += 1;

    // 3. SETUP
    let setup_resp = rtsp_exchange(
        &mut rtsp,
        &format!(
            "SETUP {rtsp_url} RTSP/1.0\r\nCSeq: {cseq}\r\nTransport: RTP/AVP/UDP;unicast;interleaved=0-1;mode=record;control_port={control_port};timing_port={timing_port}\r\n\r\n"
        ),
    )
    .await?;
    cseq += 1;

    let session_id = parse_header(&setup_resp, "session")
        .unwrap_or("1")
        .split(';')
        .next()
        .unwrap_or("1")
        .trim()
        .to_owned();
    let transport = parse_header(&setup_resp, "transport")
        .ok_or_else(|| "AirPlay receiver did not return a Transport header.".to_owned())?;
    let server_port = parse_transport_port(transport, "server_port")
        .ok_or_else(|| "AirPlay receiver did not return server_port.".to_owned())?;
    let server_addr = SocketAddr::new(IpAddr::V4(device.ip), server_port);

    // 4. RECORD
    let _ = rtsp_exchange(
        &mut rtsp,
        &format!(
            "RECORD {rtsp_url} RTSP/1.0\r\nCSeq: {cseq}\r\nSession: {session_id}\r\nRange: npt=0-\r\nRTP-Info: seq=0;rtptime=0\r\n\r\n"
        ),
    )
    .await?;
    cseq += 1;

    on_playing();

    let timing_task = tokio::spawn(respond_timing(timing_sock));
    let queue = capture.queue();
    let fmt = capture.format;
    let stream_res = stream_rtp(audio_sock, server_addr, queue, fmt, &mut stop).await;
    timing_task.abort();

    // 5. TEARDOWN (best effort)
    let _ = tokio::time::timeout(
        Duration::from_millis(800),
        rtsp.write_all(
            format!("TEARDOWN {rtsp_url} RTSP/1.0\r\nCSeq: {cseq}\r\nSession: {session_id}\r\n\r\n")
                .as_bytes(),
        ),
    )
    .await;

    stream_res
}

async fn rtsp_exchange(stream: &mut TcpStream, req: &str) -> Result<String, String> {
    stream
        .write_all(req.as_bytes())
        .await
        .map_err(|e| format!("RTSP write failed: {e}"))?;
    let mut buf = vec![0u8; 4096];
    let n = tokio::time::timeout(Duration::from_secs(4), stream.read(&mut buf))
        .await
        .map_err(|_| "RTSP response timed out.".to_owned())?
        .map_err(|e| format!("RTSP read failed: {e}"))?;
    if n == 0 {
        return Err("AirPlay receiver closed the RTSP connection.".to_owned());
    }
    let resp = String::from_utf8_lossy(&buf[..n]).into_owned();
    let status_line = resp.lines().next().unwrap_or("");
    if !status_line.contains(" 200 ") {
        return Err(format!("AirPlay RTSP error: {status_line}"));
    }
    Ok(resp)
}

pub fn parse_header<'a>(resp: &'a str, name: &str) -> Option<&'a str> {
    for line in resp.lines().skip(1) {
        if let Some((k, v)) = line.split_once(':')
            && k.trim().eq_ignore_ascii_case(name)
        {
            return Some(v.trim());
        }
    }
    None
}

pub fn parse_transport_port(transport: &str, key: &str) -> Option<u16> {
    for part in transport.split(';') {
        if let Some((k, v)) = part.trim().split_once('=')
            && k.trim().eq_ignore_ascii_case(key)
        {
            return v.trim().parse().ok();
        }
    }
    None
}

pub fn build_rtp_packet(seq: u16, timestamp: u32, ssrc: u32, pcm_stereo: &[i16]) -> Vec<u8> {
    let mut pkt = Vec::with_capacity(12 + pcm_stereo.len() * 2);
    pkt.push(0x80); // V=2
    pkt.push(RTP_PAYLOAD_TYPE_L16);
    pkt.extend_from_slice(&seq.to_be_bytes());
    pkt.extend_from_slice(&timestamp.to_be_bytes());
    pkt.extend_from_slice(&ssrc.to_be_bytes());
    for &sample in pcm_stereo {
        pkt.extend_from_slice(&sample.to_be_bytes());
    }
    pkt
}

async fn respond_timing(sock: UdpSocket) {
    let mut buf = [0u8; 64];
    let epoch = Instant::now();
    loop {
        let Ok((n, peer)) = sock.recv_from(&mut buf).await else {
            return;
        };
        if n < 32 {
            continue;
        }
        let now_us = epoch.elapsed().as_micros() as u64;
        let secs = (now_us / 1_000_000) as u32;
        let frac = ((now_us % 1_000_000) << 32) / 1_000_000;
        let mut reply = [0u8; 32];
        reply[0] = 0x80;
        reply[1] = 0xD3; // timing response
        reply[2..4].copy_from_slice(&7u16.to_be_bytes());
        reply[8..16].copy_from_slice(&buf[24..32]);
        reply[16..20].copy_from_slice(&secs.to_be_bytes());
        reply[20..24].copy_from_slice(&(frac as u32).to_be_bytes());
        reply[24..28].copy_from_slice(&secs.to_be_bytes());
        reply[28..32].copy_from_slice(&(frac as u32).to_be_bytes());
        let _ = sock.send_to(&reply, peer).await;
    }
}

async fn stream_rtp(
    sock: UdpSocket,
    target: SocketAddr,
    queue: SampleQueue,
    src_fmt: AudioFormat,
    stop: &mut oneshot::Receiver<()>,
) -> Result<(), String> {
    let interval_us = (FRAMES_PER_PACKET as u64 * 1_000_000) / u64::from(RAOP_SAMPLE_RATE);
    let mut ticker = tokio::time::interval(Duration::from_micros(interval_us));
    ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

    let mut seq = 1u16;
    let mut timestamp = 0u32;
    let ssrc = 0x5A55_5249u32; // "ZURI"
    let src_frames_needed =
        ((FRAMES_PER_PACKET as u64 * u64::from(src_fmt.sample_rate)) / u64::from(RAOP_SAMPLE_RATE))
            .max(1) as usize;
    let src_ch = usize::from(src_fmt.channels.max(1));

    loop {
        tokio::select! {
            _ = &mut *stop => return Ok(()),
            _ = ticker.tick() => {
                let pcm_out = drain_stereo_44k(&queue, src_frames_needed, src_ch);
                let pkt = build_rtp_packet(seq, timestamp, ssrc, &pcm_out);
                if let Err(e) = sock.send_to(&pkt, target).await {
                    return Err(format!("AirPlay RTP send failed: {e}"));
                }
                seq = seq.wrapping_add(1);
                timestamp = timestamp.wrapping_add(FRAMES_PER_PACKET as u32);
            }
        }
    }
}

fn drain_stereo_44k(queue: &SampleQueue, src_frames: usize, src_ch: usize) -> Vec<i16> {
    let needed_samples = src_frames * src_ch;
    let mut raw = Vec::with_capacity(needed_samples);
    {
        let mut q = queue.lock().expect("capture queue poisoned");
        let max_keep = needed_samples * 10;
        if q.len() > max_keep {
            let excess = q.len() - max_keep;
            q.drain(..excess);
        }
        let take = q.len().min(needed_samples);
        raw.extend(q.drain(..take));
    }
    raw.resize(needed_samples, 0);

    let mut out = Vec::with_capacity(FRAMES_PER_PACKET * 2);
    for i in 0..FRAMES_PER_PACKET {
        let src_idx = (i * src_frames) / FRAMES_PER_PACKET;
        let base = src_idx * src_ch;
        let left = raw[base];
        let right = if src_ch >= 2 { raw[base + 1] } else { left };
        out.push(left);
        out.push(right);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_unencrypted_raop_encryption_flags() {
        assert!(supports_unencrypted("0"));
        assert!(supports_unencrypted("0,1,3"));
        assert!(supports_unencrypted(""));
        assert!(!supports_unencrypted("1"));
        assert!(!supports_unencrypted("3,5"));
    }

    #[test]
    fn parses_rtsp_headers_and_transport_ports() {
        let resp = "RTSP/1.0 200 OK\r\nCSeq: 3\r\nSession: ABC123;timeout=60\r\nTransport: RTP/AVP/UDP;unicast;server_port=6000;control_port=6001\r\n\r\n";
        assert_eq!(parse_header(resp, "Session"), Some("ABC123;timeout=60"));
        let tr = parse_header(resp, "transport").unwrap();
        assert_eq!(parse_transport_port(tr, "server_port"), Some(6000));
        assert_eq!(parse_transport_port(tr, "control_port"), Some(6001));
    }

    #[test]
    fn builds_valid_rtp_l16_packet() {
        let pkt = build_rtp_packet(42, 1000, 7, &[0x0102, -1]);
        assert_eq!(pkt.len(), 16);
        assert_eq!(pkt[0], 0x80);
        assert_eq!(pkt[1], RTP_PAYLOAD_TYPE_L16);
        assert_eq!(u16::from_be_bytes([pkt[2], pkt[3]]), 42);
        assert_eq!(u32::from_be_bytes([pkt[4], pkt[5], pkt[6], pkt[7]]), 1000);
        assert_eq!(i16::from_be_bytes([pkt[12], pkt[13]]), 0x0102);
        assert_eq!(i16::from_be_bytes([pkt[14], pkt[15]]), -1);
    }
}
