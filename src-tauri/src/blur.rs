//! Blur radius behind macOS windows (desktop, other windows). The public API has no radius control, so this uses the
//! private CoreGraphics function CGSSetWindowBackgroundBlurRadius (as iTerm2, kitty, Ghostty do). Looked up at runtime and called only if present,
//! so if a future macOS drops it the app doesn't crash; only the blur goes away.

use tauri::{Runtime, WebviewWindow};

#[cfg(target_os = "macos")]
mod mac {
    use std::ffi::{c_char, c_void, CStr};

    #[link(name = "objc")]
    unsafe extern "C" {
        fn objc_msgSend();
        fn sel_registerName(name: *const c_char) -> *mut c_void;
    }

    unsafe extern "C" {
        fn dlsym(handle: *mut c_void, symbol: *const c_char) -> *mut c_void;
    }

    /// RTLD_DEFAULT((void *)-2) from dlfcn.h.
    const RTLD_DEFAULT: *mut c_void = -2isize as *mut c_void;

    type DefaultConnection = unsafe extern "C" fn() -> i32;
    type SetBlurRadius = unsafe extern "C" fn(i32, u32, i32) -> i32;
    type WindowNumber = unsafe extern "C" fn(*mut c_void, *mut c_void) -> isize;

    fn symbol(name: &CStr) -> *mut c_void {
        // SAFETY: the name is a NUL-terminated C string, and RTLD_DEFAULT searches every image already loaded.
        unsafe { dlsym(RTLD_DEFAULT, name.as_ptr()) }
    }

    pub fn is_available() -> bool {
        !symbol(c"CGSSetWindowBackgroundBlurRadius").is_null() && !symbol(c"CGSDefaultConnectionForThread").is_null()
    }

    /// ns_window must be a live NSWindow pointer, and this must be called on the main thread.
    pub unsafe fn set(ns_window: *mut c_void, radius: i32) -> bool {
        let (set_fn, conn_fn) = (symbol(c"CGSSetWindowBackgroundBlurRadius"), symbol(c"CGSDefaultConnectionForThread"));
        if set_fn.is_null() || conn_fn.is_null() || ns_window.is_null() {
            return false;
        }
        // SAFETY: called only with the C signatures of the functions above (same as kitty and Ghostty). objc_msgSend is cast to the called method's signature.
        unsafe {
            let window_number: WindowNumber = std::mem::transmute(objc_msgSend as *const ());
            let number = window_number(ns_window, sel_registerName(c"windowNumber".as_ptr()));
            let connection: DefaultConnection = std::mem::transmute(conn_fn);
            let set_radius: SetBlurRadius = std::mem::transmute(set_fn);
            set_radius(connection(), number as u32, radius) == 0
        }
    }
}

/// Whether the blur radius can be changed on this macOS.
pub fn is_available() -> bool {
    #[cfg(target_os = "macos")]
    return mac::is_available();
    #[cfg(not(target_os = "macos"))]
    false
}

/// Sets the blur behind the window to radius (px). 0 means no blur. Applied on the main thread.
pub fn apply<R: Runtime>(window: &WebviewWindow<R>, radius: u32) -> bool {
    if !is_available() {
        return false;
    }
    let target = window.clone();
    let radius = radius.min(100) as i32;
    window
        .run_on_main_thread(move || {
            #[cfg(target_os = "macos")]
            if let Ok(ns_window) = target.ns_window() {
                // SAFETY: this is the window's NSWindow pointer handed over by Tauri, and we are on the main thread.
                unsafe { mac::set(ns_window, radius) };
            }
            let _ = (&target, radius);
        })
        .is_ok()
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    #[test]
    fn blur_function_is_found_on_this_macos() {
        assert!(super::is_available(), "CGSSetWindowBackgroundBlurRadius is missing; blur falls back to none");
    }
}
