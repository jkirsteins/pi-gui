import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readDoc = () => readFileSync(path.join(repoRoot, "docs", "remote-architecture.md"), "utf8");

function sectionAt(text, headingPrefix, level) {
  const marker = "#".repeat(level);
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`${marker} ${headingPrefix}`));
  assert.notEqual(start, -1, `missing heading "${marker} ${headingPrefix}"`);
  const end = lines.findIndex(
    (line, index) => index > start && new RegExp(`^#{1,${level}} `).test(line),
  );
  return lines.slice(start, end === -1 ? undefined : end).join("\n");
}

function fencedBlocks(section, language) {
  const blocks = [];
  let current = null;
  for (const line of section.split("\n")) {
    if (current === null) {
      if (line === `\`\`\`${language}`) current = [];
    } else if (line.startsWith("```")) {
      blocks.push(current.join("\n"));
      current = null;
    } else {
      current.push(line);
    }
  }
  return blocks;
}

const UUID = "[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}";
const DATE = /\d{4}-\d{2}-\d{2}/;

test("each assumption has a result, versions and commands", () => {
  const doc = readDoc();
  const assumptions = sectionAt(doc, "Assumptions and proof", 2);
  for (const letter of ["a", "b", "c", "d", "e"]) {
    const section = sectionAt(assumptions, `(${letter})`, 3);
    const result = /^\*\*Result:\*\* (Holds|Fails)\s*$/m.exec(section);
    assert.ok(result, `(${letter}) needs "**Result:** Holds" or "**Result:** Fails"`);
    const versions = /^\*\*Versions:\*\*.*\d+\.\d+/m;
    assert.match(section, versions, `(${letter}) needs a versions line with a version number`);
    const commands = /\*\*Commands:\*\*\s*\n+```[a-z]*\n([\s\S]*?)```/.exec(section);
    assert.ok(commands, `(${letter}) needs a fenced commands block`);
    assert.ok(commands[1].trim().length > 0, `(${letter}) commands block is empty`);
    if (result[1] === "Fails") {
      assert.match(section, /^\*\*Replacement:\*\* \S/m, `(${letter}) needs a replacement`);
      assert.match(section, /^\*\*User agreement:\*\* \S/m, `(${letter}) needs the user agreement`);
    }
  }
});

test("the deployed relay run on the Workers Free plan is recorded", () => {
  const doc = readDoc();
  const section = sectionAt(doc, "Deployed relay run", 2);
  for (const needle of [
    "pi-remote-spike.janis-kirsteins.workers.dev",
    "Workers Free",
    "relay-client.mjs",
    "pi-remote-noise-spike",
    '"presence":"peer-left"',
    "NOISE_OK",
  ]) {
    assert.ok(section.includes(needle), `deployed relay run section lacks ${needle}`);
  }
  assert.match(section, DATE);
  const commands = fencedBlocks(section, "sh").join("\n").split("\n");
  for (const prefix of [
    "node spikes/remote-foundation/relay/relay-client.mjs wss://pi-remote-spike.janis-kirsteins.workers.dev",
    "cargo run --locked -q -p pi-remote-noise-spike -- wss://pi-remote-spike.janis-kirsteins.workers.dev",
  ]) {
    assert.ok(
      commands.some((line) => line.startsWith(prefix)),
      `no sh block line starts with ${prefix}`,
    );
  }
  const outputs = fencedBlocks(section, "text").join("\n");
  for (const needle of ['b got: {"presence":"peer-left","role":"a"}', "RELAY_OK", "NOISE_OK"]) {
    assert.ok(outputs.includes(needle), `no text block contains ${needle}`);
  }
});

test("the real APNs sandbox push is recorded", () => {
  const doc = readDoc();
  const section = sectionAt(doc, "APNs sandbox push", 2);
  for (const needle of [
    "api.sandbox.push.apple.com",
    "push-once.mjs",
    "status: 200",
    "Secrets left on the Worker: none",
  ]) {
    assert.ok(section.includes(needle), `APNs section lacks ${needle}`);
  }
  assert.match(section, DATE);
  assert.match(section, new RegExp(`apns-id: ${UUID}`));
  const commands = fencedBlocks(section, "sh").join("\n").split("\n");
  assert.ok(
    commands.some((line) =>
      line.includes(
        "node spikes/remote-foundation/relay/push-once.mjs --url https://pi-remote-spike.janis-kirsteins.workers.dev",
      ),
    ),
    "no sh block holds the push-once command",
  );
  const outputLines = fencedBlocks(section, "text").join("\n").split("\n");
  assert.ok(outputLines.includes("status: 200"), "no text block line is exactly status: 200");
  assert.ok(
    outputLines.some((line) => new RegExp(`^apns-id: ${UUID}$`).test(line)),
    "no text block line is an apns-id",
  );
});

