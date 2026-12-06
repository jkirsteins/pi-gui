// Runs one core spec with extra playwright arguments passed through untouched.
// No shell is involved on any platform: cross-env and `shell: true` both re-split arguments,
// which breaks a --grep string containing an apostrophe or spaces.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

export function playwrightInvocation(argv, env = process.env) {
  const [spec, ...rest] = argv;
  const cli = createRequire(`${repoRoot}package.json`).resolve("@playwright/test/cli");
  return {
    command: process.execPath,
    args: [cli, "test", "-c", "apps/desktop/playwright.config.ts", spec, ...rest],
    options: {
      cwd: repoRoot,
      stdio: "inherit",
      env: {
        ...env,
        PI_APP_TEST_LANE: "core",
        PI_APP_REAL_AUTH: "0",
        PI_APP_TEST_MODE: "background",
      },
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { command, args, options } = playwrightInvocation(process.argv.slice(2));
  process.exit(spawnSync(command, args, options).status ?? 1);
}
