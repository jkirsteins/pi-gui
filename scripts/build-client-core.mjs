// Builds the shared client core as WebAssembly for the desktop window.
// Usage: node scripts/build-client-core.mjs [--out <dir>]; the default folder is crates/pi-client-wasm/pkg.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wasmBindgenVersion = "0.2.131";
const toolsRoot = path.join(repoRoot, "target", "tools");
const wasmBindgen = path.join(
  toolsRoot,
  "bin",
  process.platform === "win32" ? "wasm-bindgen.exe" : "wasm-bindgen",
);
const outFlag = process.argv.indexOf("--out");
const outDir = path.resolve(
  outFlag >= 0 ? process.argv[outFlag + 1] : path.join(repoRoot, "crates", "pi-client-wasm", "pkg"),
);
const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: repoRoot, env, ...options });
  if (result.error?.code === "ENOENT") return undefined;
  return result;
}

function runChecked(command, args) {
  const result = run(command, args, { stdio: "inherit" });
  if (!result || result.status !== 0) {
    console.error(`Building the client core failed: ${command} ${args.join(" ")}`);
    process.exit(result?.status ?? 1);
  }
}

/** The path of pi_client_wasm.wasm that cargo reported in its JSON messages. */
export function wasmArtifact(stdout) {
  let found;
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("{")) continue;
    const message = JSON.parse(line);
    if (message.reason === "compiler-artifact" && message.target?.name === "pi_client_wasm") {
      found = message.filenames.find((file) => file.endsWith(".wasm")) ?? found;
    }
  }
  if (!found) throw new Error("cargo did not report pi_client_wasm.wasm");
  return found;
}

function main() {
  if (!run("cargo", ["--version"], { stdio: "ignore" })) {
    console.error(
      "Building pi-gui needs Rust for the shared client core, and cargo was not found.\n" +
        "Install it from https://rustup.rs, then run this build again.",
    );
    process.exit(1);
  }

  const installed = run(wasmBindgen, ["--version"], { encoding: "utf8" });
  if (installed?.stdout?.trim() !== `wasm-bindgen ${wasmBindgenVersion}`) {
    runChecked("cargo", [
      "install",
      "wasm-bindgen-cli",
      "--version",
      wasmBindgenVersion,
      "--locked",
      "--root",
      toolsRoot,
    ]);
  }

  const built = run(
    "cargo",
    [
      "build",
      "--locked",
      "--release",
      "-p",
      "pi-client-wasm",
      "--target",
      "wasm32-unknown-unknown",
      "--message-format=json-render-diagnostics",
    ],
    { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  let wasm;
  try {
    if (built?.status !== 0) throw new Error("cargo build failed");
    wasm = wasmArtifact(built.stdout);
  } catch (error) {
    console.error(`Building the client core failed: cargo build (${error.message})`);
    process.exit(built?.status || 1);
  }
  mkdirSync(outDir, { recursive: true });
  runChecked(wasmBindgen, ["--target", "web", "--out-dir", outDir, wasm]);

  const base64 = readFileSync(path.join(outDir, "pi_client_wasm_bg.wasm")).toString("base64");
  writeFileSync(
    path.join(outDir, "pi_client_wasm_bytes.js"),
    `export const bytes = Uint8Array.from(atob("${base64}"), (c) => c.charCodeAt(0));\n`,
  );
  writeFileSync(
    path.join(outDir, "pi_client_wasm_bytes.d.ts"),
    "export declare const bytes: Uint8Array;\n",
  );
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  main();
}
