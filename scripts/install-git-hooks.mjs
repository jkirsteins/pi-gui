#!/usr/bin/env node
// Writes the pre-commit and pre-push shims into the hooks folder that all worktrees of this repository share.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const marker = "# pi-gui git hook.";
const shim = `#!/bin/sh
${marker} Written by scripts/install-git-hooks.mjs; edits here are overwritten.
root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
script="$root/scripts/git-hooks.mjs"
[ -f "$script" ] || exit 0
if ! command -v node >/dev/null 2>&1; then
  echo "pi-gui $(basename "$0") hook: node is not on PATH, so the hook did not run." >&2
  exit 0
fi
exec node "$script" "$(basename "$0")" "$@"
`;

function install() {
  const found = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-path", "hooks"], {
    encoding: "utf8",
  });
  if (found.error || found.status !== 0) return;
  const folder = found.stdout.trim();
  fs.mkdirSync(folder, { recursive: true });
  for (const name of ["pre-commit", "pre-push"]) {
    const file = path.join(folder, name);
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    if (current === shim && (fs.statSync(file).mode & 0o777) === 0o755) continue;
    if (current !== null && !current.includes(marker)) {
      process.stdout.write(
        `pi-gui: left the existing ${name} hook in ${folder} alone; the pi-gui checks will not run on ${name}.\n`,
      );
      continue;
    }
    const temp = `${file}.pi-gui-${process.pid}.tmp`;
    fs.writeFileSync(temp, shim, { mode: 0o755 });
    fs.chmodSync(temp, 0o755);
    fs.renameSync(temp, file);
  }
}

install();
