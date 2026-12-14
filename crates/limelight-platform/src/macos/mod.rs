//! macOS window chrome for Limelight.
//!
//! Behind the transparent WKWebView, the window's frame view gets two
//! layers, bottom to top:
//!
//! 1. AppKit's behind-window material (`NSVisualEffectView`, the Sidebar
//!    material), which blurs the desktop as the Acrylic backdrop does on
//!    Windows. The window server composites it; nothing here draws it. It is
//!    left out when Limelight's Transparency setting is off or the system
//!    asks for Reduce transparency.
//! 2. A layer-backed `NSView` whose `CAMetalLayer` wgpu draws into
//!    ([`renderer::BackdropRenderer`]): the tinted surface at the window
//!    opacity the settings ask for, solid when there is no material.
//!
//! Every call here must run on the main thread: AppKit views and the Metal
//! layer are main-thread only. Callers off it are ignored with a log line,
//! so the Tauri shell dispatches through `run_on_main_thread`.

pub mod renderer;

use std::cell::RefCell;
use std::ptr::NonNull;

use objc2::MainThreadMarker;
use objc2::rc::Retained;
use objc2_app_kit::{
    NSAppearance, NSAppearanceCustomization, NSAppearanceNameAqua, NSAppearanceNameDarkAqua,
    NSAutoresizingMaskOptions, NSView, NSVisualEffectBlendingMode, NSVisualEffectMaterial,
    NSVisualEffectState, NSVisualEffectView, NSWindowOrderingMode,
};
use raw_window_handle::{
    AppKitDisplayHandle, AppKitWindowHandle, HasWindowHandle, RawDisplayHandle, RawWindowHandle,
};

use renderer::{BackdropParams, BackdropRenderer};

/// The backdrop of the one main window.
struct Backdrop {
    /// The frame view both layers live in, to notice a window made anew.
    frame_view: Retained<NSView>,
    /// The view wgpu draws into.
    gpu_view: Retained<NSView>,
    /// AppKit's material, while it is wanted.
    material: Option<Retained<NSVisualEffectView>>,
    /// The device, dropped while the window is hidden.
    renderer: Option<BackdropRenderer>,
    params: BackdropParams,
}

impl Drop for Backdrop {
    fn drop(&mut self) {
        // The surface must go before the view it was made on.
        self.renderer = None;
        if let Some(material) = self.material.take() {
            material.removeFromSuperview();
        }
        self.gpu_view.removeFromSuperview();
    }
}

thread_local! {
    static BACKDROP: RefCell<Option<Backdrop>> = const { RefCell::new(None) };
}

/// The window's content view and the frame view above it.
fn views(window: &dyn HasWindowHandle) -> Option<(Retained<NSView>, Retained<NSView>)> {
    let handle = window.window_handle().ok()?;
    let RawWindowHandle::AppKit(handle) = handle.as_raw() else {
        return None;
    };
    // SAFETY: Tauri hands out a live NSView, and we are on the main thread.
    let content: Retained<NSView> =
        unsafe { Retained::retain(handle.ns_view.as_ptr().cast::<NSView>()) }?;
    // SAFETY: as above; the content view's parent is the window's frame view.
    let frame_view = unsafe { content.superview() }?;
    Some((content, frame_view))
}

/// The view's size in physical pixels.
fn pixel_size(view: &NSView) -> (u32, u32) {
    let bounds = view.bounds();
    let scale = view.window().map_or(2.0, |w| w.backingScaleFactor());
    (
        (bounds.size.width * scale).round().max(1.0) as u32,
        (bounds.size.height * scale).round().max(1.0) as u32,
    )
}

fn fill_mask() -> NSAutoresizingMaskOptions {
    NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable
}

/// Accessibility's Reduce transparency. Safe from any thread.
pub fn reduces_transparency() -> bool {
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    // SAFETY: NSWorkspace's shared instance and this getter (macOS 10.10 and
    // later) may be used from any thread; a missing workspace is null.
    unsafe {
        let workspace: *mut AnyObject = msg_send![class!(NSWorkspace), sharedWorkspace];
        match workspace.as_ref() {
            Some(workspace) => msg_send![workspace, accessibilityDisplayShouldReduceTransparency],
            None => false,
        }
    }
}

