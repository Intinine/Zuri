#!/usr/bin/env node
// Starts the installed ZURI app as an MCP server (`zuri --mcp`) for the Claude plugin.
// The plugin ships no binary: it finds ZURI on this machine, or uses ZURI_BIN if set.
// stdout belongs to JSON-RPC, so this script only ever writes to stderr.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, delimiter } from "node:path";
import { fileURLToPath } from "node:url";

const exeNames = process.platform === "win32" ? ["zuri.exe", "limelight.exe"] : ["zuri", "limelight"];
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = process.env;

function candidates() {
  const list = [];
  if (env.ZURI_BIN) list.push(env.ZURI_BIN);

  for (const exe of exeNames) {
    if (process.platform === "win32") {
      for (const base of [env.LOCALAPPDATA, env.ProgramFiles, env["ProgramFiles(x86)"]]) {
        if (base) list.push(join(base, "Zuri", exe), join(base, "ZURI", exe));
      }
    } else if (process.platform === "darwin") {
      list.push(
        `/Applications/Zuri.app/Contents/MacOS/${exe}`,
        `/Applications/ZURI.app/Contents/MacOS/${exe}`,
      );
      if (env.HOME) {
        list.push(
          join(env.HOME, `Applications/Zuri.app/Contents/MacOS/${exe}`),
          join(env.HOME, `Applications/ZURI.app/Contents/MacOS/${exe}`),
        );
      }
    } else {
      list.push(`/usr/bin/${exe}`, `/usr/local/bin/${exe}`);
    }

    // A local build of this repository.
    list.push(join(repoRoot, "target", "release", exe), join(repoRoot, "target", "debug", exe));

    for (const dir of (env.PATH || "").split(delimiter)) {
      if (dir) list.push(join(dir, exe));
    }
  }
  return list;
}

const bin = candidates().find((p) => existsSync(p));

if (!bin) {
  console.error(
    "ZURI MCP: could not find the ZURI app.\n" +
      "Install ZURI from https://github.com/Intinine/Zuri/releases, or build it with\n" +
      "`cargo build -p zuri-tauri`, or set ZURI_BIN to the full path of the\n" +
      `ZURI executable (${exeNames[0]}).`,
  );
  process.exit(1);
}

const child = spawn(bin, ["--mcp"], { stdio: "inherit", windowsHide: true });
const signalHandlers = new Map();
for (const sig of ["SIGINT", "SIGTERM"]) {
  const handler = () => child.kill(sig);
  signalHandlers.set(sig, handler);
  process.on(sig, handler);
}
child.on("error", (err) => {
  console.error(`ZURI MCP: failed to start ${bin}: ${err.message}`);
  process.exit(1);
});
child.on("exit", (code, signal) => {
  for (const [sig, handler] of signalHandlers) {
    process.removeListener(sig, handler);
  }
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
