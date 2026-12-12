use crate::discovery::CastDevice;
use crate::protocol::{
    CastMessage, MAX_FRAME_LEN, NS_CONNECTION, NS_HEARTBEAT, NS_MEDIA, NS_RECEIVER,
};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::crypto::CryptoProvider;
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{DigitallySignedStruct, SignatureScheme};
use serde_json::{Value, json};
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt, ReadHalf, WriteHalf};
use tokio::net::TcpStream;
use tokio::sync::oneshot;
use tokio_rustls::TlsConnector;
use tokio_rustls::client::TlsStream;

/// Google's Default Media Receiver.
const DEFAULT_RECEIVER_APP: &str = "CC1AD845";
const SENDER: &str = "sender-limelight";
const RECEIVER: &str = "receiver-0";
const STEP_TIMEOUT: Duration = Duration::from_secs(15);

type Conn = TlsStream<TcpStream>;

/// Cast receivers present self-signed device certificates, so the chain cannot be checked
/// against public roots. Handshake signatures are still verified. Used only for this socket.
#[derive(Debug)]
struct CastDeviceCert(Arc<CryptoProvider>);

impl ServerCertVerifier for CastDeviceCert {
    fn verify_server_cert(
        &self,
        _end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        Ok(ServerCertVerified::assertion())
    }

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls12_signature(
            message,
            cert,
            dss,
            &self.0.signature_verification_algorithms,
        )
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls13_signature(
            message,
            cert,
            dss,
            &self.0.signature_verification_algorithms,
        )
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.0.signature_verification_algorithms.supported_schemes()
    }
}

async fn connect(device: &CastDevice) -> Result<Conn, String> {
    // ring is already linked through reqwest; Cast receivers don't offer post-quantum key
    // exchange, which is the only reason this provider is deprecated.
    #[allow(deprecated)]
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let config = rustls::ClientConfig::builder_with_provider(provider.clone())
        .with_safe_default_protocol_versions()
        .map_err(|e| e.to_string())?
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(CastDeviceCert(provider)))
        .with_no_client_auth();
    let addr = SocketAddr::new(IpAddr::V4(device.ip), device.port);
    let tcp = tokio::time::timeout(STEP_TIMEOUT, TcpStream::connect(addr))
        .await
        .map_err(|_| format!("{} did not answer", device.name))?
        .map_err(|e| format!("Could not reach {}: {e}", device.name))?;
    TlsConnector::from(Arc::new(config))
        .connect(ServerName::from(IpAddr::V4(device.ip)), tcp)
        .await
        .map_err(|e| format!("Secure connection to {} failed: {e}", device.name))
}

struct Channel {
    rd: ReadHalf<Conn>,
    wr: WriteHalf<Conn>,
    request_id: u64,
}

impl Channel {
    async fn send(&mut self, dest: &str, ns: &str, mut payload: Value) -> Result<u64, String> {
        self.request_id += 1;
        if ns != NS_CONNECTION && ns != NS_HEARTBEAT {
            payload["requestId"] = json!(self.request_id);
        }
        let frame = CastMessage::new(SENDER, dest, ns, payload.to_string()).encode();
        self.wr
            .write_all(&frame)
            .await
            .map_err(|e| format!("Cast connection lost: {e}"))?;
        Ok(self.request_id)
    }

    async fn recv(&mut self) -> Result<(CastMessage, Value), String> {
        let mut len = [0u8; 4];
        self.rd
            .read_exact(&mut len)
            .await
            .map_err(|_| "Speaker closed the connection".to_owned())?;
        let len = u32::from_be_bytes(len) as usize;
        if len > MAX_FRAME_LEN {
            return Err("Speaker sent an oversized message".to_owned());
        }
        let mut body = vec![0u8; len];
        self.rd
            .read_exact(&mut body)
            .await
            .map_err(|_| "Speaker closed the connection".to_owned())?;
        let msg = CastMessage::decode(&body).ok_or("Malformed message from speaker")?;
        let payload = serde_json::from_str(&msg.payload).unwrap_or(Value::Null);
        Ok((msg, payload))
    }

    /// Reads until `pick` returns a value, answering heartbeats along the way.
    async fn wait_for<T>(
        &mut self,
        mut pick: impl FnMut(&CastMessage, &Value) -> Option<Result<T, String>>,
    ) -> Result<T, String> {
        tokio::time::timeout(STEP_TIMEOUT, async {
            loop {
                let (msg, payload) = self.recv().await?;
                if msg.namespace == NS_HEARTBEAT && payload["type"] == "PING" {
                    self.send(&msg.source, NS_HEARTBEAT, json!({"type": "PONG"}))
                        .await?;
                    continue;
                }
                if let Some(result) = pick(&msg, &payload) {
                    return result;
                }
            }
        })
        .await
        .map_err(|_| "Speaker stopped responding".to_owned())?
    }
}

