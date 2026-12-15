#!/usr/bin/env node
// Packages pi-gui for macOS arm64 and x64 and runs the packaged remote bridge smoke test on each.
// The x64 app runs under Rosetta. Fails on the first problem.
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(desktopDir, "..", "..");
const addon = path.join(desktopDir, "out", "native", "pi_remote_node.node");
const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};

function run(command, args, options = {}) {
  console.log(`$ ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? repoRoot,
    env: { ...env, ...options.env },
    stdio: options.capture ? ["ignore", "pipe", "inherit"] : "inherit",
    encoding: "utf8",
  });
  if (result.status !== 0) {
    console.error(`check-packaged-remote-bridge failed: ${command} ${args.join(" ")}`);
    process.exit(result.status ?? 1);
  }
  return result.stdout;
}

if (process.platform !== "darwin") {
  console.error("The packaged remote bridge check runs on macOS only.");
  process.exit(1);
}

run("pnpm", ["--filter", "@pi-gui/desktop", "run", "build"]);

const archs = run("lipo", ["-archs", addon], { capture: true }).trim().split(/\s+/).sort();
if (archs.join(" ") !== "arm64 x86_64") {
  console.error(`The addon must hold exactly arm64 and x86_64, but has: ${archs.join(" ")}`);
  process.exit(1);
}

const builds = [
  { arch: "arm64", dir: "release-remote-arm64", extra: [] },
  // The default rebuild would turn the shared node-pty into x86_64 and break arm64 runs.
  { arch: "x64", dir: "release-remote-x64", extra: ["-c.npmRebuild=false"] },
];
for (const { arch, dir, extra } of builds) {
  run(
    "pnpm",
    [
      "exec",
      "electron-builder",
      "--mac",
      `--${arch}`,
      "--dir",
      "--publish",
      "never",
      ...extra,
      `-c.directories.output=${dir}`,
    ],
    { cwd: desktopDir },
  );
}
for (const { arch, dir } of builds) {
  run(
    "pnpm",
    [
      "exec",
      "playwright",
      "test",
      "-c",
      "apps/desktop/playwright.config.ts",
      "apps/desktop/tests/production/packaged-remote-bridge.spec.ts",
    ],
    {
      env: {
        PI_APP_TEST_MODE: "background",
        PI_APP_TEST_RELEASE_DIR: dir,
        PI_APP_TEST_EXPECTED_ARCH: arch,
      },
    },
  );
}
console.log("The packaged arm64 and x64 apps load the addon and connect to a local relay.");
