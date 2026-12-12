# Limelight — Cross-Platform Smart Lighting Studio (Tauri + Rust)

**Limelight** is a cross-platform desktop application built with **Tauri v2**, **React**, **TypeScript**, **Tailwind CSS**, and **Rust** (`tokio`) to discover, control, and harmonize smart lighting across local LAN protocols with zero cloud accounts or subscription keys.

---

## Architecture

| Component | Purpose |
|---|---|
| [`src/`](src) | React + TypeScript + Tailwind CSS v4 frontend preserving Limelight's translucent Acrylic UI: room-grouped device tiles with short-click toggle & long-press inspect, adaptive-contrast brightness & blackbody Kelvin pill sliders, HSB color presets, 33-scene browser, network discovery, appearance settings, and per-light settings modal. |
| [`src-tauri`](src-tauri/Cargo.toml) | Tauri v2 desktop shell bridging frontend IPC commands/events to `LightEngine`, managing the system tray, minimize-to-tray behavior, periodic refresh loop, and live Acrylic backdrop updates. |
| [`crates/limelight-core`](crates/limelight-core/Cargo.toml) | Pure domain models (`SmartLight`, `LightState`, `WizScene`, `LightIconKind`), color & Kelvin math, async `LightProvider` drivers (`WiZ`, `Yeelight`, `LIFX`, `WLED`, `Hue`), atomic JSON persistence, and the `tokio` `LightEngine` actor with 150ms debouncing. |
| [`crates/limelight-platform`](crates/limelight-platform/Cargo.toml) | Cross-platform OS adapters (`OsAppPaths`, `NativeWindowEffects` for DWM Acrylic & rounded corners, and `NativeNotifier`). |

---

## Supported Smart Lighting Standards

1. **WiZ Connected** — Local UDP (`38899`) discovery & JSON-RPC (`getPilot`, `getSystemConfig`, `setPilot`, 33 factory scenes, `pulse`, `reboot`).
2. **Yeelight / Xiaomi** — SSDP multicast (`239.255.255.250:1982`) + TCP JSON-RPC (`55443`).
3. **LIFX** — Local binary UDP protocol (`56700`) with HSBK color control.
4. **WLED** — Local HTTP JSON API (`/json`, `/json/state`).
5. **Philips Hue** — Local bridge discovery via N-UPnP + `/api/config`.

---

## Build, Test & Demo Mode

```sh
# Install frontend dependencies
npm install

# Build & typecheck frontend
npm run build

# Run all Rust unit tests across the workspace
cargo test --workspace

# Run Clippy checks across all crates
cargo clippy --workspace --all-targets -- -D warnings

# Launch Tauri app in hot-reload dev mode
npm run tauri:dev

# Launch offline with synthetic demo devices (uses bundled dist/)
cargo run -p limelight-tauri -- --demo

# Build production installer / executable
npm run tauri:build
```
