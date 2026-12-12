//! Cross-platform OS integration traits and platform adapters:
//! - App data/config/model directories (`AppPaths`)
//! - Desktop notifications (`Notifier`)
//! - OS window backdrop & reduced transparency (`WindowEffects`)

pub mod backdrop;
pub mod notify;
pub mod paths;

pub use backdrop::{NativeWindowEffects, NoopWindowEffects, WindowEffects};
pub use notify::{NativeNotifier, NoopNotifier, Notifier};
pub use paths::{AppPaths, OsAppPaths};
