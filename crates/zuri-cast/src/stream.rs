//! Captures what the laptop is playing and serves it as an endless 16-bit WAV stream.
//!
//! The server answers only the one speaker being cast to, on an unguessable path, and
//! only for the lifetime of a cast session.

use std::collections::VecDeque;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream, UdpSocket};
use tokio::sync::broadcast;
use tokio::task::JoinHandle;

const FRAME_MS: u32 = 20;
/// Captured audio older than this is dropped so latency cannot grow without bound.
const MAX_BACKLOG_MS: u32 = 250;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AudioFormat {
    pub sample_rate: u32,
    pub channels: u16,
}

impl AudioFormat {
    fn samples_per(&self, ms: u32) -> usize {
        (self.sample_rate / 1000 * ms) as usize * usize::from(self.channels)
    }

    /// RIFF header for an open-ended PCM stream.
    pub fn wav_header(&self) -> Vec<u8> {
        let block_align = self.channels * 2;
        let byte_rate = self.sample_rate * u32::from(block_align);
        let mut h = Vec::with_capacity(44);
        h.extend_from_slice(b"RIFF");
        h.extend_from_slice(&u32::MAX.to_le_bytes());
        h.extend_from_slice(b"WAVEfmt ");
        h.extend_from_slice(&16u32.to_le_bytes());
        h.extend_from_slice(&1u16.to_le_bytes()); // PCM
        h.extend_from_slice(&self.channels.to_le_bytes());
        h.extend_from_slice(&self.sample_rate.to_le_bytes());
        h.extend_from_slice(&byte_rate.to_le_bytes());
        h.extend_from_slice(&block_align.to_le_bytes());
        h.extend_from_slice(&16u16.to_le_bytes());
        h.extend_from_slice(b"data");
        h.extend_from_slice(&(u32::MAX - 36).to_le_bytes());
        h
    }
}

pub(crate) type SampleQueue = Arc<Mutex<VecDeque<i16>>>;

