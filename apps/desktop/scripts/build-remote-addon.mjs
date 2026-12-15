// Builds the universal (arm64 + x86_64) macOS addon of crates/pi-remote-node into out/native.
import { spawnSync } from "node:child_process";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin") {
  console.log("Skipping the remote bridge addon build outside macOS.");
  process.exit(0);
}

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(desktopDir, "..", "..");
const outputDir = path.join(desktopDir, "out", "native");
const output = path.join(outputDir, "pi_remote_node.node");
const targets = ["aarch64-apple-darwin", "x86_64-apple-darwin"];
const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};

function run(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, env, stdio: "inherit" });
  if (result.error?.code === "ENOENT") {
    return undefined;
  }
  if (result.status !== 0) {
    console.error(`Building the remote bridge addon failed: ${command} ${args.join(" ")}`);
    process.exit(result.status ?? 1);
  }
  return result;
}

if (!run("cargo", ["--version"])) {
  console.error(
    "Building pi-gui on macOS needs Rust for the remote bridge addon, and cargo was not found.\n" +
      "Install it from https://rustup.rs, then run this build again.",
  );
  process.exit(1);
}
if (!run("rustup", ["target", "add", ...targets])) {
  console.error(
    `cargo is installed but rustup is not, so the targets ${targets.join(" and ")} cannot be added.\n` +
      "Install Rust with rustup from https://rustup.rs.",
  );
  process.exit(1);
}
for (const target of targets) {
  run("cargo", [
    "build",
    "--locked",
    "--release",
    "-p",
    "pi-remote-node",
    "--features",
    "node",
    "--lib",
    "--target",
    target,
  ]);
}

mkdirSync(outputDir, { recursive: true });
const partial = `${output}.partial`;
rmSync(partial, { force: true });
run("lipo", [
  "-create",
  ...targets.map((target) =>
    path.join(repoRoot, "target", target, "release", "libpi_remote_node.dylib"),
  ),
  "-output",
  partial,
]);
renameSync(partial, output);
console.log(`Built the remote bridge addon at ${output}`);
