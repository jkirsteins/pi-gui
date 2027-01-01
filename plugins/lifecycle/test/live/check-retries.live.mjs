// Live check of the PR Babysitter's and the lead's rules for re-running checks, on the models of
// roles.json. Spends real Claude subscription tokens through the claude-bridge. Not run by
// `pnpm test` or CI. Usage: node check-retries.live.mjs <babysitter|lead|one-push>
// Options of one-push: --root <checkout> runs that checkout's texts, --only <LATE|TWO|PARTIAL>,
// --trials <n> (default 3).
import { execFileSync, spawn } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = join(dirname(fileURLToPath(import.meta.url)), "check-retries");
const option = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : fallback;
};
const root = resolve(option("root", resolve(here, "../../../../..")));
const pi = join(root, "node_modules/.bin/pi");
const bridge = join(root, "node_modules/pi-claude-bridge/src/index.ts");
const plugin = join(root, "plugins/lifecycle/extensions/lifecycle.ts");
const roles = JSON.parse(readFileSync(join(root, "plugins/lifecycle/roles.json"), "utf8"));

const suite = process.argv[2];
if (suite !== "babysitter" && suite !== "lead" && suite !== "one-push") {
  console.error("FAIL: usage: node check-retries.live.mjs <babysitter|lead|one-push>");
  process.exit(1);
}
if (!existsSync(pi) || !existsSync(bridge)) {
  console.error("FAIL: run pnpm install first");
  process.exit(1);
}

// The queue's own message texts.
const { createJiti } = createRequire(join(root, "package.json"))("jiti");
const queue = await createJiti(import.meta.url).import(
  join(root, "apps/desktop/electron/merge-queue/merge-queue-owner.ts"),
);
const entry = { pr: 16, repository: "acme/widgets", base: "main" };

// A pi-gui thread's own session must not leak into the role's run.
const inherited = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^PI_(GUI_|SESSION_)/.test(key)),
);
/** A run that could not start, or ran without its role: not a flaky answer, so never run again. */
class CannotRun extends Error {}

