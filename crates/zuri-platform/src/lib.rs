//! Cross-platform OS integration traits and platform adapters:
//! - App data/config/model directories (`AppPaths`)
//! - Desktop notifications (`Notifier`)
//! - OS window backdrop & reduced transparency (`WindowEffects`): DWM Acrylic on
//!   Windows; on macOS AppKit's behind-window material under a wgpu (Metal) tint

/// The WGSL the macOS backdrop draws with; validated on every platform.
pub const BACKDROP_WGSL: &str = include_str!("backdrop.wgsl");

pub mod backdrop;
#[cfg(target_os = "macos")]
pub mod macos;
pub mod notify;
pub mod paths;

pub use backdrop::{NativeWindowEffects, NoopWindowEffects, WindowEffects};
pub use notify::{NativeNotifier, NoopNotifier, Notifier};
pub use paths::{AppPaths, OsAppPaths};

#[cfg(test)]
mod tests {
    #[test]
    fn backdrop_shader_is_valid_wgsl() {
        let module = naga::front::wgsl::parse_str(super::BACKDROP_WGSL).expect("WGSL parses");
        naga::valid::Validator::new(
            naga::valid::ValidationFlags::all(),
            naga::valid::Capabilities::default(),
        )
        .validate(&module)
        .expect("WGSL validates");
    }
}
