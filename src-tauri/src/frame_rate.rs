//! macOS: lets the window draw at the display's full rate (120 Hz on ProMotion screens) instead of WebKit's default
//! near 60. WKWebView has no public switch for it: this turns off WebKit's "PreferPageRenderingUpdatesNear60FPSEnabled"
//! feature through private API (+[WKPreferences _features], -[WKPreferences _setEnabled:forFeature:]), on the
//! configuration the main window is made with. It has to be set before the page loads; later it does nothing.
//! Measured on macOS 26.7 with a 120 Hz display: 60 frames a second by default, 120 with this.
//! If a macOS release drops or renames the feature, nothing is changed and the window draws near 60 as before.

use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::{AnyClass, AnyObject, Bool, Sel};
use objc2::{msg_send, sel, MainThreadMarker};
use objc2_web_kit::WKWebViewConfiguration;
use std::ffi::{c_char, CStr};

const FEATURE: &CStr = c"PreferPageRenderingUpdatesNear60FPSEnabled";

/// Whether the object (or class) answers this selector, so a private call that isn't there is never sent.
unsafe fn responds<T: objc2::Message + ?Sized>(target: &T, selector: Sel) -> bool {
    let can: Bool = unsafe { msg_send![target, respondsToSelector: selector] };
    can.as_bool()
}

/// The UTF-8 text of an NSString (null: none).
unsafe fn text_of<'a>(string: *mut AnyObject) -> Option<&'a CStr> {
    let ptr: *const c_char = if string.is_null() { std::ptr::null() } else { unsafe { msg_send![string, UTF8String] } };
    (!ptr.is_null()).then(|| unsafe { CStr::from_ptr(ptr) })
}

/// Turns the feature off in these preferences. False if this macOS doesn't have it (or the private calls).
unsafe fn turn_off(prefs: &AnyObject) -> bool {
    let Some(class) = AnyClass::get(c"WKPreferences") else { return false };
    if !unsafe { responds(class, sel!(_features)) && responds(prefs, sel!(_setEnabled:forFeature:)) } {
        return false;
    }
    let list: *mut AnyObject = unsafe { msg_send![class, _features] };
    if list.is_null() {
        return false;
    }
    let count: usize = unsafe { msg_send![list, count] };
    for i in 0..count {
        let feature: *mut AnyObject = unsafe { msg_send![list, objectAtIndex: i] };
        let key: *mut AnyObject = if feature.is_null() { std::ptr::null_mut() } else { unsafe { msg_send![feature, key] } };
        if unsafe { text_of(key) } == Some(FEATURE) {
            let _: () = unsafe { msg_send![prefs, _setEnabled: Bool::NO, forFeature: feature] };
            return true;
        }
    }
    false
}

/// A webview configuration for the main window that draws at the display's rate (WebKit's defaults otherwise).
pub fn configuration(mtm: MainThreadMarker) -> Retained<WKWebViewConfiguration> {
    let config = unsafe { WKWebViewConfiguration::new(mtm) };
    // Debug builds: SPRIG_FPS_KEEP_DEFAULT keeps WebKit's setting, to compare with the probe below.
    #[cfg(debug_assertions)]
    if std::env::var_os("SPRIG_FPS_KEEP_DEFAULT").is_some() {
        return config;
    }
    autoreleasepool(|_| {
        let prefs = unsafe { config.preferences() };
        let is_off = unsafe { turn_off(&prefs) };
        if !is_off {
            eprintln!("sprig: this macOS has no {FEATURE:?} feature; drawing near 60 frames a second");
        }
    });
    config
}

/// Debug builds only, with SPRIG_FPS_PROBE set: moves the window to the built-in display, counts animation frames in
/// the page for 2 s, prints the rate and quits. For checking the setting above in the real window.
#[cfg(debug_assertions)]
pub fn probe<R: tauri::Runtime>(window: &tauri::WebviewWindow<R>) {
    use tauri::{Listener, Manager};
    if std::env::var_os("SPRIG_FPS_PROBE").is_none() {
        return;
    }
    let built_in = window.available_monitors().ok().and_then(|ms| ms.into_iter().find(|m| m.name().is_some_and(|n| n.contains("Built-in"))));
    if let Some(m) = built_in {
        let _ = window.set_position(*m.position());
    }
    window.app_handle().listen_any("sprig-fps-probe", |e| {
        println!("frames per second in the window: {}", e.payload());
        std::process::exit(0);
    });
    let window = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(3));
        let _ = window.eval(PROBE_JS);
    });
}

#[cfg(debug_assertions)]
const PROBE_JS: &str = "(() => { let n = 0, t0 = 0; const tick = (t) => { if (!t0) t0 = t; n++; \
if (t - t0 < 2000) requestAnimationFrame(tick); \
else window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'sprig-fps-probe', payload: (n * 1000 / (t - t0)).toFixed(1) }); }; \
requestAnimationFrame(tick); })()";
