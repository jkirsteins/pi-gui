import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { startRelay } from "./wrangler-dev.mjs";

const relayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(relayDir, "..", "..");
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

test("one command deploys the relay to pi-relay.kirsteins.me", async () => {
  const rootPackage = readJson(path.join(repoRoot, "package.json"));
  assert.equal(rootPackage.scripts["relay:deploy"], "pnpm --filter @pi-gui/relay run deploy");
  const relayPackage = readJson(path.join(relayDir, "package.json"));
  assert.equal(relayPackage.scripts.deploy, "wrangler deploy");
  const config = readJson(path.join(relayDir, "wrangler.jsonc"));
  assert.equal(config.name, "pi-relay");
  assert.deepEqual(config.routes, [{ pattern: "pi-relay.kirsteins.me", custom_domain: true }]);
  assert.equal(config.workers_dev, false);
  assert.deepEqual(config.durable_objects.bindings, [{ name: "ROOM", class_name: "Room" }]);
  assert.deepEqual(config.migrations, [{ tag: "v1", new_sqlite_classes: ["Room"] }]);

  const home = mkdtempSync(path.join(tmpdir(), "pi-relay-home-"));
  const outdir = mkdtempSync(path.join(tmpdir(), "pi-relay-out-"));
  try {
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !/^(npm_|PNPM_|NODE_TEST_)/i.test(name)),
    );
    env.HOME = home;
    env.WRANGLER_SEND_METRICS = "false";
    delete env.CLOUDFLARE_API_TOKEN;
    delete env.CLOUDFLARE_ACCOUNT_ID;
    delete env.CLOUDFLARE_API_KEY;
    const pnpm = path.join(repoRoot, "node_modules", "pnpm", "bin", "pnpm.cjs");
    const dry = spawnSync(
      process.execPath,
      [pnpm, "relay:deploy", "--dry-run", "--outdir", outdir],
      { cwd: repoRoot, env, encoding: "utf8", timeout: 120_000 },
    );
    assert.equal(dry.status, 0, `${dry.stdout}\n${dry.stderr}`);
    assert.ok(
      existsSync(path.join(outdir, "worker.js")),
      `pnpm relay:deploy --dry-run wrote no worker.js:\n${dry.stdout}\n${dry.stderr}`,
    );
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(outdir, { recursive: true, force: true });
  }

  const relay = await startRelay();
  try {
    const smoke = spawnSync(
      process.execPath,
      [path.join(relayDir, "scripts", "smoke.mjs"), relay.url],
      { encoding: "utf8", timeout: 60_000 },
    );
    assert.equal(smoke.status, 0, `${smoke.stdout}\n${smoke.stderr}`);
    assert.match(smoke.stdout, /RELAY_SMOKE_OK/);
  } finally {
    await relay.stop();
  }
});
