import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const objects = path.join(
  root,
  "target/ios/Build/Intermediates.noindex/Pi.build/Debug-iphonesimulator/Pi.build/Objects-normal/arm64",
);
const checkPattern = /swift_task_isCurrentExecutor|swift_task_reportUnexpectedExecutor/;

function xcrun(args, input) {
  return execFileSync("xcrun", args, { encoding: "utf8", input, maxBuffer: 1 << 29 });
}

function scan() {
  const files = existsSync(objects) ? readdirSync(objects).filter((f) => f.endsWith(".o")) : [];
  assert.ok(
    files.length > 0,
    `no .o files in ${objects}; run "node apps/ios/scripts/ios.mjs build" first`,
  );
  const functions = [];
  for (const file of files) {
    const text = xcrun(
      ["swift-demangle", "--simplified"],
      xcrun(["objdump", "-d", "-r", "--no-show-raw-insn", path.join(objects, file)]),
    );
    let current;
    for (const line of text.split("\n")) {
      const m = /^[0-9a-f]+ <(.+)>:$/.exec(line);
      if (m) {
        current = { name: m[1], hasCheck: false, refs: [] };
        functions.push(current);
        continue;
      }
      const r = /ARM64_RELOC_\w+\s+(.+)$/.exec(line);
      if (current && r) {
        current.refs.push(r[1].trim());
        if (checkPattern.test(r[1])) current.hasCheck = true;
      }
    }
  }
  return functions;
}

function windowContent(functions) {
  const byName = new Map(functions.map((f) => [f.name, f]));
  const isLocal = (n) => byName.has(n) && /closure #|partial apply|thunk for/.test(n);
  const callers = functions.filter(
    (f) =>
      !f.name.startsWith("WindowGroup.") && f.refs.some((r) => r.startsWith("WindowGroup.init(")),
  );
  const seen = new Set();
  const todo = callers.flatMap((c) => c.refs.filter(isLocal));
  while (todo.length > 0) {
    const n = todo.pop();
    if (seen.has(n)) continue;
    seen.add(n);
    todo.push(...byName.get(n).refs.filter(isLocal));
  }
  return { byName, callers, reached: [...seen] };
}

test("the closure passed to WindowGroup carries no main-actor runtime check", () => {
  const functions = scan();
  const { byName, callers, reached } = windowContent(functions);
  assert.ok(callers.length > 0, "no function calls a WindowGroup initializer");
  assert.ok(
    reached.some((n) => n.includes("closure #")),
    "found no closure passed to WindowGroup",
  );
  const checked = reached.filter((n) => byName.get(n).hasCheck);
  assert.deepEqual(
    checked,
    [],
    `closures passed to WindowGroup carry the main-actor runtime check:\n${checked.join("\n")}`,
  );
  assert.ok(
    functions.some((f) => f.hasCheck),
    "no function has the runtime check; the scan cannot see it",
  );
});
