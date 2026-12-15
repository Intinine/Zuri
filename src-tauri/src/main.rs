#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args().any(|arg| arg == "--mcp") {
        zuri_tauri_lib::run_mcp();
    } else {
        zuri_tauri_lib::run();
    }
}
