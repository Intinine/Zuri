use raw_window_handle::HasWindowHandle;

/// Isolates OS window visual chrome (dark titlebars, Acrylic blur, reduced transparency).
pub trait WindowEffects: Send + Sync {
    fn apply_theme(&self, window: &dyn HasWindowHandle, dark_mode: bool);
    fn apply_acrylic(
        &self,
        window: &dyn HasWindowHandle,
        transparency_enabled: bool,
        opacity: f32,
        tint_rgb: (u8, u8, u8),
        dark_mode: bool,
    );
    fn system_reduces_transparency(&self) -> bool;

    /// Follows a resize or a change of display scale (macOS redraws its
    /// wgpu backdrop). Main thread only.
    fn window_resized(&self) {}

    /// Lets GPU resources go while the window is hidden (macOS). Main thread only.
    fn window_hidden(&self) {}

    /// Brings GPU resources back once the window shows again. Main thread only.
    fn window_shown(&self) {}
}

#[derive(Clone, Copy, Debug, Default)]
pub struct NativeWindowEffects;

impl WindowEffects for NativeWindowEffects {
    fn apply_theme(&self, window: &dyn HasWindowHandle, dark_mode: bool) {
        #[cfg(target_os = "windows")]
        windows_impl::apply_dwm_attributes(window, dark_mode);
        // macOS takes the theme with the backdrop in `apply_acrylic`.
        #[cfg(not(target_os = "windows"))]
        let _ = (window, dark_mode);
    }

    fn apply_acrylic(
        &self,
        window: &dyn HasWindowHandle,
        transparency_enabled: bool,
        opacity: f32,
        tint_rgb: (u8, u8, u8),
        dark_mode: bool,
    ) {
        #[cfg(target_os = "windows")]
        windows_impl::apply_acrylic(window, transparency_enabled, opacity, tint_rgb, dark_mode);
        #[cfg(target_os = "macos")]
        {
            let vibrant = transparency_enabled && !crate::macos::reduces_transparency();
            crate::macos::apply(window, vibrant, opacity.clamp(0.0, 0.90), tint_rgb, dark_mode);
        }
        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        let _ = (window, transparency_enabled, opacity, tint_rgb, dark_mode);
    }

    fn system_reduces_transparency(&self) -> bool {
        #[cfg(target_os = "windows")]
        {
            windows_impl::reduces_transparency()
        }
        #[cfg(target_os = "macos")]
        {
            crate::macos::reduces_transparency()
        }
        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        {
            false
        }
    }

    fn window_resized(&self) {
        #[cfg(target_os = "macos")]
        crate::macos::resized();
    }

    fn window_hidden(&self) {
        #[cfg(target_os = "macos")]
        crate::macos::release_gpu();
    }

    fn window_shown(&self) {
        #[cfg(target_os = "macos")]
        crate::macos::restore_gpu();
    }
}

#[derive(Debug, Default)]
pub struct NoopWindowEffects;

impl WindowEffects for NoopWindowEffects {
    fn apply_theme(&self, _window: &dyn HasWindowHandle, _dark_mode: bool) {}
    fn apply_acrylic(
        &self,
        _window: &dyn HasWindowHandle,
        _transparency_enabled: bool,
        _opacity: f32,
        _tint_rgb: (u8, u8, u8),
        _dark_mode: bool,
    ) {
    }
    fn system_reduces_transparency(&self) -> bool {
        false
    }
}