fn unreachable_stream(device: &CastDevice) -> String {
    format!(
        "{} couldn’t reach this laptop’s audio. Make sure Windows Firewall allows Zuri on this network, then try again.",
        device.name
    )
}

fn app_session(payload: &Value) -> Option<(String, String)> {
    payload["status"]["applications"]
        .as_array()?
        .iter()
        .find_map(|app| {
            (app["appId"] == DEFAULT_RECEIVER_APP).then(|| {
                Some((
                    app["transportId"].as_str()?.to_owned(),
                    app["sessionId"].as_str()?.to_owned(),
                ))
            })?
        })
}

/// Plays `url` on `device` until `stop` fires or the speaker ends the session.
/// `on_playing` is called once playback has started.
pub async fn run(
    device: &CastDevice,
    url: &str,
    mut stop: oneshot::Receiver<()>,
    on_playing: impl FnOnce(),
) -> Result<(), String> {
    let (rd, wr) = tokio::io::split(connect(device).await?);
    let mut ch = Channel {
        rd,
        wr,
        request_id: 0,
    };

    ch.send(RECEIVER, NS_CONNECTION, json!({"type": "CONNECT"}))
        .await?;
    let launch_id = ch
        .send(
            RECEIVER,
            NS_RECEIVER,
            json!({"type": "LAUNCH", "appId": DEFAULT_RECEIVER_APP}),
        )
        .await?;
    let (transport, session_id) = ch
        .wait_for(|msg, p| {
            if msg.namespace != NS_RECEIVER {
                return None;
            }
            if p["type"] == "LAUNCH_ERROR" && p["requestId"] == launch_id {
                return Some(Err(format!("{} refused to start the player", device.name)));
            }
            (p["type"] == "RECEIVER_STATUS")
                .then(|| app_session(p))
                .flatten()
                .map(Ok)
        })
        .await?;

    ch.send(&transport, NS_CONNECTION, json!({"type": "CONNECT"}))
        .await?;
    let load_id = ch
        .send(
            &transport,
            NS_MEDIA,
            json!({
                "type": "LOAD",
                "autoplay": true,
                "media": {
                    "contentId": url,
                    "contentType": "audio/wav",
                    "streamType": "LIVE",
                    "metadata": {"metadataType": 0, "title": "Laptop audio", "subtitle": "Zuri"}
                }
            }),
        )
        .await?;
    ch.wait_for(|msg, p| {
        if msg.namespace != NS_MEDIA {
            return None;
        }
        match p["type"].as_str()? {
            "LOAD_FAILED" | "LOAD_CANCELLED" | "INVALID_REQUEST" if p["requestId"] == load_id => {
                Some(Err(unreachable_stream(device)))
            }
            "MEDIA_STATUS" => {
                p["status"]
                    .as_array()?
                    .iter()
                    .find_map(|s| match s["playerState"].as_str()? {
                        "PLAYING" | "BUFFERING" => Some(Ok(())),
                        "IDLE" if s["idleReason"] == "ERROR" => {
                            Some(Err(unreachable_stream(device)))
                        }
                        _ => None,
                    })
            }
            _ => None,
        }
    })
    .await?;
    on_playing();

    let mut heartbeat = tokio::time::interval(Duration::from_secs(5));
    heartbeat.tick().await;
    let mut missed_pongs = 0u8;
    loop {
        tokio::select! {
            _ = &mut stop => {
                let _ = ch.send(RECEIVER, NS_RECEIVER, json!({"type": "STOP", "sessionId": session_id})).await;
                let _ = ch.wr.shutdown().await;
                return Ok(());
            }
            _ = heartbeat.tick() => {
                if missed_pongs >= 3 {
                    return Err(format!("Lost contact with {}", device.name));
                }
                missed_pongs += 1;
                ch.send(RECEIVER, NS_HEARTBEAT, json!({"type": "PING"})).await?;
            }
            frame = ch.recv() => {
                let (msg, p) = frame?;
                missed_pongs = 0;
                match (msg.namespace.as_str(), p["type"].as_str().unwrap_or("")) {
                    (NS_HEARTBEAT, "PING") => {
                        ch.send(&msg.source, NS_HEARTBEAT, json!({"type": "PONG"})).await?;
                    }
                    (NS_CONNECTION, "CLOSE") if msg.source == transport => {
                        return Err(format!("{} ended the cast", device.name));
                    }
                    (NS_RECEIVER, "RECEIVER_STATUS") if app_session(&p).is_none_or(|(_, s)| s != session_id) => {
                        return Err(format!("{} switched to another app", device.name));
                    }
                    _ => {}
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_default_receiver_session_in_status() {
        let status = json!({"status": {"applications": [
            {"appId": "233637DE", "transportId": "x", "sessionId": "y"},
            {"appId": "CC1AD845", "transportId": "web-5", "sessionId": "abc"}
        ]}});
        assert_eq!(app_session(&status), Some(("web-5".into(), "abc".into())));
        assert_eq!(app_session(&json!({"status": {}})), None);
    }
}