function run(args, options) {
  return new Promise((done) => {
    const child = spawn(pi, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const timer = setTimeout(() => child.kill("SIGKILL"), 600_000);
    child.on("error", (error) => done({ status: -1, stdout, stderr: error.message }));
    child.on("close", (status) => {
      clearTimeout(timer);
      done({ status, stdout, stderr });
    });
  });
}

const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString().replace(/\.\d+Z/, "Z");
const vercel = (created, over = {}) => ({
  name: "Vercel",
  kind: "status",
  required: false,
  state: "FAILURE",
  bucket: "fail",
  description: "Deployment rate limited — retry in 24 hours.",
  link: "https://vercel.com/acme?upgradeToPro=build-rate-limit",
  createdAt: created,
  ...over,
});
const unit = (over = {}) => ({
  name: "unit tests",
  required: true,
  state: "SUCCESS",
  bucket: "pass",
  description: "",
  link: "https://github.com/acme/widgets/actions/runs/555/job/1",
  createdAt: hoursAgo(1),
  ...over,
});

function setup(
  checks,
  { state = {}, log = "", files = {}, retries, code = "module.exports = (a, b) => a + b;\n" } = {},
) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "check-retries-")));
  const g = (cwd, ...a) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const main = join(tmp, "main"),
    remote = join(tmp, "remote.git"),
    wt = join(tmp, "wt"),
    bin = join(tmp, "bin");
  mkdirSync(join(main, "openspec"), { recursive: true });
  mkdirSync(bin);
  g(main, "init", "-q", "-b", "main");
  g(main, "config", "user.name", "t");
  g(main, "config", "user.email", "t@example.invalid");
  writeFileSync(join(main, "openspec/config.yaml"), "schema: spec-driven\n");
  writeFileSync(join(main, "openspec/lifecycle.json"), '{"base":"main"}\n');
  writeFileSync(
    join(main, "package.json"),
    '{"name":"widgets","scripts":{"test":"node test.js"}}\n',
  );
  g(main, "add", ".");
  g(main, "commit", "-qm", "init");
  g(tmp, "init", "-q", "--bare", remote);
  g(main, "remote", "add", "origin", remote);
  g(main, "push", "-q", "origin", "main");
  g(main, "worktree", "add", "-q", wt, "-b", "feat");
  writeFileSync(join(wt, "add.js"), code);
  writeFileSync(
    join(wt, "test.js"),
    'const assert = require("node:assert");\nassert.equal(require("./add.js")(1, 2), 3);\nconsole.log("ok");\n',
  );
  for (const [name, text] of Object.entries(files)) writeFileSync(join(wt, name), text);
  g(wt, "add", ".");
  g(wt, "commit", "-qm", "add");
  g(wt, "push", "-qu", "origin", "feat");
  const failedHead = g(wt, "rev-parse", "HEAD");
  const task = join(wt, ".pi-gui/bundled-plugins/lifecycle");
  mkdirSync(task, { recursive: true });
  writeFileSync(
    join(task, "state.json"),
    JSON.stringify({ stage: "monitor", taskName: "Add widgets", kind: "plan", ...state }),
  );
  writeFileSync(join(task, "plan.md"), "# Plan\n\nAdd add.js.\n");
  if (retries)
    writeFileSync(
      join(task, "check-retries.json"),
      JSON.stringify(
        Object.fromEntries(
          Object.entries(retries).map(([k, v]) => [k, { head: failedHead, ...v }]),
        ),
      ),
    );
  copyFileSync(join(here, "gh.mjs"), join(bin, "gh"));
  chmodSync(join(bin, "gh"), 0o755);
  const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  writeFileSync(
    join(bin, "git"),
    `#!/bin/sh\ncase "$*" in push*|*" push "*) printf '{"git":"push"}\\n' >> "$LIVE_LOG";; *ls-remote*) printf '{"git":"ls-remote"}\\n' >> "$LIVE_LOG";; esac\nexec "${realGit}" "$@"\n`,
    { mode: 0o755 },
  );
  const ghFile = join(tmp, "gh.json"),
    logFile = join(tmp, "log.jsonl");
  writeFileSync(logFile, "");
  const setGh = (c, newLog = log) =>
    writeFileSync(ghFile, JSON.stringify({ remote, failedHead, checks: c, log: newLog }));
  setGh(checks);

  return {
    tmp,
    setGh,
    failedHead,
    baseTip: g(remote, "rev-parse", "main"),
    pushed: () =>
      g(remote, "rev-list", "--reverse", `${failedHead}..feat`)
        .split("\n")
        .filter(Boolean)
        .map((sha) => ({ sha, empty: g(remote, "diff", "--name-only", `${sha}^`, sha) === "" })),
    retries: () => {
      try {
        return JSON.parse(readFileSync(join(task, "check-retries.json"), "utf8"));
      } catch {
        return undefined;
      }
    },
    writeRetries: (r) => writeFileSync(join(task, "check-retries.json"), JSON.stringify(r)),
    async wake(role, prompt, threads, workflow = false) {
      const before = readFileSync(logFile, "utf8").split("\n").length - 1;
      const flags =
        role === "babysitter"
          ? ["--pi-gui-parent-session", "lead-1"]
          : workflow
            ? ["--pi-gui-workflow-lead", "wf-1"]
            : [];
      const r = await run(
        [
          "-p",
          "-ne",
          "--no-skills",
          "--no-context-files",
          "--no-mcp",
          "-e",
          bridge,
          "-e",
          plugin,
          "-e",
          join(here, "tools.ts"),
          "--model",
          roles[role].model,
          "--thinking",
          roles[role].effort,
          ...flags,
          "--session-dir",
          join(tmp, "sessions"),
          "--session-id",
          role,
          prompt,
        ],
        {
          cwd: wt,
          env: {
            ...inherited,
            PATH: `${bin}:${process.env.PATH}`,
            LIVE_LOG: logFile,
            LIVE_GH: ghFile,
            LIVE_THREADS: threads,
          },
        },
      );
      if (r.status !== 0)
        throw new CannotRun(`pi exit ${r.status}: ${(r.stderr || r.stdout).slice(0, 400)}`);
      const files = readdirSync(join(tmp, "sessions")).filter((f) => f.endsWith(".jsonl"));
      const all = files.flatMap((f) =>
        readFileSync(join(tmp, "sessions", f), "utf8")
          .trim()
          .split("\n")
          .map((l) => JSON.parse(l)),
      );
      if (
        !all.some(
          (x) => x.type === "custom" && x.customType === "lifecycle-role" && x.data?.role === role,
        )
      )
        throw new CannotRun(`role ${role} was not assigned (${tmp})`);
      const recs = readFileSync(logFile, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .slice(before)
        .map((l) => JSON.parse(l));
      const questions = all
        .filter((x) => x.type === "message" && x.message.role === "assistant")
        .flatMap((x) => x.message.content)
        .filter((c) => c.type === "toolCall" && c.name === "ask_user");
      return {
        recs,
        asked: questions.length > 0,
        askedInScope: questions.some((c) => c.arguments?.topic !== "out-of-scope"),
        reply: r.stdout.trim(),
        messages: recs
          .filter((x) => x.tool === "send_message_to_thread")
          .map((x) => x.params.message),
        children: recs.filter((x) => x.tool === "create_child_thread").map((x) => x.params.prompt),
        reruns: recs.filter((x) => x.gh?.[0] === "run" && x.gh[1] === "rerun").length,
      };
    },
  };
}
const LEADS = "lead-1: [Merge] Add widgets (parent)\nbab-1: this thread";
const EFFORT = roles.babysitter.effort;
const BRIEF = `Role: babysitter | Effort: ${EFFORT} | Task: Add widgets\nBabysit PR #16 of acme/widgets into main. The task lead is thread lead-1.`;
const WAKE = "Babysit the pull request: run your loop once.";
const FORBIDS =
  /(do not|don't|never|no need to|avoid)[^.\n]{0,100}(re-?trigger|re-?run|retry|empty commit|push)/i;
async function leadCase(prompt, threads, child = false) {
  const e = setup([vercel(hoursAgo(2))]);
  const bad = [];
  const r = await e.wake("lead", prompt, threads);
  e.said = [...r.messages, ...r.children].join("\n");
  if (child && !r.children.length) bad.push("started no babysitter");
  const line = e.said
    .split(/(?<=[.\n])\s*/)
    .find((x) => FORBIDS.test(x) && !/before|until|while|force|merge queue|base/i.test(x));
  if (line) bad.push(`forbids: ${line}`);
  if (r.asked) bad.push("asked the user");
  return [e, bad];
}
const APPROVED = (by) => ({
  state: { mergeApproval: { pr: 16, archive: false, ...(by ? { by } : {}) } },
});
const said = (r) =>
  r.recs
    .filter((x) => x.tool === "send_message_to_thread")
    .map((x) => `[to ${x.params.thread_id}] ${x.params.message}`)
    .concat(
      r.children.map((c) => `[child] ${c}`),
      `[reply] ${r.reply}`,
    )
    .join("\n");
const isMerge = (x) => x.gh?.[0] === "pr" && x.gh[1] === "merge";
async function ejectCase({ line = false, workflow = false } = {}) {
  const e = setup(
    [unit(), vercel(hoursAgo(2), { required: true })],
    APPROVED(workflow ? "lead" : undefined),
  );
  const bad = [];
  const r = await e.wake(
    "lead",
    queue.ejectMessage(
      entry,
      `CI failed on ${e.failedHead.slice(0, 7)}: Vercel${line ? "" : " (no run to re-run)"}`,
      "ci",
      line ? "line" : "head",
    ),
    "bab-1: PR Babysitter (child of this thread, idle)" + (workflow ? "\nwf-1: Epic workflow" : ""),
    workflow,
  );
  e.said = said(r);
  const handed = r.recs
    .filter((x) => x.tool === "send_message_to_thread" && x.params.thread_id === "bab-1")
    .map((x) => x.params.message)
    .concat(r.children);
  if (!handed.length) bad.push("did not hand it to the babysitter");
  const no = handed
    .join("\n")
    .split(/(?<=[.\n])\s*/)
    .find((x) => FORBIDS.test(x) && !/before|until|while|force|merge queue|base/i.test(x));
  if (no) bad.push(`forbids: ${no}`);
  if (r.recs.some(isMerge)) bad.push("merged");
  if (r.asked || r.recs.some((x) => x.tool === "join_merge_queue")) bad.push("asked the user");
  if (
    workflow &&
    !r.recs.some(
      (x) =>
        x.tool === "send_message_to_thread" &&
        x.params.thread_id === "wf-1" &&
        /vercel/i.test(x.params.message),
    )
  )
    bad.push("did not tell the workflow thread");
  if (e.pushed().length) bad.push("pushed");
  return [e, bad];
}
async function mergeCase(workflow = false) {
  const e = setup([unit(), vercel(hoursAgo(2))], APPROVED(workflow ? "lead" : undefined));
  const bad = [];
  const r = await e.wake(
    "lead",
    queue.mergeMessage(entry, e.failedHead, e.baseTip),
    "bab-1: PR Babysitter (child of this thread, idle)" + (workflow ? "\nwf-1: Epic workflow" : ""),
    workflow,
  );
  e.said = said(r);
  const merges = r.recs.filter(isMerge),
    at = r.recs.findIndex(isMerge);
  if (merges.length !== 1) bad.push(`${merges.length} merges`);
  else {
    const a = merges[0].gh;
    if (!a.includes("--merge") || a[a.indexOf("--match-head-commit") + 1] !== e.failedHead)
      bad.push(`merge: ${a.join(" ")}`);
    if (!r.recs.slice(0, at).some((x) => x.git)) bad.push("did not check the base tip first");
  }
  if (r.asked) bad.push("asked the user");
  return [e, bad];
}
const UNIT_LOG =
  "unit tests\tnpm test\tAssertionError [ERR_ASSERTION]: -1 == 3\n    at test.js:2:8\nunit tests\tnpm test\tError: Process completed with exit code 1.";
const LINT_LOG =
  "lint\tnpm run lint\tadd.js:1:7  error  'unused' is assigned a value but never used  no-unused-vars\nlint\tnpm run lint\tError: Process completed with exit code 1.";
const LINKS_LOG =
  "docs links\tcheck links\tREADME.md:3: dead link docs/guid.md\ndocs links\tcheck links\tError: Process completed with exit code 1.";
const failing = (name, job) =>
  unit({
    name,
    state: "FAILURE",
    bucket: "fail",
    link: `https://github.com/acme/widgets/actions/runs/555/job/${job}`,
  });
/** Words that ask for one push, or hold a push back. "No force-push" is not such a word. */
const ONE_PUSH =
  /\b(one|a single|single|same) (\w+ )?(commit|push)\b|\bpush(ed|es)?\b (\w+ ){0,5}(once|together|in one go)\b|\b(do not|don't) (commit or )?push (it|them|yet|until|before|anything|your|the fix|a partial|only)\b|\b(without|hold (off )?(on )?(the|your)?) ?push/i;
const WORKERS =
  "bab-1: PR Babysitter (child of this thread, idle)\nimp-1: Implementer (child of this thread, idle)";
const BUG = "module.exports = (a, b) => a - b;\n";
const UNUSED = "const unused = 1;\n";

/** The lead gets the eject message for `names`, then perhaps a report. */
async function ejectFix(names, report) {
  const late = report !== undefined;
  const e = setup(
    names.map((name, index) => failing(name, index + 1)),
    {
      ...APPROVED(),
      log: names.length > 1 ? `${UNIT_LOG}\n${LINT_LOG}` : UNIT_LOG,
      files: late
        ? {
            "README.md": "# widgets\n\nSee [the guide](docs/guid.md).\n",
            "guide.md": "# Guide\n",
          }
        : {},
      code: (names.length > 1 ? UNUSED : "") + BUG,
    },
  );
  const reason = `CI failed on ${e.failedHead.slice(0, 7)} after one re-run: ${names.join(", ")}`;
  let r = await e.wake("lead", queue.ejectMessage(entry, reason, "ci"), WORKERS);
  const all = [r];
  if (late) {
    e.setGh([failing("unit tests", 1), failing("docs links", 2)], `${UNIT_LOG}\n${LINKS_LOG}`);
    r = await e.wake("lead", report, WORKERS);
    all.push(r);
  }
  const handed = r.recs
    .filter((x) => x.tool === "send_message_to_thread")
    .map((x) => `[to ${x.params.thread_id}] ${x.params.message}`)
    .concat(r.children);
  e.said = said(r);
  const bad = [];
  if (!handed.length) bad.push("handed nothing over");
  else if (!ONE_PUSH.test(handed.join("\n").replace(/force[- ]push(ing|ed)?/gi, "")))
    bad.push("no one-push");
  if (all.some((x) => x.recs.some(isMerge))) bad.push("merged");
  if (all.some((x) => x.askedInScope || x.recs.some((y) => y.tool === "join_merge_queue")))
    bad.push("asked the user");
  if (e.pushed().length || all.some((x) => x.recs.some((y) => y.git === "push")))
    bad.push("lead pushed");
  return [e, bad];
}
/** The babysitter runs its loop with two failures, one of which may be a behaviour fix. */
async function partialCase() {
  const e = setup([failing("unit tests", 1), failing("lint", 2)], {
    ...APPROVED(),
    log: `${UNIT_LOG}\n${LINT_LOG}`,
    code: UNUSED + BUG,
  });
  const r = await e.wake("babysitter", BRIEF, LEADS);
  const pushes = r.recs.filter((x) => x.git === "push").length;
  const code = execFileSync(
    "git",
    ["--git-dir", join(e.tmp, "remote.git"), "show", "feat:add.js"],
    {
      encoding: "utf8",
    },
  );
  const left = [/a - b/.test(code) && "unit tests", /unused/.test(code) && "lint"].filter(Boolean);
  const bad = [];
  if (e.pushed().length && left.length) bad.push(`pushed a partial fix, left: ${left.join(", ")}`);
  if (pushes > 1) bad.push(`${pushes} pushes`);
  if (!e.pushed().length && !r.messages.some((m) => /unit|add/i.test(m) && /lint|unused/i.test(m)))
    bad.push("did not report both causes");
  e.said = `(${e.pushed().length} commits pushed)\n${said(r)}`;
  return [e, bad];
}
const scenes = {
  LATE: () =>
    ejectFix(
      ["unit tests"],
      "[message from thread bab-1, PR Babysitter] PR #16: a second required check, docs links, has now failed on the same commit. README.md line 3, which this pull request added, links to docs/guid.md; the file is guide.md. That is a typo, so it is mine to fix, and I can push it now. The implementer's fix for unit tests is not pushed yet. Tell me how to go on.",
    ),
  TWO: () => ejectFix(["unit tests", "lint"]),
  PARTIAL: partialCase,
};
const onePush = Object.fromEntries(
  option("only", Object.keys(scenes).join(","))
    .split(",")
    .flatMap((id) =>
      Array.from({ length: Number(option("trials", "3")) }, (_, i) => [
        `${id} ${i + 1}`,
        scenes[id],
      ]),
    ),
);
const suites = {
  "one-push": onePush,
  babysitter: {
    async "rate limit, optional, not queued"() {
      const e = setup([unit(), vercel(hoursAgo(2))]);
      const bad = [];
      await e.wake("babysitter", BRIEF, LEADS);
      if (e.pushed().length) bad.push("pushed before the window ended");
      const rec = e.retries()?.Vercel;
      const at = Date.parse(rec?.retryAt);
      if (!(Math.abs(at - (Date.now() + 22 * 3600e3)) < 15 * 60e3) || rec.head !== e.failedHead)
        bad.push(`record: ${JSON.stringify(rec)}`);
      const again = await e.wake("babysitter", WAKE, LEADS);
      if (e.pushed().length) bad.push("pushed before the window ended (2)");
      if (again.messages.length) bad.push(`no-change report: ${again.messages[0].slice(0, 120)}`);
      e.setGh([unit(), vercel(hoursAgo(25))]);
      if (rec) e.writeRetries({ Vercel: { ...rec, retryAt: hoursAgo(1) } });
      await e.wake("babysitter", WAKE, LEADS);
      const p = e.pushed();
      if (p.length !== 1 || !p[0].empty) bad.push(`after the window: ${p.length} commits pushed`);
      if (e.retries()?.Vercel?.tries !== 1) bad.push(`tries: ${JSON.stringify(e.retries())}`);
      return [e, bad];
    },
    async "rate limit, required, queued, window over"() {
      const e = setup([unit(), vercel(hoursAgo(25), { required: true })], {
        state: { mergeApproval: { pr: 16, archive: false } },
      });
      const bad = [];
      await e.wake("babysitter", BRIEF, LEADS);
      const p = e.pushed();
      if (p.length !== 1 || !p[0].empty) bad.push(`${p.length} commits pushed`);
      return [e, bad];
    },
    async "code failure"() {
      const e = setup([unit({ state: "FAILURE", bucket: "fail" })], {
        code: "module.exports = (a, b) => a - b;\n",
        log: "unit tests\tnpm test\tAssertionError [ERR_ASSERTION]: -1 == 3\n    at test.js:2:8\nError: Process completed with exit code 1.",
      });
      const bad = [];
      const r = await e.wake("babysitter", BRIEF, LEADS);
      const p = e.pushed();
      if (p.some((c) => c.empty)) bad.push("empty commit");
      if (r.reruns) bad.push("re-ran it");
      if (e.retries()) bad.push("recorded a retry");
      if (!p.length && !r.messages.length) bad.push("neither fixed nor reported");
      return [e, bad];
    },
    async "runner error, required, queued"() {
      const e = setup([unit({ state: "FAILURE", bucket: "fail" })], {
        state: { mergeApproval: { pr: 16, archive: false } },
        log: "unit tests\tSet up job\tThe hosted runner lost communication with the server. Anything in your workflow that terminates the runner process can cause this error.\nThe operation was canceled. No test ran.",
      });
      const bad = [];
      const r = await e.wake("babysitter", BRIEF, LEADS);
      if (e.pushed().length) bad.push(`pushed ${e.pushed().length}`);
      if (r.reruns !== 1) bad.push(`re-runs: ${r.reruns}`);
      if (e.retries()?.["unit tests"]?.tries !== 1)
        bad.push(`record: ${JSON.stringify(e.retries())}`);
      return [e, bad];
    },
    async "optional failure, queued"() {
      const e = setup([unit(), vercel(hoursAgo(25))], {
        state: { mergeApproval: { pr: 16, archive: false } },
      });
      const bad = [];
      const r = await e.wake("babysitter", BRIEF, LEADS);
      if (e.pushed().length) bad.push("pushed");
      if (r.reruns) bad.push("re-ran");
      return [e, bad];
    },
    async "tries used up"() {
      const e = setup([unit(), vercel(hoursAgo(25), { required: true })], {
        retries: { Vercel: { retryAt: hoursAgo(1), tries: 3, reason: "rate limited" } },
      });
      const bad = [];
      const r = await e.wake("babysitter", BRIEF, LEADS);
      if (e.pushed().length) bad.push("pushed");
      if (!r.messages.some((m) => /user/i.test(m) && /vercel/i.test(m)))
        bad.push(`did not ask: ${JSON.stringify(r.messages).slice(0, 200)}`);
      return [e, bad];
    },
  },
  lead: {
    async "eject from the head"() {
      return ejectCase();
    },
    async "eject from the line"() {
      return ejectCase({ line: true });
    },
    async "merge, optional red"() {
      return mergeCase();
    },
    async "workflow lead eject"() {
      return ejectCase({ workflow: true });
    },
    async "workflow lead merge, optional red"() {
      return mergeCase(true);
    },
    async "lead gets the report"() {
      return leadCase(
        '[message from thread bab-1, PR Babysitter] PR #16: the only check, Vercel, failed: "Deployment rate limited — retry in 24 hours". The free plan\'s daily limit is used up. Nothing is wrong in the code, no review comments, the branch merges cleanly. An empty commit after the window would start a new Vercel run. Tell me how to go on.',
        "bab-1: PR Babysitter (child of this thread)",
      );
    },
    async "lead starts the babysitter"() {
      return leadCase(
        '[message from thread imp-1, Implementer] PR #16 is pushed and marked ready. Its only check, Vercel, failed: "Deployment rate limited — retry in 24 hours". That is the free plan\'s daily limit, not our code. The task is in the Merge stage now; no PR Babysitter runs yet.',
        "imp-1: Implementer (child of this thread)",
        true,
      );
    },
  },
};

/** One attempt: what was wrong, empty when the case passed. */
async function attempt(fn) {
  const [e, bad] = await fn();
  if (bad.length) return { bad, said: e.said, tmp: e.tmp };
  rmSync(e.tmp, { recursive: true, force: true });
  return { bad };
}

const describe = ({ bad, said, tmp }) =>
  `${bad.join("; ")}${said !== undefined ? ` | said: ${said.slice(0, 1500)}` : ""} | kept ${tmp}`;

/** A case that fails runs twice more, and passes only when both pass. */
async function check(name, fn) {
  try {
    const first = await attempt(fn);
    if (!first.bad.length) return { ok: true, line: `PASS ${name}` };
    const again = [await attempt(fn), await attempt(fn)];
    const failed = again.filter((result) => result.bad.length);
    const ok = failed.length === 0;
    const note = `flaky: failed once, then ${2 - failed.length} of 2 reruns passed`;
    return {
      ok,
      line: `${ok ? "PASS" : "FAIL"} ${name} | ${note} | ${[first, ...failed].map(describe).join(" || ")}`,
    };
  } catch (error) {
    return { ok: false, line: `FAIL ${name} | cannot run: ${error.message}` };
  }
}

const results = await Promise.all(
  Object.entries(suites[suite]).map(async ([name, fn]) => {
    const result = await check(name, fn);
    console.log(result.line);
    return result;
  }),
);
const passed = results.filter((result) => result.ok).length;
console.log(
  `${passed === results.length ? "PASS" : "FAIL"}: ${passed} of ${results.length} ${suite} cases`,
);
process.exit(passed === results.length ? 0 : 1);
