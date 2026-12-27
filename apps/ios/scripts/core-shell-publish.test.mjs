import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const file = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "Pi",
  "Shell",
  "CoreShell.swift",
);

// The text from the line holding `start` to the brace that closes it.
function body(source, start) {
  const at = source.indexOf(start);
  if (at < 0) throw new Error(`"${start}" is missing.`);
  const open = source.indexOf("{", at);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") depth -= 1;
    if (depth === 0) return source.slice(open, i + 1);
  }
  throw new Error(`"${start}" has no closing brace.`);
}

export function checkCoreShell(source) {
  const send = body(source, "func send(");
  if (!/handle\(.*origin:\s*\.send\)/.test(send))
    throw new Error("send must call handle with origin: .send.");
  if (send.includes(".resolve")) throw new Error("send must not use .resolve.");
  const resolve = body(source, "private func resolve(");
  if (!/handle\(.*origin:\s*\.resolve\)/.test(resolve))
    throw new Error("resolve must call handle with origin: .resolve.");
  if (resolve.includes(".send")) throw new Error("resolve must not use .send.");
  const handle = body(source, "private func handle(");
  if (!handle.includes("perform(request.effect, id: request.id, origin: origin)")) {
    throw new Error("handle must forward its origin to perform.");
  }
  if (handle.includes(".send") || handle.includes(".resolve"))
    throw new Error("handle must not pick an origin.");
  const at = source.indexOf("case .render:");
  if (at < 0) throw new Error("The .render case is missing.");
  const rest = source.slice(at + "case .render:".length);
  const next = rest.search(/^\s*case \./m);
  const render = rest.slice(0, next < 0 ? rest.length : next).trim();
  if (!/^publisher\.publish\(\[UInt8\]\(core\.view\(\)\), origin: origin\)$/.test(render)) {
    throw new Error(
      `The .render case must only call publisher.publish with its origin, not "${render}".`,
    );
  }
  if (source.includes("publishView")) throw new Error("publishView must not exist.");
  const decodes = source
    .split("\n")
    .filter((line) => line.includes("ViewModel.bincodeDeserialize"));
  if (decodes.length !== 2)
    throw new Error(
      `ViewModel is decoded in ${decodes.length} places, expected 2 (init and the publisher).`,
    );
}

const real = fs.readFileSync(file, "utf8");

test("CoreShell routes its own events and the core's answers to the right origin", () => {
  checkCoreShell(real);
});

test("the check fails when send uses .resolve", () => {
  const broken = real.replace(
    /(handle\(core\.update\(data: Data\(bytes\)\), origin: )\.send/,
    "$1.resolve",
  );
  assert.notEqual(broken, real);
  assert.throws(() => checkCoreShell(broken), /send/);
});

test("the check fails when resolve uses .send", () => {
  const broken = real.replace(
    /(handle\(core\.resolve\(id: id, data: Data\(bytes\)\), origin: )\.resolve/,
    "$1.send",
  );
  assert.notEqual(broken, real);
  assert.throws(() => checkCoreShell(broken), /resolve/);
});

test("the check fails when .render calls publishView()", () => {
  const broken = real.replace(
    /publisher\.publish\(\[UInt8\]\(core\.view\(\)\), origin: origin\)/,
    "publishView()",
  );
  assert.notEqual(broken, real);
  assert.throws(() => checkCoreShell(broken), /render|publishView/);
});

test("the check fails when handle forwards a fixed origin", () => {
  const broken = real.replace(
    "perform(request.effect, id: request.id, origin: origin)",
    "perform(request.effect, id: request.id, origin: .send)",
  );
  assert.notEqual(broken, real);
  assert.throws(() => checkCoreShell(broken), /handle/);
});
