// Keeps client logic in the shared Rust core: the crate graph, the moved items and the TypeScript ratchet.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const cargoEnv = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};

export function cargoTree(root, args) {
  const result = spawnSync("cargo", ["tree", ...args, "-e", "normal", "--prefix", "none"], {
    cwd: root,
    env: cargoEnv,
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(`cargo tree ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout
    .split("\n")
    .map((line) => line.trim().split(" ")[0])
    .filter(Boolean);
}

export function crateErrors(root) {
  const errors = [];
  const phone = cargoTree(root, ["-p", "pi-remote-core"]);
  const window = cargoTree(root, ["-p", "pi-client-wasm", "--target", "wasm32-unknown-unknown"]);
  const core = [...new Set(cargoTree(root, ["-p", "pi-client-core"]))];
  if (!phone.includes("pi-client-core"))
    errors.push("pi-remote-core does not depend on pi-client-core.");
  if (!window.includes("pi-client-core"))
    errors.push("pi-client-wasm does not depend on pi-client-core.");
  if (core.length !== 1 || core[0] !== "pi-client-core") {
    errors.push(`pi-client-core must have no dependencies, but lists ${core.join(", ")}.`);
  }
  for (const crate of ["pi-client-core", "pi-client-wasm"]) {
    const manifest = readFileSync(path.join(root, "crates", crate, "Cargo.toml"), "utf8");
    if (!/^\[lints\]\s*\nworkspace\s*=\s*true/m.test(manifest)) {
      errors.push(`crates/${crate}/Cargo.toml must have [lints] with workspace = true.`);
    }
  }
  return errors;
}

export function checkClientCoreOwner(root) {
  return [...crateErrors(root)];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = checkClientCoreOwner(process.cwd());
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else console.log("Client core ownership passed.");
}