test("the decisions and the layout are recorded and linked", () => {
  const doc = readDoc();
  const decisions = sectionAt(doc, "Confirmed decisions", 2);
  for (let number = 1; number <= 10; number += 1) {
    assert.match(decisions, new RegExp(`^${number}\\. \\*\\*`, "m"), `decision ${number} missing`);
  }
  for (const term of [
    "source of truth",
    "Durable Object",
    "Hibernation",
    "Noise",
    "Crux",
    "napi-rs",
    "APNs",
    "App Store",
    "kirsteins.me",
    "dogfood",
  ]) {
    assert.ok(decisions.toLowerCase().includes(term.toLowerCase()), `decisions lack "${term}"`);
  }
  const layout = sectionAt(doc, "Repository layout", 2);
  for (const entry of [
    "Cargo.toml",
    "crates/pi-remote-protocol/",
    "crates/pi-remote-node/",
    "crates/pi-remote-core/",
    "apps/relay/",
    "apps/ios/",
    "spikes/remote-foundation/",
  ]) {
    assert.ok(layout.includes(entry), `layout lacks ${entry}`);
  }
  const architecture = readFileSync(path.join(repoRoot, "docs", "architecture.md"), "utf8");
  assert.ok(architecture.includes("](remote-architecture.md)"), "docs/architecture.md has no link");
});

// SHA-256 of PRE_NAME_FIRST_MESSAGE in crates/pi-remote-protocol/tests/pairing.rs: a Noise test vector from fixed test keys, no access.
const ALLOWED_TEST_HEX = new Set([
  "968f0a29c613800c8ffa482f19643bd50ce364ae65199f1806c7ad550fed6201",
]);

function findSecrets(files) {
  const offenders = [];
  for (const { path: file, text } of files) {
    if (file.endsWith(".p8")) offenders.push(`${file}: .p8 file name`);
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) offenders.push(`${file}: PEM private key`);
    const hexRuns = text.match(/[0-9A-Fa-f]{100,}/g) ?? [];
    if (
      hexRuns.some((run) => !ALLOWED_TEST_HEX.has(createHash("sha256").update(run).digest("hex")))
    ) {
      offenders.push(`${file}: 100 or more hex digits`);
    }
    if (/PUSH_BEARER["']?\s*[=:]\s*["']?[A-Za-z0-9+/_-]{16,}/.test(text)) {
      offenders.push(`${file}: PUSH_BEARER value`);
    }
  }
  return offenders;
}

test("no APNs key, device token or bearer secret is committed", () => {
  const names = execFileSync("git", ["ls-files", "-z"], { cwd: repoRoot, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  const files = [];
  for (const file of names) {
    // Generated by `wrangler types`: its doc comments hold an example hex string.
    if (file === "apps/relay/worker-configuration.d.ts") continue;
    let buffer;
    try {
      buffer = readFileSync(path.join(repoRoot, file));
    } catch {
      files.push({ path: file, text: "" });
      continue;
    }
    files.push({ path: file, text: buffer.includes(0) ? "" : buffer.toString("utf8") });
  }
  assert.deepEqual(findSecrets(files), []);
});

test("planted secrets are caught", () => {
  const files = [
    { path: "planted/key.txt", text: `${"-----BEGIN "}${"PRIVATE KEY-----"}\nabc` },
    { path: "planted/hex.txt", text: "c".repeat(120) },
    { path: "planted/bearer.env", text: `${"PUSH_"}${"BEARER="}${"s".repeat(20)}` },
  ];
  assert.deepEqual(findSecrets(files), [
    "planted/key.txt: PEM private key",
    "planted/hex.txt: 100 or more hex digits",
    "planted/bearer.env: PUSH_BEARER value",
  ]);
});
