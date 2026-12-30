import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { createTestAuthority } from "../scripts/app-attest.mjs";
import { startRelay } from "./wrangler-dev.mjs";

const relayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(relayDir, "..", "..");
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

async function withDryRunBundle(fn) {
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
    return await fn(outdir);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(outdir, { recursive: true, force: true });
  }
}

function deployedRunSection(readme) {
  const heading = /^## Deployed run$/m.exec(readme);
  if (!heading) return undefined;
  const rest = readme.slice(heading.index + heading[0].length);
  const next = /^## /m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

test("one command deploys the relay to pi-relay.kirsteins.me", async () => {
  const rootPackage = readJson(path.join(repoRoot, "package.json"));
  assert.equal(rootPackage.scripts["relay:deploy"], "pnpm --filter @pi-gui/relay run deploy");
  const relayPackage = readJson(path.join(relayDir, "package.json"));
  assert.equal(relayPackage.scripts.deploy, "wrangler deploy");
  assert.equal(relayPackage.scripts.dev, "wrangler dev --var RELAY_MODE:development");
  const config = readJson(path.join(relayDir, "wrangler.jsonc"));
  assert.equal(config.name, "pi-relay");
  assert.deepEqual(config.routes, [{ pattern: "pi-relay.kirsteins.me", custom_domain: true }]);
  assert.equal(config.workers_dev, false);
  assert.deepEqual(config.durable_objects.bindings, [{ name: "ROOM", class_name: "Room" }]);
  assert.deepEqual(config.migrations, [{ tag: "v1", new_sqlite_classes: ["Room"] }]);
  assert.equal("vars" in config, false);

  await withDryRunBundle((outdir) => {
    assert.ok(existsSync(path.join(outdir, "worker.js")));
  });

  const authority = await createTestAuthority();
  const relay = await startRelay({ production: true, testRoot: authority.root });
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

test("the deployed run records a live smoke run of the current bundle in production mode", async () => {
  const hash = await withDryRunBundle((outdir) =>
    createHash("sha256")
      .update(readFileSync(path.join(outdir, "worker.js")))
      .digest("hex"),
  );
  const readme = readFileSync(path.join(relayDir, "README.md"), "utf8");
  const section = deployedRunSection(readme);
  assert.ok(section, "README has no Deployed run section");
  const hashes = [...section.matchAll(/\b[0-9a-f]{64}\b/g)];
  const last = hashes.at(-1);
  assert.ok(last, "no SHA-256 in the Deployed run section");
  assert.equal(last[0], hash, "the last recorded SHA-256 is not the current bundle's");
  const after = section.slice(last.index + 64);
  const blocks = [...after.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]);
  const command = blocks.findIndex((block) =>
    /^node apps\/relay\/scripts\/smoke\.mjs wss:\/\/pi-relay\.kirsteins\.me(\s.*)?$/m.test(block),
  );
  assert.ok(command >= 0, "no smoke command after the recorded hash");
  const lines = (blocks[command + 1] ?? "").split("\n").map((line) => line.trim());
  let from = 0;
  for (const step of [
    "desktop ready",
    "unproven phone refused",
    "bypass refused",
    "test attestation refused",
    "unpaired phone refused",
    "desktop got no phone",
  ]) {
    const at = lines.indexOf(step, from);
    assert.ok(at >= 0, `smoke output has no "${step}" in order`);
    from = at + 1;
  }
  assert.ok(!lines.some((line) => line.includes("RELAY_SMOKE_FAILED")));
  assert.equal(lines.filter(Boolean).at(-1), "RELAY_SMOKE_OK");
});

test("the deployed run check reads only the Deployed run section", () => {
  const section = deployedRunSection(
    "## Deployed run\n" + "a".repeat(64) + "\n\n## Unrelated notes\n" + "b".repeat(64) + "\n",
  );
  assert.ok(section.includes("a".repeat(64)));
  assert.ok(!section.includes("b".repeat(64)));
});