/// Puts the backdrop behind `window`'s content, or updates it: the material
/// while `vibrant`, and the wgpu-drawn tint at `alpha` over it.
pub fn apply(
    window: &dyn HasWindowHandle,
    vibrant: bool,
    alpha: f32,
    tint_rgb: (u8, u8, u8),
    dark_mode: bool,
) {
    let Some(mtm) = MainThreadMarker::new() else {
        tracing::warn!("macOS backdrop must be applied on the main thread");
        return;
    };
    let Some((content, frame_view)) = views(window) else {
        return;
    };

    BACKDROP.with_borrow_mut(|slot| {
        // A window made anew took the old views with it.
        if slot.as_ref().is_some_and(|b| b.frame_view != frame_view) {
            *slot = None;
        }
        let backdrop = slot.get_or_insert_with(|| {
            let gpu_view = NSView::initWithFrame(mtm.alloc(), frame_view.bounds());
            gpu_view.setWantsLayer(true);
            gpu_view.setAutoresizingMask(fill_mask());
            frame_view.addSubview_positioned_relativeTo(
                &gpu_view,
                NSWindowOrderingMode::Below,
                Some(&content),
            );
            Backdrop {
                frame_view: frame_view.clone(),
                gpu_view,
                material: None,
                renderer: None,
                params: BackdropParams::default(),
            }
        });

        // AppKit's material, below the wgpu view.
        match (vibrant, backdrop.material.is_some()) {
            (true, false) => {
                let view = NSVisualEffectView::initWithFrame(mtm.alloc(), frame_view.bounds());
                view.setMaterial(NSVisualEffectMaterial::Sidebar);
                view.setBlendingMode(NSVisualEffectBlendingMode::BehindWindow);
                view.setState(NSVisualEffectState::FollowsWindowActiveState);
                view.setAutoresizingMask(fill_mask());
                frame_view.addSubview_positioned_relativeTo(
                    &view,
                    NSWindowOrderingMode::Below,
                    Some(&backdrop.gpu_view),
                );
                backdrop.material = Some(view);
            }
            (false, true) => {
                if let Some(view) = backdrop.material.take() {
                    view.removeFromSuperview();
                }
            }
            _ => {}
        }
        if let Some(material) = &backdrop.material {
            // The material follows Limelight's theme, not the system's.
            // SAFETY: AppKit's constants, read on the main thread.
            let name = unsafe {
                if dark_mode {
                    NSAppearanceNameDarkAqua
                } else {
                    NSAppearanceNameAqua
                }
            };
            material.setAppearance(NSAppearance::appearanceNamed(name).as_deref());
        }

        backdrop.params = BackdropParams {
            tint: [
                f32::from(tint_rgb.0) / 255.0,
                f32::from(tint_rgb.1) / 255.0,
                f32::from(tint_rgb.2) / 255.0,
            ],
            alpha: if vibrant { alpha.clamp(0.0, 1.0) } else { 1.0 },
            dark: dark_mode,
        };
        draw(backdrop);
    });
}

/// Makes the device if there is none, follows the view's size and draws.
fn draw(backdrop: &mut Backdrop) {
    let (width, height) = pixel_size(&backdrop.gpu_view);
    if backdrop.renderer.is_none() {
        let ns_view = NonNull::from(&*backdrop.gpu_view).cast();
        // SAFETY: the view is ours and outlives the renderer (see `Drop`),
        // and this runs on the main thread.
        let made = unsafe {
            BackdropRenderer::new(
                RawDisplayHandle::AppKit(AppKitDisplayHandle::new()),
                RawWindowHandle::AppKit(AppKitWindowHandle::new(ns_view)),
                width,
                height,
            )
        };
        match made {
            Ok(renderer) => {
                tracing::info!("backdrop drawing with wgpu on {}", renderer.describe());
                backdrop.renderer = Some(renderer);
            }
            Err(err) => {
                tracing::warn!("backdrop unavailable: {err}");
                return;
            }
        }
    }
    if let Some(renderer) = backdrop.renderer.as_mut() {
        renderer.resize(width, height);
        renderer.set_params(backdrop.params);
        renderer.render();
    }
}

/// Redraws at the view's new size after a resize or a change of display
/// scale. Main thread only; does nothing before [`apply`].
pub fn resized() {
    if MainThreadMarker::new().is_none() {
        return;
    }
    BACKDROP.with_borrow_mut(|slot| {
        if let Some(backdrop) = slot.as_mut()
            && backdrop.renderer.is_some()
        {
            draw(backdrop);
        }
    });
}

/// Lets the GPU device go while the window is hidden; the next [`apply`]
/// or [`resized`] after it shows again brings it back. Main thread only.
pub fn release_gpu() {
    if MainThreadMarker::new().is_none() {
        return;
    }
    BACKDROP.with_borrow_mut(|slot| {
        if let Some(backdrop) = slot.as_mut() {
            backdrop.renderer = None;
        }
    });
}

/// Brings the device back and draws, after [`release_gpu`].
pub fn restore_gpu() {
    if MainThreadMarker::new().is_none() {
        return;
    }
    BACKDROP.with_borrow_mut(|slot| {
        if let Some(backdrop) = slot.as_mut() {
            draw(backdrop);
        }
    });
}
