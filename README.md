# Zuri — Local Smart Home Control (Tauri + Rust)

**Zuri** (formerly Limelight) is a cross-platform desktop application built with **Tauri v2**, **React**, **TypeScript**, **Tailwind CSS**, and **Rust** (`tokio`) to discover and control smart lights and cast laptop audio to Google Cast speakers over the local network with zero cloud accounts or subscription keys.

---

## Architecture

| Component | Purpose |
|---|---|
| [`src/`](src) | React + TypeScript + Tailwind CSS v4 frontend preserving the translucent Acrylic UI: room-grouped device tiles with short-click toggle & long-press inspect, adaptive-contrast brightness & blackbody Kelvin pill sliders, HSB color presets, 33-scene browser, network discovery, appearance settings, and per-light settings modal. |
| [`src-tauri`](src-tauri/Cargo.toml) | Tauri v2 desktop shell bridging frontend IPC commands/events to `LightEngine`, managing the system tray, minimize-to-tray behavior, periodic refresh loop, and live Acrylic backdrop updates. |
| [`crates/limelight-core`](crates/limelight-core/Cargo.toml) | Pure domain models (`SmartLight`, `LightState`, `WizScene`, `LightIconKind`), color & Kelvin math, async `LightProvider` drivers (`WiZ`, `Yeelight`, `LIFX`, `WLED`, `Hue`), atomic JSON persistence, and the `tokio` `LightEngine` actor with 150ms debouncing. |
| [`crates/limelight-platform`](crates/limelight-platform/Cargo.toml) | Cross-platform OS adapters (`OsAppPaths`, `NativeWindowEffects` for DWM Acrylic & rounded corners, and `NativeNotifier`). |
| [`crates/limelight-cast`](crates/limelight-cast/Cargo.toml) | Casts the laptop's system audio (WASAPI loopback, never the microphone) to Google Cast speakers: mDNS discovery, Cast v2 over TLS, and a per-session stream server only the chosen speaker can reach. |
| [`crates/limelight-atomberg`](crates/limelight-atomberg/Cargo.toml) | Local control of Atomberg smart fans: listens for their LAN beacons and state packets, and sends commands only to fans it has heard. |
| [`src-tauri/src/mcp.rs`](src-tauri/src/mcp.rs) | `zuri --mcp`: a Model Context Protocol server so AI agents can control the same devices. |

---

## Supported Smart Lighting Standards

1. **WiZ Connected** — Local UDP (`38899`) discovery & JSON-RPC (`getPilot`, `getSystemConfig`, `setPilot`, 33 factory scenes, `pulse`, `reboot`).
2. **Yeelight / Xiaomi** — SSDP multicast (`239.255.255.250:1982`) + TCP JSON-RPC (`55443`).
3. **LIFX** — Local binary UDP protocol (`56700`) with HSBK color control.
4. **WLED** — Local HTTP JSON API (`/json`, `/json/state`).
5. **Philips Hue** — Local bridge discovery via mDNS (`_hue._tcp`) + `/api/config` — no cloud lookup.

## Other devices

- **Google Home, Nest Audio and other Cast speakers** — cast everything the laptop plays, from the Cast tab or the tray icon.
- **Atomberg fans** — power, speed 1–6, sleep, timer, and the light (brightness and colour mode on models that have them), from the Fans tab. Fans announce themselves on UDP `5625`; commands go to the fan on UDP `5600`. No Atomberg account or key is needed, but the fan must already be set up on your Wi‑Fi with the Atomberg app.

---

## Let AI agents control your devices (MCP)

The app's executable doubles as an MCP server: run it with `--mcp` and it speaks JSON-RPC on stdin/stdout. It opens no port for agents and never changes the app's saved devices. It only addresses devices saved in Zuri or found on your network, never an address an agent makes up.

Tools: `list_devices`, `discover_devices`, `get_light_state`, `set_light` (one light or a whole room), `control_fan`, `cast_audio`, `stop_casting`.

Use the full path to your `limelight.exe` (after `cargo build -p limelight-tauri` it is `target\debug\limelight.exe`).

**Claude Code**

```sh
claude mcp add --scope user zuri -- "D:\VSCode\limelight\target\debug\limelight.exe" --mcp
```

**Claude Desktop** — Settings → Developer → Edit Config, then add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "zuri": { "command": "D:\\VSCode\\limelight\\target\\debug\\limelight.exe", "args": ["--mcp"] }
  }
}
```

**Gemini CLI** — add the same `mcpServers` entry to `~/.gemini/settings.json`.

Things to know:

- Audio an agent casts plays until it calls `stop_casting` or the agent app closes the server. The Zuri window doesn't show casts an agent started, and the reverse.
- Changes an agent makes to lights and fans show up in the window at its next refresh.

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
