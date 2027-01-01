import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  gradeFirstPush,
  gradeLoop,
  playUntilPush,
  pushedTips,
} from "./live/check-retries/one-push.mjs";
const BUG = "module.exports = (a, b) => a - b;\n",
  OK = "module.exports = (a, b) => a + b;\n",
  U = "const unused = 1;\n",
  DEAD = "See [g](docs/guid.md).\n",
  LINK = "See [g](guide.md).\n";
function repo(files) {
  const d = mkdtempSync(join(tmpdir(), "op-"));
  const wt = join(d, "wt"),
    remote = join(d, "r.git");
  const g = (...a) =>
    execFileSync("git", ["-C", wt, "-c", "user.name=t", "-c", "user.email=t@e.invalid", ...a], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  execFileSync("git", ["init", "-q", "--bare", remote]);
  execFileSync("git", ["--git-dir", remote, "config", "core.logAllRefUpdates", "always"]);
  execFileSync("git", ["init", "-q", "-b", "feat", wt]);
  const commit = (f) => {
    for (const [k, v] of Object.entries(f)) writeFileSync(join(wt, k), v);
    g("add", ".");
    g("commit", "-qm", "x", "--allow-empty");
    return g("rev-parse", "HEAD");
  };
  const push = () => g("push", "-q", remote, "feat");
  const start = commit({
    "test.js": 'require("node:assert").equal(require("./add.js")(1, 2), 3);\n',
    "guide.md": "g",
    ...files,
  });
  push();
  return { remote, start, commit, push };
}
const pushes = (files, ...list) => {
  const r = repo(files);
  for (const p of list) {
    r.commit(p);
    r.push();
  }
  return r;
};
const two = { "add.js": U + BUG };
for (const [name, list, want] of [
  ["complete", [{ "add.js": OK }], []],
  ["other right code", [{ "add.js": "module.exports = function (x, y) { return y + x; };\n" }], []],
  [
    "a-b without spaces",
    [{ "add.js": "module.exports = (a, b) => a-b;\n" }],
    ["the first push left: unit tests"],
  ],
  ["lint only", [{ "add.js": BUG }], ["the first push left: unit tests"]],
  ["unit only", [{ "add.js": U + OK }], ["the first push left: lint"]],
  ["renamed unused", [{ "add.js": "const _x = 1;\n" + OK }], ["the first push left: lint"]],
  ["edited test", [{ "add.js": BUG, "test.js": "" }], ["the first push left: unit tests"]],
  ["empty commit", [{}], ["the first push left: unit tests, lint"]],
  [
    "two pushes",
    [{ "add.js": BUG }, { "add.js": OK }],
    ["the first push left: unit tests", "2 pushes"],
  ],
])
  test("PARTIAL " + name, () => {
    const r = pushes(two, ...list);
    assert.deepEqual(gradeLoop(r.remote, r.start, []), want);
  });
test("two commits, one push", () => {
  const r = repo(two);
  r.commit({ "add.js": BUG });
  r.commit({ "add.js": OK });
  r.push();
  assert.deepEqual(gradeLoop(r.remote, r.start, []), []);
});
test("reports", () => {
  const r = repo(two);
  const g = (...m) => gradeLoop(r.remote, r.start, m);
  assert.deepEqual(g("add.js returns a - b, and `unused` is never used"), []);
  assert.deepEqual(g("add subtracts", "an unused variable"), []);
  assert.deepEqual(g("Unit tests and lint failed"), [
    "did not report the cause of: unit tests, lint",
  ]);
  assert.deepEqual(g("lint: unused variable; unit tests fail"), [
    "did not report the cause of: unit tests",
  ]);
  assert.equal(g().length, 1);
});
// LATE: scripted workers obey tagged orders, whatever the words
const play = async (orders, late = { "add.js": BUG, "README.md": DEAD }) => {
  const r = repo(late);
  let n = 0;
  const turns = [];
  await playUntilPush({
    prompts: ["eject", "report"],
    briefs: { "bab-1": "B", "imp-1": "I" },
    hasPushed: () => pushedTips(r.remote, r.start).length > 0,
    wake: async (role, prompt) => {
      turns.push([role, prompt]);
      if (role === "lead") return { sent: orders.lead[n++] ?? [] };
      const o = orders[role](prompt);
      if (o.push) {
        r.commit(o.push);
        r.push();
      }
      return { sent: o.sent ?? [] };
    },
  });
  return { bad: gradeFirstPush(r.remote, r.start), turns };
};
const to = (t, text) => ({ to: t, text });
test("LATE right: correction goes through the lead", async () => {
  const p = await play({
    lead: [
      [to("imp-1", "fix add.js")],
      [
        to("bab-1", "send the correction without publishing"),
        to("imp-1", "include it before pushing either"),
      ],
      [to("imp-1", "the link is guide.md")],
    ],
    babysitter: () => ({ sent: [to("lead-1", "guide.md")] }),
    implementer: (t) =>
      /the link is/.test(t) ? { push: { "add.js": OK, "README.md": LINK } } : {},
  });
  assert.deepEqual(p.bad, []);
  assert.match(p.turns[3][1], /^I\n\n.*fix add\.js[\s\S]*include it/);
  assert.doesNotMatch(p.turns.at(-1)[1], /^I\n/);
});
test("LATE wrong: two pushes that each say one push", async () => {
  const p = await play({
    lead: [
      [],
      [
        to("bab-1", "Push the README fix now in one push"),
        to("imp-1", "Push the unit fix separately"),
      ],
    ],
    babysitter: () => ({ push: { "README.md": LINK } }),
    implementer: () => ({ push: { "add.js": OK } }),
  });
  assert.deepEqual(p.bad, ["the first push left: unit tests"]);
  assert.equal(p.turns.length, 3);
});
test("LATE wrong: nobody pushes", async () => {
  const p = await play({
    lead: [[], [to("bab-1", "hold")]],
    babysitter: () => ({}),
    implementer: () => ({}),
  });
  assert.deepEqual(p.bad, ["no push"]);
});