/// System-audio loopback capture. Dropping it stops the capture thread.
pub struct Capture {
    pub format: AudioFormat,
    queue: SampleQueue,
    stop_tx: std::sync::mpsc::Sender<()>,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl Drop for Capture {
    fn drop(&mut self) {
        let _ = self.stop_tx.send(());
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

impl Capture {
    /// Starts WASAPI loopback on the default output device (what you hear, never the mic).
    #[cfg(windows)]
    pub fn start() -> Result<Self, String> {
        use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};

        let queue: SampleQueue = Arc::new(Mutex::new(VecDeque::new()));
        let (stop_tx, stop_rx) = std::sync::mpsc::channel::<()>();
        let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<AudioFormat, String>>();
        let q = queue.clone();

        // The cpal stream is not Send on every backend, so it lives on its own thread.
        let thread = std::thread::Builder::new()
            .name("zuri-cast-capture".into())
            .spawn(move || {
                let built = (|| {
                    let device = cpal::default_host()
                        .default_output_device()
                        .ok_or("No audio output device found")?;
                    let supported = device
                        .default_output_config()
                        .map_err(|e| format!("Audio device unavailable: {e}"))?;
                    let config = supported.config();
                    let format = AudioFormat {
                        sample_rate: config.sample_rate,
                        channels: config.channels,
                    };
                    let cap = format.samples_per(1000);
                    let push = move |q: &SampleQueue, samples: &mut dyn Iterator<Item = i16>| {
                        let mut q = q.lock().expect("capture queue poisoned");
                        q.extend(samples);
                        let excess = q.len().saturating_sub(cap);
                        q.drain(..excess);
                    };
                    let err = |e| tracing::warn!("loopback capture error: {e}");
                    let stream = match supported.sample_format() {
                        cpal::SampleFormat::F32 => {
                            let q = q.clone();
                            device.build_input_stream::<f32, _, _>(
                                config,
                                move |data, _| {
                                    push(
                                        &q,
                                        &mut data
                                            .iter()
                                            .map(|s| (s.clamp(-1.0, 1.0) * 32767.0) as i16),
                                    )
                                },
                                err,
                                None,
                            )
                        }
                        cpal::SampleFormat::I16 => {
                            let q = q.clone();
                            device.build_input_stream::<i16, _, _>(
                                config,
                                move |data, _| push(&q, &mut data.iter().copied()),
                                err,
                                None,
                            )
                        }
                        other => return Err(format!("Unsupported audio format {other:?}")),
                    }
                    .map_err(|e| format!("Could not capture system audio: {e}"))?;
                    stream
                        .play()
                        .map_err(|e| format!("Could not start audio capture: {e}"))?;
                    Ok::<_, String>((stream, format))
                })();
                match built {
                    Ok((stream, format)) => {
                        let _ = ready_tx.send(Ok(format));
                        let _ = stop_rx.recv();
                        drop(stream);
                    }
                    Err(e) => {
                        let _ = ready_tx.send(Err(e));
                    }
                }
            })
            .map_err(|e| e.to_string())?;

        let format = ready_rx
            .recv()
            .map_err(|_| "Audio capture thread exited".to_owned())??;
        Ok(Self {
            format,
            queue,
            stop_tx,
            thread: Some(thread),
        })
    }

    #[cfg(not(windows))]
    pub fn start() -> Result<Self, String> {
        Err("Casting laptop audio is only supported on Windows".to_owned())
    }

    pub(crate) fn queue(&self) -> SampleQueue {
        self.queue.clone()
    }
}

/// Serves the captured audio over HTTP to exactly one peer. Dropping it stops serving.
pub struct StreamServer {
    pub url: String,
    tasks: Vec<JoinHandle<()>>,
}

impl Drop for StreamServer {
    fn drop(&mut self) {
        for t in &self.tasks {
            t.abort();
        }
    }
}

impl StreamServer {
    pub async fn start(capture: &Capture, peer: Ipv4Addr) -> Result<Self, String> {
        let local_ip = local_ip_towards(peer).await?;
        let listener = TcpListener::bind(SocketAddr::new(IpAddr::V4(local_ip), 0))
            .await
            .map_err(|e| format!("Could not open stream port: {e}"))?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let path = format!("/{}.wav", random_token()?);
        let url = format!("http://{local_ip}:{port}{path}");

        let format = capture.format;
        let (frames_tx, _) = broadcast::channel::<Arc<[u8]>>(64);
        let pacer = tokio::spawn(pace_frames(
            capture.queue.clone(),
            format,
            frames_tx.clone(),
        ));
        let header: Arc<[u8]> = format.wav_header().into();
        let acceptor = tokio::spawn(async move {
            while let Ok((sock, addr)) = listener.accept().await {
                if addr.ip() != IpAddr::V4(peer) {
                    continue; // drop connections from anyone but the target speaker
                }
                let frames = frames_tx.subscribe();
                let header = header.clone();
                let path = path.clone();
                tokio::spawn(async move {
                    let _ = serve(sock, &path, &header, frames).await;
                });
            }
        });
        Ok(Self {
            url,
            tasks: vec![pacer, acceptor],
        })
    }
}

/// Emits exactly one 20 ms frame per tick, padding with silence when the laptop is quiet
/// (WASAPI loopback delivers nothing during silence, which would stall the speaker).
async fn pace_frames(queue: SampleQueue, format: AudioFormat, tx: broadcast::Sender<Arc<[u8]>>) {
    let frame = format.samples_per(FRAME_MS);
    let backlog = format.samples_per(MAX_BACKLOG_MS);
    let mut tick = tokio::time::interval(Duration::from_millis(u64::from(FRAME_MS)));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Burst);
    loop {
        tick.tick().await;
        let mut bytes = Vec::with_capacity(frame * 2);
        {
            let mut q = queue.lock().expect("capture queue poisoned");
            let excess = q.len().saturating_sub(backlog + frame);
            q.drain(..excess);
            let take = q.len().min(frame);
            for s in q.drain(..take) {
                bytes.extend_from_slice(&s.to_le_bytes());
            }
        }
        bytes.resize(frame * 2, 0);
        let _ = tx.send(bytes.into());
    }
}

async fn serve(
    mut sock: TcpStream,
    path: &str,
    header: &[u8],
    mut frames: broadcast::Receiver<Arc<[u8]>>,
) -> std::io::Result<()> {
    let mut req = Vec::with_capacity(1024);
    let mut buf = [0u8; 1024];
    while !req.windows(4).any(|w| w == b"\r\n\r\n") {
        let n = tokio::time::timeout(Duration::from_secs(5), sock.read(&mut buf))
            .await
            .map_err(|_| std::io::ErrorKind::TimedOut)??;
        if n == 0 || req.len() > 8192 {
            return Ok(());
        }
        req.extend_from_slice(&buf[..n]);
    }
    let line = String::from_utf8_lossy(&req);
    let mut parts = line.split_whitespace();
    let (method, target) = (parts.next().unwrap_or(""), parts.next().unwrap_or(""));
    if target != path || !(method == "GET" || method == "HEAD") {
        return sock
            .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            .await;
    }
    sock.write_all(
        b"HTTP/1.1 200 OK\r\nContent-Type: audio/wav\r\nCache-Control: no-cache, no-store\r\nConnection: close\r\n\r\n",
    )
    .await?;
    if method == "HEAD" {
        return Ok(());
    }
    sock.set_nodelay(true)?;
    sock.write_all(header).await?;
    loop {
        match frames.recv().await {
            Ok(frame) => sock.write_all(&frame).await?,
            Err(broadcast::error::RecvError::Lagged(_)) => continue,
            Err(broadcast::error::RecvError::Closed) => return Ok(()),
        }
    }
}

/// The laptop's address on the interface that routes to `peer` (no packets are sent).
pub(crate) async fn local_ip_towards(peer: Ipv4Addr) -> Result<Ipv4Addr, String> {
    let sock = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0))
        .await
        .map_err(|e| e.to_string())?;
    sock.connect((peer, 9)).await.map_err(|e| e.to_string())?;
    match sock.local_addr().map_err(|e| e.to_string())?.ip() {
        IpAddr::V4(ip) if !ip.is_unspecified() => Ok(ip),
        _ => Err("No network route to the speaker".to_owned()),
    }
}

