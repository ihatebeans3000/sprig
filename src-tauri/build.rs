fn main() {
    let mut attributes = tauri_build::Attributes::new();
    if is_windows_msvc() {
        attributes = attributes.windows_attributes(tauri_build::WindowsAttributes::new_without_app_manifest());
        embed_app_manifest();
    }
    tauri_build::try_build(attributes).expect("failed to run tauri-build");
}

fn is_windows_msvc() -> bool {
    std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc")
}

/// Tauri embeds its Windows manifest (Common Controls v6) only in the app, so test executables, which link the same
/// APIs (TaskDialogIndirect), died at start with STATUS_ENTRYPOINT_NOT_FOUND. The same manifest
/// (windows-app-manifest.xml, Tauri's default) is embedded by the linker instead, in the app and in the tests alike.
fn embed_app_manifest() {
    let manifest = std::path::Path::new(&std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR")).join("windows-app-manifest.xml");
    println!("cargo:rerun-if-changed={}", manifest.display());
    println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
    println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", manifest.display());
}
