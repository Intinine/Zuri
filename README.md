# ZURI — Local Smart Home Control (Tauri + Rust)

**ZURI** (formerly Limelight) is a cross-platform desktop application built with **Tauri v2**, **React**, **TypeScript**, **Tailwind CSS**, and **Rust** (`tokio`) to discover and control smart lights, Atomberg fans, and cast laptop audio to Google Cast and AirPlay 1 (RAOP) speakers over the local network with zero cloud accounts or subscription keys.

---

## Screenshots

| Default (Glass) | Swiss |
| :---: | :---: |
| ![Default dark theme showing room-grouped devices](Screenshots/zuri-1.png) | ![Swiss theme showing room-grouped devices](Screenshots/zuri-2.png) |
| **Default — Two-pane & Settings** | **Swiss — Two-pane & Light Controls** |
| ![Default dark theme in two-pane layout with appearance settings](Screenshots/zuri-5.png) | ![Swiss theme in two-pane layout with brightness, temperature, and color presets](Screenshots/zuri-6.png) |
| **Revu — Settings** | **Revu — Two-pane Layout** |
| ![Revu theme showing settings and theme picker](Screenshots/zuri-3.png) | ![Revu theme in two-pane layout with devices and settings](Screenshots/zuri-4.png) |

---

## Architecture

| Component | Purpose |
|---|---|
| [`src/`](src) | React + TypeScript + Tailwind CSS v4 frontend supporting single-pane or two-pane layouts (device list alongside an opened device, Automations, or Settings) in four themes: Glass (translucent Acrylic), Swiss, Revu and Poster. Room-grouped device tiles whose icon toggles and whose body opens the device, adaptive-contrast brightness & blackbody Kelvin pill sliders, HSB color presets, 33-scene browser, network discovery, appearance settings, and per-light settings modal. |
| [`src-tauri`](src-tauri/Cargo.toml) | Tauri v2 desktop shell bridging frontend IPC commands/events to `LightEngine`, managing the system tray (closing frees the webview, so ZURI idles at a few tens of MB), start at sign-in, the automation scheduler, the refresh loop (paused while in the tray), and live Acrylic backdrop updates. |
| [`crates/zuri-core`](crates/zuri-core/Cargo.toml) | Pure domain models (`SmartLight`, `LightState`, `WizScene`, `LightIconKind`), color & Kelvin math, async `LightProvider` drivers (`WiZ`, `Yeelight`, `LIFX`, `WLED`, `Hue`, `Govee`, `Shelly`, `Tasmota`, `Kasa`, `Matter`), atomic JSON persistence, and the `tokio` `LightEngine` actor with 150ms debouncing. |
| [`crates/zuri-platform`](crates/zuri-platform/Cargo.toml) | Cross-platform OS adapters (`OsAppPaths`, `NativeWindowEffects` for DWM Acrylic & rounded corners, and `NativeNotifier`). |
| [`crates/zuri-cast`](crates/zuri-cast/Cargo.toml) | Casts the laptop's system audio (WASAPI loopback, never the microphone) to Google Cast and AirPlay 1 (RAOP) speakers: mDNS discovery, Cast v2 over TLS with a per-session stream server, and unencrypted RAOP RTSP/RTP (`L16/44100/2`). |
| [`crates/zuri-atomberg`](crates/zuri-atomberg/Cargo.toml) | Local control of Atomberg smart fans: listens for their LAN beacons and state packets, and sends commands only to fans it has heard. |
| [`src-tauri/src/mcp.rs`](src-tauri/src/mcp.rs) | `zuri --mcp`: a Model Context Protocol server so AI agents can control the same devices. |

---

## Supported Smart Lighting Standards

1. **WiZ Connected** — Local UDP (`38899`) discovery & JSON-RPC (`getPilot`, `getSystemConfig`, `setPilot`, 33 factory scenes, `pulse`, `reboot`).
2. **Yeelight / Xiaomi** — SSDP multicast (`239.255.255.250:1982`) + TCP JSON-RPC (`55443`).
3. **LIFX** — Local binary UDP protocol (`56700`) with HSBK color control.
4. **WLED** — mDNS discovery (`_wled._tcp.local.`) + local HTTP JSON API (`/json`, `/json/state`).
5. **Philips Hue** — Local bridge discovery via mDNS (`_hue._tcp.local.`), link-button pairing (`POST /api`), and CLIP v2 per-light control (`https://<bridge>/clip/v2/resource/light`) — power, brightness, color temperature (`mirek`), CIE `xy` color, and breathe alert.
6. **Govee LAN** — UDP multicast discovery (`239.255.255.250:4001`, listening on `4002`) + unicast JSON control & status (`4003`) for power, brightness, Kelvin, and RGB.
7. **Shelly (Gen1 & Gen2/Gen3)** — mDNS discovery (`_shelly._tcp.local.`) with automatic Gen2+ JSON-RPC (`/rpc/Light.Set`, `RGB.Set`, `Switch.Set`, `Shelly.Reboot`) and Gen1 HTTP (`/light/0`, `/color/0`, `/relay/0`, `/reboot`).
8. **Tasmota** — Local HTTP JSON API (`/cm?cmnd=Status%200`, `Power`, `Dimmer`, `CT`, `Color`, `Power BLINK`, `Restart 1`), added by IP or probe.
9. **TP-Link Kasa** — Legacy local XOR-autokey protocol (`UDP/TCP 9999`) for both smart bulbs (`on_off`, `brightness`, `color_temp`, `hue`/`saturation`) and smart plugs/switches (`relay_state`).
10. **Matter (Controller)** — Pure-Rust Matter controller (`matter-controller`) supporting mDNS discovery (`_matter._tcp.local.` / `_matterc._udp.local.`), multi-admin setup-code commissioning (`11`/`21`-digit or `MT:...` QR payload), and local encrypted `OnOff`, `LevelControl`, and `ColorControl` control.