#[cfg(target_os = "windows")]
mod windows_impl {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    use std::ffi::c_void;
    use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleA, GetProcAddress};
    use windows_sys::Win32::Graphics::Dwm::{
        DWMWA_SYSTEMBACKDROP_TYPE, DWMWA_USE_IMMERSIVE_DARK_MODE, DwmSetWindowAttribute,
    };
    use windows_sys::Win32::System::Registry::{
        HKEY_CURRENT_USER, KEY_READ, RRF_RT_REG_DWORD, RegCloseKey, RegGetValueW, RegOpenKeyExW,
    };

    const DWMSBT_NONE: i32 = 1;
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_ROUND: i32 = 2;

    #[repr(C)]
    struct AccentPolicy {
        accent_state: u32,
        accent_flags: u32,
        gradient_color: u32,
        animation_id: u32,
    }

    #[repr(C)]
    struct WindowCompositionAttribData {
        attrib: u32,
        pv_data: *mut c_void,
        cb_data: usize,
    }

    const WCA_ACCENT_POLICY: u32 = 19;
    const ACCENT_DISABLED: u32 = 0;
    const ACCENT_ENABLE_ACRYLICBLURBEHIND: u32 = 4;

    use windows_sys::Win32::Foundation::HWND;

    type SetWindowCompositionAttributeFn =
        unsafe extern "system" fn(HWND, *mut WindowCompositionAttribData) -> i32;

    unsafe fn set_window_composition_attribute(
        hwnd: HWND,
        data: *mut WindowCompositionAttribData,
    ) {
        let user32 = unsafe { GetModuleHandleA(c"user32.dll".as_ptr().cast()) };
        if user32.is_null() {
            return;
        }
        let proc = unsafe { GetProcAddress(user32, c"SetWindowCompositionAttribute".as_ptr().cast()) };
        if let Some(func) = proc {
            let typed: SetWindowCompositionAttributeFn = unsafe { std::mem::transmute(func) };
            let _ = unsafe { typed(hwnd, data) };
        }
    }

    fn extract_hwnd(window: &dyn HasWindowHandle) -> Option<HWND> {
        let handle = window.window_handle().ok()?;
        let RawWindowHandle::Win32(win32) = handle.as_raw() else {
            return None;
        };
        Some(win32.hwnd.get() as HWND)
    }

    pub fn apply_dwm_attributes(window: &dyn HasWindowHandle, dark_mode: bool) {
        let Some(hwnd) = extract_hwnd(window) else {
            return;
        };
        let dark: i32 = if dark_mode { 1 } else { 0 };
        let corner: i32 = DWMWCP_ROUND;
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_USE_IMMERSIVE_DARK_MODE as u32,
                (&raw const dark).cast(),
                std::mem::size_of::<i32>() as u32,
            );
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                (&raw const corner).cast(),
                std::mem::size_of::<i32>() as u32,
            );
        }
    }

    pub fn apply_acrylic(
        window: &dyn HasWindowHandle,
        transparency_enabled: bool,
        opacity: f32,
        tint_rgb: (u8, u8, u8),
        dark_mode: bool,
    ) {
        let Some(hwnd) = extract_hwnd(window) else {
            return;
        };
        apply_dwm_attributes(window, dark_mode);

        // Keep DWMWA_SYSTEMBACKDROP_TYPE disabled so Windows 11's fixed opaque system Acrylic
        // doesn't override SetWindowCompositionAttribute (matches Slidebar's blur.rs).
        let backdrop: i32 = DWMSBT_NONE;
        let enable_acrylic = transparency_enabled && !reduces_transparency();

        let (accent_state, alpha_u8) = if !enable_acrylic {
            (ACCENT_DISABLED, 0_u32)
        } else {
            let a = ((opacity.clamp(0.0, 0.95) * 255.0).round() as u32).clamp(1, 242);
            (ACCENT_ENABLE_ACRYLICBLURBEHIND, a)
        };

        let (r, g, b) = (u32::from(tint_rgb.0), u32::from(tint_rgb.1), u32::from(tint_rgb.2));
        let gradient_color = r | (g << 8) | (b << 16) | (alpha_u8 << 24);

        let mut policy = AccentPolicy {
            accent_state,
            accent_flags: 0,
            gradient_color,
            animation_id: 0,
        };

        let mut data = WindowCompositionAttribData {
            attrib: WCA_ACCENT_POLICY,
            pv_data: (&raw mut policy).cast(),
            cb_data: std::mem::size_of::<AccentPolicy>(),
        };

        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_SYSTEMBACKDROP_TYPE as u32,
                (&raw const backdrop).cast(),
                std::mem::size_of::<i32>() as u32,
            );
            set_window_composition_attribute(hwnd, &raw mut data);
        }
    }

    pub fn reduces_transparency() -> bool {
        let subkey: Vec<u16> =
            "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\0"
                .encode_utf16()
                .collect();
        let value_name: Vec<u16> = "EnableTransparency\0".encode_utf16().collect();
        let mut hkey = std::ptr::null_mut();
        let status = unsafe {
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                subkey.as_ptr(),
                0,
                KEY_READ,
                &raw mut hkey,
            )
        };
        if status != 0 {
            return false;
        }
        let mut data: u32 = 1;
        let mut size: u32 = std::mem::size_of::<u32>() as u32;
        let read_status = unsafe {
            RegGetValueW(
                hkey,
                std::ptr::null(),
                value_name.as_ptr(),
                RRF_RT_REG_DWORD,
                std::ptr::null_mut(),
                (&raw mut data).cast(),
                &raw mut size,
            )
        };
        unsafe {
            let _ = RegCloseKey(hkey);
        }
        read_status == 0 && data == 0
    }
}
