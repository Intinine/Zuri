/// Cross-platform desktop notification abstraction.
pub trait Notifier: Send + Sync {
    fn notify(&self, title: &str, body: &str);
}

#[derive(Debug, Default)]
pub struct NativeNotifier;

impl Notifier for NativeNotifier {
    fn notify(&self, title: &str, body: &str) {
        let title = title.to_owned();
        let body = body.to_owned();
        // Deliver off the UI thread so D-Bus / WinRT toast calls never block rendering.
        std::thread::spawn(move || {
            let res = notify_rust::Notification::new()
                .appname("Limelight")
                .summary(&title)
                .body(&body)
                .show();
            if let Err(err) = res {
                tracing::debug!("desktop notification failed: {err}");
            }
        });
    }
}

#[derive(Debug, Default)]
pub struct NoopNotifier;

impl Notifier for NoopNotifier {
    fn notify(&self, _title: &str, _body: &str) {}
}
