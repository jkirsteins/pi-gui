// Runs Core-lane Playwright specs with the lane's environment, as `cross-env ... playwright test`
// does, but passes the remaining arguments through untouched: cross-env drops every `'` from
// them, so `-g "a user's skill ..."` would never match its test.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const child = spawn(
  process.execPath,
  [cli, "test", "-c", "apps/desktop/playwright.config.ts", ...process.argv.slice(2)],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      PI_APP_TEST_LANE: "core",
      PI_APP_REAL_AUTH: "0",
      PI_APP_TEST_MODE: "background",
    },
  },
);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", (code, signal) => process.exit(code ?? (signal === "SIGINT" ? 0 : 1)));
