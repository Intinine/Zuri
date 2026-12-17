import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();

function readJson(relPath) {
  return JSON.parse(readFileSync(resolve(root, relPath), "utf8"));
}

function readCargoWorkspaceVersion(relPath) {
  const raw = readFileSync(resolve(root, relPath), "utf8");
  const sectionMatch = raw.match(/\[workspace\.package\][\s\S]*?(?=\n\[|$)/);
  if (!sectionMatch) {
    throw new Error(`Could not find [workspace.package] in ${relPath}`);
  }
  const versionMatch = sectionMatch[0].match(/^\s*version\s*=\s*"([^"]+)"/m);
  if (!versionMatch) {
    throw new Error(`Could not find version in [workspace.package] of ${relPath}`);
  }
  return versionMatch[1];
}

const versions = {
  "package.json": readJson("package.json").version,
  "Cargo.toml": readCargoWorkspaceVersion("Cargo.toml"),
  "src-tauri/tauri.conf.json": readJson("src-tauri/tauri.conf.json").version,
  ".claude-plugin/plugin.json": readJson(".claude-plugin/plugin.json").version,
};

const unique = new Set(Object.values(versions));
if (unique.size !== 1) {
  console.error("Version mismatch detected across repository manifests:");
  for (const [file, ver] of Object.entries(versions)) {
    console.error(`  ${file}: ${ver}`);
  }
  process.exit(1);
}

const [expected] = [...unique];

const tagArgIndex = process.argv.indexOf("--tag");
if (tagArgIndex !== -1) {
  const rawTag = process.argv[tagArgIndex + 1] ?? "";
  const normalized = rawTag.replace(/^v/, "");
  if (normalized !== expected) {
    console.error(
      `Git tag "${rawTag}" does not match repository version "${expected}".`
    );
    process.exit(1);
  }
}

console.log(`All repository manifests match version ${expected}`);
