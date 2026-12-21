//! Casts the laptop's system audio to Google Cast speakers (Google Home, Nest Audio,
//! Cast groups, Chromecast-enabled TVs/boxes) on the local network.

mod airplay;
mod discovery;
mod protocol;
mod session;
mod stream;

pub use discovery::{CastDevice, CastKind, CastProtocol};

use std::time::Duration;
use tokio::sync::{mpsc, oneshot};
use tokio::task::JoinHandle;

#[derive(Debug, Clone)]
pub enum CastCommand {
    Discover,
    Start(CastDevice),
    Stop,
}

#[derive(Debug, Clone)]
pub enum CastEvent {
    Devices(Vec<CastDevice>),
    /// Connecting to the device (capture started, session being set up).
    Connecting(CastDevice),
    /// Audio is playing on the device.
    Casting(CastDevice),
    /// Casting ended; `error` is set when it ended because something failed.
    Stopped {
        error: Option<String>,
    },
}

const DISCOVERY_WINDOW: Duration = Duration::from_secs(3);

pub struct CastController {
    cmd_tx: mpsc::UnboundedSender<CastCommand>,
    event_rx: Option<mpsc::UnboundedReceiver<CastEvent>>,
}

impl CastController {
    pub fn spawn() -> Self {
        let (cmd_tx, cmd_rx) = mpsc::unbounded_channel();
        let (event_tx, event_rx) = mpsc::unbounded_channel();
        std::thread::Builder::new()
            .name("zuri-cast".into())
            .spawn(move || {
                tokio::runtime::Builder::new_multi_thread()
                    .worker_threads(2)
                    .enable_all()
                    .build()
                    .expect("failed to initialize cast runtime")
                    .block_on(actor(cmd_rx, event_tx));
            })
            .expect("failed to spawn zuri-cast thread");
        Self {
            cmd_tx,
            event_rx: Some(event_rx),
        }
    }

    pub fn send(&self, cmd: CastCommand) {
        let _ = self.cmd_tx.send(cmd);
    }

    pub fn take_events(&mut self) -> Option<mpsc::UnboundedReceiver<CastEvent>> {
        self.event_rx.take()
    }
}

struct Active {
    stop: Option<oneshot::Sender<()>>,
    task: JoinHandle<Result<(), String>>,
}

impl Active {
    async fn finish(mut self) -> Option<String> {
        if let Some(stop) = self.stop.take() {
            let _ = stop.send(());
        }
        // Give the speaker a moment to receive STOP, then tear everything down.
        match tokio::time::timeout(Duration::from_secs(3), &mut self.task).await {
            Ok(Ok(result)) => result.err(),
            Ok(Err(_)) => None,
            Err(_) => {
                self.task.abort();
                None
            }
        }
    }
}

async fn wait_active(active: &mut Option<Active>) -> Result<(), String> {
    match active {
        Some(a) => (&mut a.task).await.unwrap_or(Ok(())),
        None => std::future::pending().await,
    }
}

async fn actor(
    mut cmds: mpsc::UnboundedReceiver<CastCommand>,
    events: mpsc::UnboundedSender<CastEvent>,
) {
    let mut active: Option<Active> = None;
    loop {
        tokio::select! {
            cmd = cmds.recv() => match cmd {
                None => break,
                Some(CastCommand::Discover) => {
                    let events = events.clone();
                    tokio::spawn(async move {
                        let found = tokio::task::spawn_blocking(|| discovery::discover(DISCOVERY_WINDOW))
                            .await
                            .unwrap_or_default();
                        let _ = events.send(CastEvent::Devices(found));
                    });
                }
                Some(CastCommand::Start(device)) => {
                    if let Some(prev) = active.take() {
                        prev.finish().await;
                    }
                    let _ = events.send(CastEvent::Connecting(device.clone()));
                    let (stop_tx, stop_rx) = oneshot::channel();
                    let task = tokio::spawn(cast(device, stop_rx, events.clone()));
                    active = Some(Active { stop: Some(stop_tx), task });
                }
                Some(CastCommand::Stop) => {
                    if let Some(prev) = active.take() {
                        prev.finish().await;
                        let _ = events.send(CastEvent::Stopped { error: None });
                    }
                }
            },
            result = wait_active(&mut active) => {
                active = None;
                let _ = events.send(CastEvent::Stopped { error: result.err() });
            }
        }
    }
    if let Some(prev) = active.take() {
        prev.finish().await;
    }
}

async fn cast(
    device: CastDevice,
    stop: oneshot::Receiver<()>,
    events: mpsc::UnboundedSender<CastEvent>,
) -> Result<(), String> {
    let capture = tokio::task::spawn_blocking(stream::Capture::start)
        .await
        .map_err(|e| e.to_string())??;
    let playing = device.clone();
    let result = match device.protocol {
        CastProtocol::GoogleCast => {
            let server = stream::StreamServer::start(&capture, device.ip).await?;
            let res = session::run(&device, &server.url, stop, || {
                let _ = events.send(CastEvent::Casting(playing));
            })
            .await;
            drop(server);
            res
        }
        CastProtocol::AirPlay => {
            airplay::run(&device, &capture, stop, || {
                let _ = events.send(CastEvent::Casting(playing));
            })
            .await
        }
    };
    drop(capture);
    result
}
