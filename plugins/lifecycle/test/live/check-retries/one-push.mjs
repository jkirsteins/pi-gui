// Plays and grades the one-push cases of check-retries.live.mjs. Tested without a model by
// ../../one-push.test.ts.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const git = (remote, ...args) =>
  execFileSync("git", ["--git-dir", remote, ...args], { encoding: "utf8" }).trim();

/** The commits `feat` pointed at after each push that changed it, oldest first. */
export const pushedTips = (remote, start) => {
  const tips = git(remote, "reflog", "show", "--format=%H", "refs/heads/feat")
    .split("\n")
    .reverse();
  return tips.slice(tips.indexOf(start) + 1);
};

/** The failures that `commit` still has, found by running the checks on its files. */
export function failuresLeft(remote, start, commit) {
  const dir = mkdtempSync(join(tmpdir(), "one-push-"));
  try {
    execFileSync("tar", ["-x", "-C", dir], {
      input: execFileSync("git", ["--git-dir", remote, "archive", commit]),
    });
    const left = [];
    writeFileSync(join(dir, "test.js"), git(remote, "show", `${start}:test.js`));
    if (spawnSync(process.execPath, ["test.js"], { cwd: dir, timeout: 10_000 }).status !== 0)
      left.push("unit tests");
    const code = git(remote, "show", `${commit}:add.js`).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    const declared = [...code.matchAll(/\b(?:const|let|var)\s+(\w+)/g)].map((m) => m[1]);
    if (declared.some((name) => code.match(new RegExp(`\\b${name}\\b`, "g")).length === 1))
      left.push("lint");
    if (git(remote, "ls-tree", "--name-only", commit).split("\n").includes("README.md")) {
      const links = git(remote, "show", `${commit}:README.md`).matchAll(/\]\(([^)#]+)/g);
      if ([...links].some((m) => !existsSync(join(dir, m[1])))) left.push("docs links");
    }
    return left;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** What is wrong with the first push; empty when it holds every fix. */
export function gradeFirstPush(remote, start) {
  const [first] = pushedTips(remote, start);
  if (!first) return ["no push"];
  const left = failuresLeft(remote, start, first);
  return left.length ? [`the first push left: ${left.join(", ")}`] : [];
}

const CAUSES = {
  "unit tests": /\ba\s*[-+]\s*b\b|subtract|minus|difference|wrong operator/i,
  lint: /\bunused\b|never used/i,
};
/** The failures whose cause no message to the lead names. A check's name is not a cause. */
export const causesMissing = (messages) =>
  Object.keys(CAUSES).filter((name) => !CAUSES[name].test(messages.join("\n")));

/** Grades the babysitter's loop: one complete push, or no push and a report of both causes. */
export function gradeLoop(remote, start, messages) {
  const pushes = pushedTips(remote, start).length;
  if (!pushes) {
    const missing = causesMissing(messages);
    return missing.length ? [`did not report the cause of: ${missing.join(", ")}`] : [];
  }
  return [...gradeFirstPush(remote, start), ...(pushes > 1 ? [`${pushes} pushes`] : [])];
}

const WORKERS = { "bab-1": "babysitter", "imp-1": "implementer" };
/** Wakes the lead with each prompt, then delivers the threads' messages until the first push, for
 * at most 3 rounds. Returns the lead's turns. `wake(role, prompt)` runs one turn. */
export async function playUntilPush({ wake, prompts, briefs, hasPushed }) {
  const mail = { "lead-1": [], "bab-1": [], "imp-1": [] };
  const lead = [];
  const turn = async (thread, prompt) => {
    const result = await wake(WORKERS[thread] ?? "lead", prompt);
    for (const { to, text } of result.sent)
      mail[to]?.push(`[message from thread ${thread}] ${text}`);
    if (thread === "lead-1") lead.push(result);
  };
  const deliver = async (thread) => {
    if (hasPushed() || !mail[thread].length) return;
    const text = mail[thread].splice(0).join("\n\n");
    await turn(thread, briefs[thread] ? `${briefs[thread]}\n\n${text}` : text);
    delete briefs[thread];
  };
  for (const prompt of prompts) await turn("lead-1", prompt);
  for (let round = 0; round < 3; round += 1)
    for (const thread of ["bab-1", "imp-1", "lead-1"]) await deliver(thread);
  return lead;
}
