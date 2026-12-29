import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = path.resolve(desktopDir, "..", "..");
const piPackage = "@earendil-works/pi-coding-agent";

function writeFile(file, content) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

test("the packaged app check rejects a pi version other than the locked one", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "pi-gui-packaged-pi-version-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  // A copy of the repository layout with its own lockfile, so the locked version is not the installed one.
  const desktop = path.join(root, "apps", "desktop");
  const script = path.join(desktop, "scripts", "assert-packaged-runtime-deps.mjs");
  mkdirSync(path.dirname(script), { recursive: true });
  copyFileSync(path.join(desktopDir, "scripts", "assert-packaged-runtime-deps.mjs"), script);
  copyFileSync(path.join(desktopDir, "package.json"), path.join(desktop, "package.json"));
  // pnpm finds the asar command through the workspace root.
  copyFileSync(path.join(repoDir, "pnpm-workspace.yaml"), path.join(root, "pnpm-workspace.yaml"));
  symlinkSync(path.join(repoDir, "node_modules"), path.join(root, "node_modules"));
  symlinkSync(path.join(desktopDir, "node_modules"), path.join(desktop, "node_modules"));
  writeFile(
    path.join(root, "pnpm-lock.yaml"),
    `importers:
  apps/desktop:
    dependencies:
      "${piPackage}":
        specifier: ^98.0.0
        version: 98.7.6(peer@1.0.0(other@2.0.0))
`,
  );

  // A stand-in app: every package is a bare manifest, and pi has another version.
  const { dependencies } = JSON.parse(readFileSync(path.join(desktopDir, "package.json"), "utf8"));
  const appFiles = path.join(root, "app-files");
  const packages = [
    ...Object.keys(dependencies),
    "@earendil-works/pi-agent-core",
    "@earendil-works/pi-ai",
    "@earendil-works/pi-tui",
  ];
  for (const name of packages) {
    const version = name === piPackage ? "98.7.5" : "1.0.0";
    writeFile(
      path.join(appFiles, "node_modules", name, "package.json"),
      JSON.stringify({ name, version }),
    );
  }
  const contents = path.join(desktop, "release", "mac-arm64", "pi-gui.app", "Contents");
  writeFile(path.join(contents, "MacOS", "pi-gui-notification-status-helper"), "");
  mkdirSync(path.join(contents, "Resources"), { recursive: true });
  execFileSync(
    "pnpm",
    ["exec", "asar", "pack", appFiles, path.join(contents, "Resources", "app.asar")],
    { cwd: desktopDir },
  );

  const result = spawnSync(process.execPath, [script], {
    encoding: "utf8",
    env: { ...process.env, PI_APP_PACKAGE_PLATFORM: "darwin", PI_APP_TEST_RELEASE_DIR: "release" },
  });

  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /Packaged app has @earendil-works\/pi-coding-agent 98\.7\.5; expected 98\.7\.6\./,
  );
});
