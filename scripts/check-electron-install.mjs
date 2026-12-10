#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

function fail(message, electronDir) {
  let repair = electronDir
    ? `\nTo repair: delete ${path.join(electronDir, "dist")}, then run "node install.js" in ${electronDir}.`
    : "";
  if (electronDir && process.env.ELECTRON_SKIP_BINARY_DOWNLOAD) {
    repair +=
      "\nELECTRON_SKIP_BINARY_DOWNLOAD is set, so install.js skips the download and the repair does nothing. Unset it first.";
  }
  console.error(`Electron check failed: ${message}${repair}`);
  process.exit(1);
}

let electronDir = process.argv[2] && path.resolve(process.argv[2]);
if (!electronDir) {
  try {
    const desktopRequire = createRequire(path.join(root, "apps/desktop/package.json"));
    electronDir = path.dirname(desktopRequire.resolve("electron/package.json"));
  } catch (error) {
    fail(`the electron package is not installed (${error.message.split("\n")[0]}).`);
  }
}

const pathFile = path.join(electronDir, "path.txt");
if (!existsSync(pathFile)) {
  fail(`${pathFile} is missing, so Electron's download or unzip did not finish.`, electronDir);
}

if (readFileSync(pathFile, "utf8").trim() === "") {
  fail(`${pathFile} is empty, so Electron's install step did not finish.`, electronDir);
}

const { version } = JSON.parse(readFileSync(path.join(electronDir, "package.json"), "utf8"));
const binary = createRequire(path.join(electronDir, "package.json"))(electronDir);
const probe = spawnSync(binary, ["-e", "process.stdout.write(process.versions.electron)"], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  encoding: "utf8",
  timeout: 60_000,
});
if (probe.error || probe.status !== 0) {
  const reason = probe.error
    ? probe.error.message
    : `exit code ${probe.status}, signal ${probe.signal}: ${(probe.stderr || "").trim().split("\n")[0]}`;
  fail(
    `${binary} could not start (${reason}). Its files are incomplete, or a system library it needs is missing.`,
    electronDir,
  );
}
if (probe.stdout !== version) {
  fail(
    `${binary} starts but reports Electron "${probe.stdout}", while the electron package is ${version}. The unpacked files belong to another Electron version.`,
    electronDir,
  );
}
console.log(`Electron ${version} is installed and starts: ${binary}`);