fn random_token() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wav_header_describes_16_bit_pcm() {
        let h = AudioFormat {
            sample_rate: 48_000,
            channels: 2,
        }
        .wav_header();
        assert_eq!(h.len(), 44);
        assert_eq!(&h[..4], b"RIFF");
        assert_eq!(u32::from_le_bytes(h[24..28].try_into().unwrap()), 48_000);
        assert_eq!(u32::from_le_bytes(h[28..32].try_into().unwrap()), 192_000);
        assert_eq!(u16::from_le_bytes(h[34..36].try_into().unwrap()), 16);
    }

    #[test]
    fn tokens_are_128_bit_hex() {
        let a = random_token().unwrap();
        assert_eq!(a.len(), 32);
        assert_ne!(a, random_token().unwrap());
    }

    #[tokio::test]
    async fn pacer_pads_silence_and_trims_backlog() {
        let format = AudioFormat {
            sample_rate: 1000,
            channels: 1,
        }; // 20 samples / frame
        let queue: SampleQueue = Arc::new(Mutex::new((0..1000).map(|i| i as i16).collect()));
        let (tx, mut rx) = broadcast::channel(8);
        let task = tokio::spawn(pace_frames(queue.clone(), format, tx));
        let first = rx.recv().await.unwrap();
        assert_eq!(first.len(), 40);
        // backlog trimmed to 250 ms: first sample served is 1000 - 250 - 20 = 730
        assert_eq!(i16::from_le_bytes([first[0], first[1]]), 730);
        queue.lock().unwrap().clear();
        let mut silent = rx.recv().await.unwrap();
        while silent.iter().any(|&b| b != 0) {
            silent = rx.recv().await.unwrap();
        }
        assert_eq!(silent.len(), 40);
        task.abort();
    }
}