## Prerequisites

- **Same local network (Wi‑Fi / Ethernet)**: Zuri does not handle initial Wi‑Fi provisioning. Every device must already be connected to the same LAN as your computer, with mDNS/SSDP/UDP broadcast allowed (avoid guest networks or client/AP isolation).
- **Matter devices**: Already-on-Wi‑Fi Matter devices (e.g. added via Apple Home, Google Home, or Alexa) are **discoverable** on the LAN via `_matter._tcp.local.` over IPv6, **but** cannot be controlled until paired. Open the original app, enable **multi-admin / pairing mode** to get a setup pairing code, and pair it once in **Add a device**. Matter-over-Thread devices also require an existing **Thread Border Router** on the same IPv6 LAN.
- **Philips Hue**: The bridge is auto-discovered over mDNS (or enter its IP directly in **Add a device**). Press the physical link button on the bridge and click **Pair** once to import its bulbs over CLIP v2.
- **Govee LAN**: Enable *LAN Control* per device inside the Govee mobile app.
- **Tasmota**: Add manually by IP under **Add a device**.
- **MCP Server**: Toggle on or off anytime in **Settings → MCP Server** (enabled by default).

## Other devices

- **Google Home, Nest Audio, Cast groups and Cast-enabled TVs** — cast everything the laptop plays, from the device list or the tray icon. TVs (anything with a screen) are told apart from speakers by the Cast capability flags, not by name.
- **AirPlay 1 (RAOP) speakers and receivers** — mDNS discovery (`_raop._tcp.local.`) and RTSP/RTP streaming (`L16/44100/2`) for unencrypted receivers (`et=0`, e.g. Shairport Sync). Receivers requiring encrypted RSA-AES (`et=1`) or AirPlay 2 transient pairing are not yet supported.
- **Atomberg fans** — power, speed 1–6, sleep, timer, and the light (brightness and colour mode on models that have them), from the device list. Fans announce themselves on UDP `5625`; commands go to the fan on UDP `5600`. No Atomberg account or key is needed, but the fan must already be set up on your Wi‑Fi with the Atomberg app.

---

## Let AI agents control your devices (MCP)

The app's executable doubles as an MCP server: run it with `--mcp` and it speaks JSON-RPC on stdin/stdout. It opens no port for agents and never changes the app's saved devices. It only addresses devices saved in ZURI or found on your network, never an address an agent makes up.

Tools: `list_devices`, `discover_devices`, `get_light_state`, `set_light` (one light or a whole room), `control_fan`, `cast_audio`, `stop_casting`.

**Claude plugin (Claude Code and the Claude desktop app)**

This repository is also a Claude plugin marketplace. Install ZURI first, then add the marketplace and install the `zuri` plugin:

```sh
claude plugin marketplace add Intinine/Zuri
claude plugin install zuri@zuri
```

In the Claude desktop app, use **Add marketplace** with `Intinine/Zuri` instead. The plugin finds the installed app on its own (on Windows under `%LOCALAPPDATA%\ZURI` or `Program Files\ZURI`, on macOS in `/Applications/ZURI.app`) or a local `target/release` / `target/debug` build. To point it somewhere else, set `ZURI_BIN` to the full path of the executable. The launcher needs Node.js on your `PATH`.

**Manual setup**

Use the full path to your `zuri.exe` (after `cargo build -p zuri-tauri` it is `target\debug\zuri.exe`).

**Claude Code**

```sh
claude mcp add --scope user zuri -- "D:\VSCode\Zuri\target\debug\zuri.exe" --mcp
```

**Claude Desktop** — Settings → Developer → Edit Config, then add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "zuri": { "command": "D:\\VSCode\\Zuri\\target\\debug\\zuri.exe", "args": ["--mcp"] }
  }
}
```

**Gemini CLI** — add the same `mcpServers` entry to `~/.gemini/settings.json`.

Things to know:

- Audio an agent casts plays until it calls `stop_casting` or the agent app closes the server. The ZURI window doesn't show casts an agent started, and the reverse.
- Changes an agent makes to lights and fans show up in the window at its next refresh.

---

## The app

Three tabs: **Devices**, **Automations** and **Settings**.

- **Devices** lists everything in one place: lights grouped by room, then fans, then speakers and TVs. Tap a tile's round button to switch it (or start/stop casting); tap the rest of the tile to open its controls on the right. **Add device** scans for lights and Cast devices or adds a light by IP. Fans appear on their own.
- **Automations** run at a time of day on chosen weekdays: lights (all, a room, or one light) on/off with optional brightness and white temperature, fans on/off with optional speed, cast to a speaker or TV, or stop casting. They run while ZURI is open or in the tray; ones missed while the laptop slept are skipped rather than run late. **Run now** tries one immediately.
- **Settings → Appearance**: Choose between **Default (Glass/Acrylic)**, **Swiss**, **Revu**, and **Poster** themes, toggle the **Two-pane layout** (keep devices on the left with controls, Automations, or Settings on the right), and customize dark/light/system mode, transparency, opacity, and accent color.
- **Settings → Background**: *Keep running in the tray* (on by default for new installs) and *Start when you sign in*, which launches ZURI hidden in the tray (`--hidden`).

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
cargo run -p zuri-tauri -- --demo

# Build production installer / executable
npm run tauri:build
```
