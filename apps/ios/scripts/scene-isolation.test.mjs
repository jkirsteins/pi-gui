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
const checkPattern = /_swift_task_isCurrentExecutor|_swift_task_reportUnexpectedExecutor/;

function xcrun(args, input) {
  return execFileSync("xcrun", args, { encoding: "utf8", input, maxBuffer: 1 << 29 });
}

function scan() {
  const files = existsSync(objects) ? readdirSync(objects).filter((f) => f.endsWith(".o")) : [];
  assert.ok(files.length > 0, `no .o files in ${objects}; run "node apps/ios/scripts/ios.mjs build" first`);
  const functions = [];
  for (const file of files) {
    const out = xcrun(["objdump", "-d", "-r", "--no-show-raw-insn", path.join(objects, file)]);
    let current;
    for (const line of out.split("\n")) {
      const m = /^[0-9a-f]+ <(.+)>:$/.exec(line);
      if (m) {
        current = { mangled: m[1], hasCheck: false };
        functions.push(current);
      } else if (current && checkPattern.test(line)) {
        current.hasCheck = true;
      }
    }
  }
  const demangled = xcrun(["swift-demangle", "--simplified"], functions.map((f) => f.mangled).join("\n") + "\n").split("\n");
  return functions.map((f, i) => ({ name: demangled[i] ?? f.mangled, hasCheck: f.hasCheck }));
}

test("no closure in PiApp.body carries the main-actor runtime check", () => {
  const functions = scan();
  const bodyClosures = functions.filter((f) => f.name.includes("in PiApp.body.getter"));
  assert.ok(
    functions.some((f) => f.name.endsWith("in PiApp.body.getter")),
    "no function ends with 'in PiApp.body.getter'",
  );
  const checked = bodyClosures.filter((f) => f.hasCheck).map((f) => f.name);
  assert.deepEqual(checked, [], `closures in PiApp.body carry the main-actor runtime check:\n${checked.join("\n")}`);
  assert.ok(functions.some((f) => f.hasCheck), "no function has the runtime check; the scan cannot see it");
});
