import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import * as limits from "../src/limits.ts";

const relayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => readFileSync(path.join(relayDir, ...parts), "utf8");

test("the readme documents the protocol, the limits, self-hosting and the live run", () => {
  const readme = read("README.md");
  const sections = new Map(
    readme
      .split(/^## /m)
      .slice(1)
      .map((body) => [body.split("\n", 1)[0].trim(), body]),
  );
  for (const name of ["Protocol", "Limits", "Close codes", "Self-hosting", "Deployed run"]) {
    assert.ok(sections.has(name), `missing section ${name}`);
  }
  const lines = (name) => sections.get(name).split("\n");
  const hasRow = (name, prefix) =>
    lines(name).some((line) => line.replace(/\s+/g, " ").startsWith(prefix));
  for (const [key, value] of Object.entries(limits)) {
    if (typeof value !== "number") continue;
    assert.ok(hasRow("Limits", `| \`${key}\` | ${value} |`), `no limits row for ${key}`);
  }
  for (const { code, reason } of Object.values(limits.CLOSE)) {
    assert.ok(hasRow("Close codes", `| ${code} | \`${reason}\` |`), `no close row for ${code}`);
  }
  for (const term of ["wrangler login", "routes", "pnpm relay:deploy"]) {
    assert.ok(sections.get("Self-hosting").includes(term), `self-hosting lacks ${term}`);
  }
  const run = sections.get("Deployed run");
  assert.match(run, /\d{4}-\d{2}-\d{2}/);
  for (const term of ["wss://pi-relay.kirsteins.me", "scripts/smoke.mjs", "RELAY_SMOKE_OK"]) {
    assert.ok(run.includes(term), `deployed run lacks ${term}`);
  }
  const doc = readFileSync(
    path.join(relayDir, "..", "..", "docs", "remote-architecture.md"),
    "utf8",
  );
  assert.ok(doc.includes("](../apps/relay/README.md)"));
});
