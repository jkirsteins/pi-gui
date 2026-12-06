// Runs one core spec with extra playwright arguments passed through untouched.
// cross-env re-parses its arguments in a shell, which drops apostrophes from a --grep string.
import { spawnSync } from "node:child_process";

const [spec, ...rest] = process.argv.slice(2);
const result = spawnSync(
  "pnpm",
  [
    "--dir",
    "../..",
    "exec",
    "playwright",
    "test",
    "-c",
    "apps/desktop/playwright.config.ts",
    spec,
    ...rest,
  ],
  {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      PI_APP_TEST_LANE: "core",
      PI_APP_REAL_AUTH: "0",
      PI_APP_TEST_MODE: "background",
    },
  },
);
process.exit(result.status ?? 1);
