import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

function arg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 ? process.argv[idx + 1] : undefined;
}

const dir = resolve(arg("--dir") ?? ".");
const version = arg("--version");
const tag = arg("--tag");
const repo = arg("--repo");
const outPath = resolve(arg("--out") ?? "latest.json");

if (!version || !tag || !repo) {
  console.error(
    "Usage: node scripts/generate-latest-json.mjs --dir <dir> --version <ver> --tag <tag> --repo <owner/repo> --out <file>"
  );
  process.exit(1);
}

function walk(current) {
  const results = [];
  for (const entry of readdirSync(current)) {
    const full = join(current, entry);
    if (statSync(full).isDirectory()) {
      results.push(...walk(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

const files = walk(dir);
const byName = new Map(files.map((f) => [basename(f), f]));

function findPair(suffix) {
  const sigFile = files.find((f) => f.endsWith(`${suffix}.sig`));
  if (!sigFile) return null;
  const targetName = basename(sigFile).slice(0, -4); // strip ".sig"
  if (!byName.has(targetName)) return null;
  return {
    name: targetName,
    signature: readFileSync(sigFile, "utf8").trim(),
  };
}

function assetUrl(fileName) {
  // GitHub Releases normalizes spaces to dots in uploaded asset URLs.
  const normalized = fileName.replace(/\s+/g, ".");
  return `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(normalized)}`;
}

const platforms = {};

const winNsis = findPair("-setup.exe") ?? findPair(".msi");
if (winNsis) {
  platforms["windows-x86_64"] = {
    signature: winNsis.signature,
    url: assetUrl(winNsis.name),
  };
}

const macApp = findPair(".app.tar.gz");
if (macApp) {
  const entry = {
    signature: macApp.signature,
    url: assetUrl(macApp.name),
  };
  platforms["darwin-aarch64"] = entry;
  platforms["darwin-x86_64"] = entry;
}

const linuxAppImage = findPair(".AppImage");
if (linuxAppImage) {
  platforms["linux-x86_64"] = {
    signature: linuxAppImage.signature,
    url: assetUrl(linuxAppImage.name),
  };
}

if (Object.keys(platforms).length === 0) {
  console.log("No .sig updater artifacts found; skipping latest.json generation.");
  process.exit(0);
}

const manifest = {
  version,
  notes: `Zuri ${tag}`,
  pub_date: new Date().toISOString(),
  platforms,
};

writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(
  `Generated ${outPath} for platforms: ${Object.keys(platforms).join(", ")}`
);
