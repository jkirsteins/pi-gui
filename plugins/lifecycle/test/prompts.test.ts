import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { marked } from "marked";
import { buildGatePrompt } from "../src/gate-agent.ts";
import { SIZE_NOTE_THRESHOLD } from "../src/gates.ts";
import { readCheckRetries } from "../src/check-retries.ts";
import { taskDir } from "../src/state.ts";

const dir = new URL("../prompts/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), "utf8");

function headings(text: string): { depth: number; text: string }[] {
  const found: { depth: number; text: string }[] = [];
  marked.walkTokens(marked.lexer(text), (token) => {
    if (token.type === "heading") found.push({ depth: token.depth, text: token.text.trim() });
  });
  return found;
}

const BLOCKING_RULES = [
  "- A finding is BLOCKING only if it is on lines this pull request changed and it meets one of these rules:",
  "  1. A demonstrated defect: a failing test, or a run that reproduces it.",
  "  2. A precise code argument that names a reachable trigger, the invariant it breaks and the material consequence. This covers defects such as races and data loss that a run cannot show.",
  "  3. A check that misses a failure the review bar covers, shown by running the check against that failure.",
  "  4. A security problem.",
  "  5. A rule from the repository's instructions that the change breaks. Name the rule.",
  "- Everything else is a NOTE, including a mutation outside the review bar.",
].join("\n");

function hasLines(text: string, lines: string[]) {
  const all = text.split("\n");
  for (const l of lines) assert.ok(all.includes(l), `missing line: ${l.slice(0, 80)}`);
}

const DESIGNER_MAPPING =
  "- Map every scenario to its check in the `## Scenario checks` section of the change's `tasks.md`, as rule 2 shows. Put no check commands in the specs. The command needs no human and exits non-zero when the behaviour is wrong. Prefer a named test. Name the test file even though it does not exist yet; the implementer writes it first.";

function section(text: string, heading: string): string {
  const start = text.indexOf(`## ${heading}\n`);
  assert.notEqual(start, -1, `missing section ${heading}`);
  const next = text.indexOf("\n## ", start + 1);
  return text.slice(start, next === -1 ? undefined : next);
}

test("the lead goes from the implementer's report straight to set_stage pr", () => {
  const build = section(read("lead.md"), "Build");
  assert.match(
    build,
    /^- When the implementer reports that its scenarios pass, the next step is `set_stage` with `stage: "pr"`, with nothing in between\./m,
  );
  assert.match(
    build,
    /^- If the gate fails, send the gate's full output to the implementer with `send_message_to_thread`\. Do not fix it yourself\./m,
  );
});

test("the lead does not run check_gate for pr or re-run the checks before set_stage pr", () => {
  const lead = read("lead.md");
  assert.match(lead, /do not call `check_gate` (with|for) `stage: "pr"`/i);
  assert.match(lead, /do not re-run the (scenario )?checks/i);
  assert.match(lead, /`set_stage` runs them/);
});

test("no prompt mentions a verifier and there is no verifier prompt", () => {
  assert.equal(existsSync(new URL("verifier.md", dir)), false);
  for (const file of readdirSync(dir)) {
    assert.doesNotMatch(read(file), /verifier/i, file);
  }
});

function firstPass(): string {
  const text = read("reviewer.md");
  const start = text.indexOf("First pass");
  const end = text.indexOf("Second pass");
  assert.ok(start !== -1 && end > start, "missing first pass section");
  return text.slice(start, end);
}

test("the reviewer, the lead and the designer state the same blocking rules", () => {
  assert.ok(firstPass().includes(BLOCKING_RULES));
  assert.ok(section(read("lead.md"), "Review").includes(BLOCKING_RULES));
  assert.ok(section(read("designer.md"), "Review findings").includes(BLOCKING_RULES));
  assert.ok(!read("reviewer.md").includes("tests something weaker than the scenario"));
  assert.ok(!read("lead.md").includes("its check does not prove it"));
});

test("the reviewer judges each check against the review bar", () => {
  hasLines(firstPass(), [
    "- Judge each scenario's check, mapped in the `## Scenario checks` section of the change's `tasks.md`, against the review bar in the change's `design.md`. The bar says what the checks prove and what they leave out. What they leave out is an accepted risk. A check gap is BLOCKING only under rule 3: you ran the check against a failure the bar covers, and it still passed.",
  ]);
});

test("the designer names the blocking rule of each accepted finding and refutes the rest", () => {
  hasLines(section(read("designer.md"), "Review findings"), [
    "- Accept a finding only when it meets one of the blocking rules. Name the rule in the finding's task in the fix plan and in your report. Refute a finding that meets no rule, such as a mutation outside the review bar. Give as the reason the rule it comes closest to and what it lacks.",
  ]);
});

test("the reviewer does not re-run the change's checks except to reproduce a finding", () => {
  const text = read("reviewer.md");
  assert.match(text, /PR gate already ran the change's checks/i);
  assert.match(text, /do not re-run them/i);
  assert.match(text, /only to reproduce a finding/i);
});

test("the lead's Done step leaves archiving to the app", () => {
  const done = section(read("lead.md"), "Done");
  assert.doesNotMatch(done, /archive_child_threads/);
  assert.doesNotMatch(done, /worker threads/i);
  assert.doesNotMatch(done, /sidebar/i);
  for (const phrase of ["Done card", "merge card", "Done and archive"])
    assert.ok(done.includes(phrase), `Done step lacks ${phrase}`);
  assert.match(done, /the app archives the task when your turn ends/i);
  assert.match(done, /do not ask (the user )?about archiving/i);
});

test("the lead is told that done updates the linked backlog task", () => {
  const done = section(read("lead.md"), "Done");
  assert.match(done, /set_stage/);
  assert.match(done, /backlog task/i);
  assert.match(done, /by hand/);
});

test("the lead is told to record the backlog task id with set_stage", () => {
  const discuss = section(read("lead.md"), "Discuss");
  assert.match(discuss, /`backlog_task`/);
  assert.match(discuss, /`set_stage`/);
  assert.match(read("lead-backlog.md"), /`backlog_task`/);
  assert.match(read("lead-backlog.md"), /`set_stage`/);
  assert.doesNotMatch(read("backlog.md"), /`backlog_task`|`set_stage`/);
});

test("the lead is told how to answer the backlog task offer", () => {
  const discuss = section(read("lead.md"), "Discuss");
  for (const text of [discuss, read("lead-backlog.md")]) {
    for (const word of ["File a backlog task", "task_create", "dependencies", "Related tasks:"])
      assert.ok(text.includes(word), word);
  }
});

test("the lead starts a designer and never edits files itself", () => {
  const lead = read("lead.md");
  assert.match(lead, /never change files, not with the edit tools, and not through bash/i);
  const design = section(lead, "Design");
  assert.match(design, /Role: designer \| Effort:/);
  assert.match(design, /every decision from discuss/i);
  assert.match(design, /back to the same designer thread/i);
  assert.doesNotMatch(design, /then write `proposal\.md`/i);
  assert.doesNotMatch(design, /openspec new change/);
});

test("the lead has the implementer write the PR description and archive the change", () => {
  const lead = read("lead.md");
  const pr = section(lead, "PR");
  assert.match(pr, /implementer[^\n]*writes the pull request description/i);
  const review = section(lead, "Review");
  assert.match(
    review,
    /implementer to archive the change[^\n]*`openspec archive <name> -y`[^\n]*push[^\n]*`gh pr ready`/i,
  );
});

test("scratch files go in the task's scratch folder, never under /tmp", () => {
  const text = read("always.md");
  const rule = text.split("\n").find((line) => line.startsWith("12. ")) ?? "";
  assert.match(rule, /go in the scratch folder named under Task state/);
  assert.match(rule, /pi-gui deletes it when the task's worktree is removed/);
  assert.match(rule, /Never put them under `\/tmp` or `\/private\/tmp`/);
  assert.match(rule, /When Task state names no scratch folder/);
  assert.match(rule, /delete it when you are done/);
});

test("the designer instructions cover spikes, scenario checks in tasks.md, check_gate build and reporting to the lead", () => {
  const text = read("designer.md");
  assert.match(text, /^# Your role: designer/);
  assert.match(text, /spikes in a throwaway folder outside the worktree/i);
  assert.match(text, /openspec new change/);
  hasLines(text, [DESIGNER_MAPPING]);
  assert.match(text, /Edit only files under `openspec\/`/);
  assert.match(text, /Do not run git commit/);
  assert.match(text, /`check_gate` with `stage: "build"`/);
  assert.match(text, /report the question to the lead/i);
  assert.match(text, /`send_message_to_thread`/);
  hasLines(text, [
    "- `design.md` has a `## Review bar` section. It says what the scenario checks prove and what they leave out, for example: logic and state only, rendering and animation not verified. What they leave out is an accepted risk. The user approves the bar with the design, and review blocks on a check gap only inside the bar.",
  ]);
});

test("the shared rules say the lead edits no files and the designer edits only the spec", () => {
  const rule = read("always.md")
    .split("\n")
    .find((l) => l.startsWith("4. "));
  assert.ok(rule);
  assert.match(rule, /The lead edits no files/);
  assert.match(rule, /The designer edits only files under `openspec\/`/);
});

test("the lead treats the merge card as the go-ahead and does not ask in prose", () => {
  const monitor = section(read("lead.md"), "Merge");
  assert.match(monitor, /merge card/i);
  assert.match(monitor, /A Merge choice on the card puts the task in the merge queue/);
  assert.match(monitor, /types "merge"[^\n]*`join_merge_queue`/);
  assert.match(monitor, /do not ask in prose whether to merge/i);
  assert.match(monitor, /merge only after a pi-gui message says the task is at the head/);
  assert.ok(!monitor.includes("merge-approved"));
});

test("the lead merges only at the head of the merge queue", () => {
  const monitor = section(read("lead.md"), "Merge");
  assert.match(
    monitor,
    /merge only after a pi-gui message says the task is at the head of the merge queue/,
  );
  assert.match(monitor, /never merge on the user's word alone/i);
  assert.match(monitor, /merge `origin\/<base>` into the branch \(never a rebase/);
  assert.match(monitor, /A behaviour fix goes to the implementer/);
  assert.match(monitor, /Tell the user in this thread which conflicts were fixed/);
  const lsRemote = monitor.indexOf("git ls-remote origin refs/heads/");
  const merge = monitor.indexOf("gh pr merge <number> --merge --match-head-commit <sha>");
  assert.notEqual(lsRemote, -1);
  assert.ok(merge > lsRemote, "the base tip is checked before the merge");
  assert.match(monitor, /does not print the base tip the message names, do not merge/);
  assert.match(monitor, /ejects the task from the head[^\n]*stays approved/);
  assert.match(
    monitor,
    /PR Babysitter fix the cause, or re-run the check when its cause is outside the code \(a behaviour fix goes to the implementer\)/,
  );
  assert.match(monitor, /do not ask the user to approve again/);
  assert.match(monitor, /puts the task back at the end of the queue by itself/);
  assert.match(
    monitor,
    /puts the task back at the head as soon as a new commit is pushed\. So have one worker make the complete fix for every failed check and push it in one push\./,
  );
  assert.match(monitor, /After a `merge-queue-left` message, do not merge/);
  assert.match(monitor, /"Leave queue"/);
  const workflow = read("workflow-lead.md");
  assert.match(workflow, /Your merge card is one of these cards/);
  assert.match(
    workflow,
    /Only a Merge option on it approves the merge and puts the task in the merge queue/,
  );
  assert.match(workflow, /are answered in the workflow thread/);
  assert.ok(!workflow.includes("standing approval"));
  assert.match(workflow, /Merge only when the queue says so, with the Merge section's steps/);
  assert.match(workflow, /report it to the workflow thread with `send_message_to_thread`/);
  assert.ok(!workflow.includes("merge-approved"));
});

test("the babysitter recovers from a check that needs only a new run", () => {
  const text = read("babysitter.md");
  const start = text.indexOf("4. CI.");
  const ci = text.slice(start, text.indexOf("5. Review feedback."));
  for (const words of [
    "gh pr checks --required",
    "mergeApproval",
    "treat it as a cause in the code",
    "at most 3 attempts per distinct failure",
    "never push a partial fix",
    "push all the fixes in one push",
    "push nothing and report every cause to the lead",
  ])
    assert.ok(ci.includes(words), words);
  const from = text.indexOf("A check that needs only a new run:");
  assert.notEqual(from, -1);
  const retry = text.slice(from, text.indexOf("\nRules:", from));
  for (const words of [
    "check-retries.json",
    "gh run rerun <run id> --failed",
    "git commit --allow-empty",
    "After 3 tries",
    "Never use it for a failed test, build or lint",
  ])
    assert.ok(retry.includes(words), words);
  assert.ok(text.includes("except the merge queue's update and an empty commit"));
  assert.ok(text.includes("When nothing changed since your last report, send no message"));

  // The record the instructions show is one the merge queue reads.
  const shown = /`(\{"<check name>".*?\}\})`/.exec(retry)?.[1];
  assert.ok(shown, "the record's example");
  const record = shown
    .replace("<check name>", "Vercel")
    .replace("<full sha of the failed commit>", "abc")
    .replace("<ISO time in UTC>", "2026-12-29T15:29:48Z")
    .replace("<new runs you started so far>", "0")
    .replace("<short cause>", "rate limit");
  assert.deepEqual(Object.keys((JSON.parse(record) as { Vercel: object }).Vercel), [
    "head",
    "retryAt",
    "tries",
    "reason",
  ]);
  const root = mkdtempSync(join(tmpdir(), "lifecycle-retries-"));
  mkdirSync(taskDir(root), { recursive: true });
  writeFileSync(join(taskDir(root), "check-retries.json"), record);
  assert.deepEqual([...readCheckRetries(root)], [["Vercel", { head: "abc" }]]);
});

test("the lead leaves re-runs of failed checks to the babysitter", () => {
  assert.ok(
    section(read("lead.md"), "Merge").includes(
      "It re-runs a failed check by its own rules, with an empty commit when that is the only way. Never tell it not to re-run a check or not to push for one, also not when the check is optional or rate limited.",
    ),
  );
});

test("the babysitter merges the base only for the merge queue's update, with no local checks", () => {
  const text = read("babysitter.md");
  const line = (start: string) => text.split("\n").find((entry) => entry.startsWith(start)) ?? "";
  const branch = line("3. Branch.");
  assert.match(branch, /Only when the lead passes on the merge queue's update/);
  assert.match(branch, /merge the base branch into this branch, resolve the conflicts and push/);
  assert.match(branch, /Run no local checks/);
  assert.match(branch, /Never merge the base branch in at any other time, also not for conflicts/);
  assert.match(branch, /Never rebase, never force-push/);
  assert.doesNotMatch(branch, /If there are conflicts, or the lead asks/);
  assert.doesNotMatch(branch, /run the task's checks/);
  assert.match(
    branch,
    /An update the queue asked for is finished also after the task left the head/,
  );
  assert.doesNotMatch(line("6. Ready."), /no conflicts/);
});

test("the lead asks only for the archive and ready when the review is over", () => {
  const text = read("lead.md");
  const review = text.slice(text.indexOf("## Review"), text.indexOf("## Findings in scope"));
  const line = review.split("\n").find((entry) => entry.includes("gh pr ready"))!;
  assert.match(line, /Ask for nothing else in that message\./);
  assert.match(
    line,
    /Do not have the base branch merged in, also when it moved, when the pull request shows a conflict, or when the base was merged in earlier in this task/,
  );
  assert.match(line, /Do not ask for another run of the checks: the `set_stage` call runs them\./);
  const rule = read("always.md")
    .split("\n")
    .find((entry) => entry.startsWith("7. "))!;
  assert.match(
    rule,
    /Once the pull request is open, that happens only when the merge queue asks for it/,
  );
  assert.doesNotMatch(rule, /Bring a branch up to date/);
});

test("the lead has the base merged only on the merge queue's update message, with no local checks", () => {
  const text = read("lead.md");
  const merge = text.slice(text.indexOf("## Merge"));
  assert.match(
    merge,
    /resolve conflicts and push, with no local checks: CI on the pushed commit is the check/,
  );
  assert.match(
    merge,
    /A conflict with the base branch is fixed only on the merge queue's update message/,
  );
  assert.match(
    merge,
    /After an eject for the update with the base, have the PR Babysitter finish that update/,
  );
  const decisions = text.slice(text.indexOf("## Decisions you make"));
  assert.match(
    decisions,
    /as soon as the pull request is open and not a draft and the review log has no open blocking finding, pi-gui puts the task in the merge queue by your decision/,
  );
  assert.doesNotMatch(decisions, /when the pull request is safe/);
});

test("a workflow lead is told that its task joins the merge queue only after a merge option", () => {
  const workflow = read("workflow-lead.md");
  assert.match(
    workflow,
    /Only a Merge option on it approves the merge and puts the task in the merge queue/,
  );
  assert.match(
    workflow,
    /The queue merges it only when every required check passed on a commit that holds the latest base/,
  );
  assert.doesNotMatch(workflow, /As soon as the pull request is open/);
});

test("the implementer keeps working until its scenarios pass and stops early only to report to the lead", () => {
  const text = read("implementer.md");
  assert.match(
    text,
    /^- Keep working until every scenario in your brief passes and is pushed\. Stop early only when you cannot go on without the lead, or before a risky step, and then report to the lead/m,
  );
});

test("the implementer does not stop to confirm a plan or ask what it can answer itself", () => {
  assert.match(
    read("implementer.md"),
    /Do not stop to confirm a plan or to ask a question you can answer yourself/,
  );
});

test("the implementer makes its final pass with check_gate", () => {
  const lines = read("implementer.md").split("\n");
  const at = lines.findIndex((line) => line.startsWith("- After each scenario passes:"));
  assert.notEqual(at, -1);
  assert.equal(
    lines[at + 1],
    '- In the build stage, when every scenario passes and is pushed, make your final pass over the scenario checks with `check_gate` and `stage: "pr"`, not by hand, also when `tasks.md` asks for a final run of every check. The gate into `pr` then skips every check that passed on the same code. If something fails, fix it, commit, push and call `check_gate` again.',
  );
});

test("the lead starts implementers at low and pi-gui raises them after a failed check", () => {
  const build = section(read("lead.md"), "Build");
  assert.doesNotMatch(build, /`medium` by default/);
  assert.match(build, /^\s*- `low` by default\./m);
  hasLines(build, [
    "  - Do not raise it yourself for a failed scenario check. When one fails at the gate into `pr` or `monitor`, pi-gui runs the implementer at `high` from its next run for the rest of the task, unless the user picked its effort.",
  ]);
});

test("the lead raises effort only after a worker skipped work", () => {
  const build = section(read("lead.md"), "Build");
  assert.match(
    build,
    /^\s*- `high` only when an earlier worker on this task failed a gate or stopped early because it skipped work/m,
  );
  assert.match(build, /Not for difficulty or open design up front/);
  assert.match(build, /^\s*- `xhigh` only when a worker at `high` failed the same way/m);
});

test("the lead asks the user instead of raising effort when a worker was wrong despite full context", () => {
  const build = section(read("lead.md"), "Build");
  assert.match(
    build,
    /worker was wrong although it had full context, more effort will not help: ask the user/,
  );
});

test("the lead no longer chooses effort from difficulty alone", () => {
  assert.doesNotMatch(read("lead.md"), /Choose the effort from the difficulty of the work/);
});

test("the lead adds a Reason line when it raises effort", () => {
  const build = section(read("lead.md"), "Build");
  assert.match(build, /above the role's default needs a second line, `Reason: /);
  assert.match(build, /The plugin refuses a brief without it/);
});

test("the ask guidance says what a question's context must explain", () => {
  const text = read("ask.md");
  assert.match(text, /`context` field/);
  assert.match(text, /They have not read your tool calls/);
  assert.match(text, /simplified technical English/);
  assert.match(text, /Say what you found/);
  assert.match(text, /what each option means for the user, what it costs and risks/);
  assert.match(text, /how the options compare, and why you recommend one/);
  assert.match(text, /Explain every task or name you mention that they have not seen/);
});

test("ask guidance tells agents to embed screenshots as local markdown images", () => {
  const tools = new Map<
    string,
    { parameters: { properties: { context: { description: string } } } }
  >();
  const fakePi = {
    on: () => {},
    events: { emit: () => true, on: () => () => {} },
    getSessionName: () => undefined,
    setSessionName: () => {},
    appendEntry: () => {},
    registerTool: (tool: { name: string; parameters: never }) => tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    setModel: async () => true,
    getThinkingLevel: () => "medium",
    setThinkingLevel: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  lifecycle(fakePi as never);
  const toolText = tools.get("ask_user")?.parameters.properties.context.description ?? "";
  assert.notEqual(toolText, "", "the ask_user context description is missing");
  for (const text of [toolText, read("ask.md")]) {
    assert.ok(text.includes("![alt](/absolute/path.png)"), "missing the markdown image example");
    assert.match(text, /embed[^.]*in (this|the) context( itself)?/);
    assert.match(text, /Do not point the user to a folder/);
    assert.match(text, /do not refer to images earlier in the thread/);
    assert.match(text, /[Ww]rap a path that has spaces in angle brackets/);
    assert.ok(
      text.includes("![alt](</path/with space.png>)"),
      "missing the angle-bracketed example with a space",
    );
  }
});

test("the babysitter re-checks the pull request before every push", () => {
  const text = read("babysitter.md");
  assert.match(
    text,
    /^- Immediately before every push, run `gh pr view --json state`\. If it is merged or closed, push nothing, complete your scheduled task, report to the lead and stop\.$/m,
  );
});

test("the babysitter creates its wake-up with session_id current", () => {
  const text = read("babysitter.md");
  const wakeUp = text.split("\n").find((line) => line.includes("create_scheduled_task")) ?? "";
  assert.match(wakeUp, /`session_id: "current"`/);
  assert.doesNotMatch(wakeUp, /this thread as the existing thread/);
});

test("the lead stops the babysitter before merging", () => {
  const monitor = section(read("lead.md"), "Merge");
  const stop = monitor.search(
    /^ {2}\d+\. Stop the PR Babysitter with `stop_child_thread` \(reason: merging\) unless it is idle\./m,
  );
  const merge = monitor.indexOf("gh pr merge");
  assert.notEqual(stop, -1, "missing the step that stops the babysitter");
  assert.ok(merge > stop, "the babysitter must be stopped before gh pr merge");
});

test("the lead proposes how a task ends and the user approves it on the Done card", async () => {
  const lead = read("lead.md");
  assert.match(lead, /outcome: "completed"/);
  assert.match(lead, /outcome: "closed"/);
  assert.match(lead, /gh pr close/);
  assert.match(lead, /without asking/);
  assert.match(lead, /never to get past a failing gate/);
  const ending = section(lead, "Ending without merging");
  for (const phrase of [
    "only a proposal",
    "Done card",
    "merge card",
    "never treat the task as done",
  ])
    assert.ok(ending.includes(phrase), `Ending step lacks ${phrase}`);
  assert.ok(!ending.includes("no card is shown"));
  const tools = new Map<string, { description: string; parameters: any }>();
  const fakePi = new Proxy(
    {
      registerTool: (tool: any) => tools.set(tool.name, tool),
      events: { on: () => () => {}, emit: () => {} },
    },
    { get: (target, key) => (key in target ? (target as any)[key] : () => undefined) },
  );
  const { default: lifecycle } = await import("../extensions/lifecycle.ts");
  lifecycle(fakePi as never);
  const setStage = tools.get("set_stage");
  assert.ok(setStage, "set_stage is registered");
  const props = setStage.parameters.properties;
  assert.deepEqual(props.outcome.enum, ["completed", "closed"]);
  assert.match(setStage.description, /Done card/);
  for (const text of [
    section(lead, "Ending without merging"),
    section(lead, "Done"),
    setStage.description,
    props.outcome.description,
    props.reason.description,
  ])
    assert.doesNotMatch(text, /confirm/i);
});

test("the lead's Done step reports how the task ended", () => {
  const done = section(read("lead.md"), "Done");
  for (const word of ["merged", "found", "dropped", "[Merged]", "[Done]", "[Closed]"])
    assert.ok(done.includes(word), `Done step lacks ${word}`);
});

test("the lead starts each worker role once and sends later work to the same thread", () => {
  const lead = read("lead.md");
  const build = section(lead, "Build");
  assert.match(build, /Start the implementer once/);
  assert.match(
    build,
    /every later piece of work for it[^\n]*same thread with `send_message_to_thread`/i,
  );
  assert.match(build, /listed under Task state/);
  assert.match(build, /second thread for a role is refused/);
  assert.match(build, /`Unknown thread`[^\n]*archived[^\n]*start a new one/);
  assert.doesNotMatch(lead, /one implementer at a time/i);
});

test("the babysitter sends behaviour fixes to the lead and starts no implementer", () => {
  const text = read("babysitter.md");
  assert.match(text, /A fix that changes behaviour goes to the lead with `send_message_to_thread`/);
  assert.doesNotMatch(text, /create_child_thread/);
  assert.doesNotMatch(text, /Role: implementer/);
});

test("the lead marks the pull request ready only after review", () => {
  const lead = read("lead.md");
  const pr = section(lead, "PR");
  assert.ok(!pr.includes("gh pr ready"));
  assert.match(pr, /stays a draft/);
  const review = section(lead, "Review");
  const ready = review.indexOf("gh pr ready");
  assert.ok(ready > review.indexOf("push"), "ready after the push");
  assert.ok(ready < review.indexOf('stage: "monitor"', ready), "ready before monitor");
});

test("the reviewer pins the reviewed commit and edits nothing but the review log", () => {
  const reviewer = read("reviewer.md");
  assert.match(
    reviewer,
    /^- [^\n]*headRefOid[^\n]*write the head commit SHA at the top of `\.pi-gui\/bundled-plugins\/lifecycle\/review-log\.md`[^\n]*review that commit only/m,
  );
  assert.match(
    reviewer,
    /^- Edit no file except `\.pi-gui\/bundled-plugins\/lifecycle\/review-log\.md`\./m,
  );
});

test("the reviewer names the blocking rule and the evidence of each blocking finding", () => {
  const text = read("reviewer.md");
  hasLines(text, [
    "- Each BLOCKING finding names the rule it meets and gives its evidence: for rule 1 or 3, the command you ran and its result; for rule 2, the trigger, the invariant it breaks and the consequence.",
  ]);
  assert.ok(!text.includes("only reasoned from the code"));
});

test("a review on a model other than the reviewer's usual one is reported to the lead and the user", () => {
  assert.match(
    read("reviewer.md"),
    /If your thread says you run on a model other than your usual one[^\n]*fallback[^\n]*switched[^\n]*name the model you ran on in the report/,
  );
  assert.match(
    read("lead.md"),
    /^- If the reviewer's report says it ran on a model other than its usual one, tell the user which model the review ran on/m,
  );
});

test("the lead may switch a worker's model with a reason and names each switch in the merge recap", () => {
  const lead = read("lead.md");
  const start = lead.indexOf("## Worker models");
  assert.ok(start >= 0);
  const rest = lead.slice(start + 3);
  const next = rest.indexOf("\n## ");
  const section = next < 0 ? rest : rest.slice(0, next);
  for (const part of ["switch_worker_model", "reason", "card", "next run"])
    assert.ok(section.includes(part), part);
  assert.match(section, /`summary`[^\n]*merge card/);
  assert.match(
    section,
    /Tell the user in this thread which worker[^\n]*from which model to which and why/,
  );
});

test("the shared rules say a message from another thread is not the user's approval", () => {
  const always = read("always.md");
  const rule = /^\d+\. .*message from another thread.*$/im.exec(always)?.[0] ?? "";
  assert.match(rule, /information/i);
  assert.match(rule, /never the user's approval or decision/i);
  assert.match(rule, /message that task's lead/i);
  assert.doesNotMatch(always, /\u2014/);
});

test("the prompts know one kind of task and no Plan", () => {
  const dir = new URL("../prompts/", import.meta.url);
  const files = readdirSync(dir);
  assert.ok(!files.includes("passive.md"));
  for (const file of files) {
    const text = read(file);
    for (const phrase of [
      "Plan task",
      "Spec task",
      "plan file",
      "plan approval card",
      "Task kind",
      "Kind:",
      "its kind",
      "switch_task_kind",
    ]) {
      assert.ok(!text.includes(phrase), `${file} mentions ${phrase}`);
    }
  }
  const rules = read("always.md")
    .split("\n")
    .filter((l) => /^\d+\. /.test(l));
  for (const word of ["OpenSpec change", "`openspec/changes/<name>/`", "acceptance criteria"]) {
    assert.ok(rules[0]?.includes(word), `rule 1 lacks ${word}`);
  }
  assert.ok(rules[3]?.includes("The designer edits only files under `openspec/`"));
  const line = (file: string, ...phrases: string[]) =>
    read(file)
      .split("\n")
      .some((l) => phrases.every((phrase) => l.includes(phrase)));
  for (const text of ["`set_stage`", "`backlog_task`", "OpenSpec change"])
    assert.ok(!read("backlog.md").includes(text), `backlog.md mentions ${text}`);
  assert.ok(line("lead-backlog.md", "change name"));
});

test("the lead sends blocking findings through the designer and points the implementer at its plan", () => {
  const lead = read("lead.md");
  hasLines(section(lead, "Review"), [
    "- Blocking findings go to the designer first, never straight to the implementer. Send every BLOCKING line word for word, with the fix round number, to the existing designer thread with `send_message_to_thread`. The designer checks each finding and writes a fix plan in a `## Review fix round <N>` section. If the designer was archived, start a new one. Its brief names the change folder, the review log, the BLOCKING lines and the fix round number.",
    "- Send the implementer the findings the designer accepted, and point it at the `Review fix round <N>` section. Add no design choices of your own. If the designer accepted no finding, skip the implementer.",
    "- At most 2 fix rounds, and each round goes through the designer. After that, stop and give the user the remaining list. Never lower the bar to finish.",
  ]);
  assert.ok(!lead.includes("Blocking findings go to the implementer"));
});

test("the lead sends refuted findings to the reviewer and kept ones to the user", () => {
  hasLines(section(read("lead.md"), "Review"), [
    "- Then ask the same reviewer thread for a second pass. It confirms each fixed finding is closed and marks it `[x]`. It may raise new findings only on the lines the fix touched. Give it the designer's reasons for every refuted finding. The reviewer withdraws each refuted finding or keeps it open.",
    "- A finding the reviewer keeps after the designer refuted it goes to the user. Give the user the finding, the designer's reasons and the reviewer's answer. You do not decide it. If the user wants it fixed, it goes to the designer like an accepted finding. If the user closes it, send the user's words to the reviewer, which marks it closed. Never drop a finding silently.",
  ]);
});

test("the designer checks each review finding and writes a decision-complete fix plan", () => {
  hasLines(section(read("designer.md"), "Review findings"), [
    "- Treat each finding as a claim to check, not an order. Read the code it names. Reproduce it when you can, with a failing test, a command, or a spike outside the worktree. Do not agree without checking. Do not dismiss a finding you have not checked.",
    "- Refute a finding only with evidence: the file and line, the command you ran and its result, or the scenario or repository rule that settles it.",
    "- For each finding you accept, first look for a simpler design that removes the problem instead of patching it. Check that a fix is needed at all. Remove code nobody uses instead of hardening it.",
    '- Write a decision-complete fix plan for each accepted finding. Write it for an engineer who has never seen the code. Name the files and functions to change, the approach, the names and signatures, and the test that proves the fix: its file, its name, and why it fails before the fix. Leave no choice open: no "decide whether", no "either ... or", no "if needed".',
    "- Write the plans in a section `## Review fix round <N>` at the end of the change's `tasks.md`. Add one checkbox task per accepted finding, then one line per refuted finding with its reason. Do not change earlier sections.",
    "- Report to the lead with `send_message_to_thread`. Give each finding in one line, accepted or refuted, with the reason. Name the section to point the implementer at, and any scenario that must change. Then stop.",
  ]);
});

test("review fixes are amended in review and re-checked at monitor", () => {
  const lead = read("lead.md");
  const designer = read("designer.md");
  hasLines(section(designer, "Review findings"), [
    "- Fixing a test, adding a regression test, or changing code so a check passes is not a contract change, as long as every scenario's text and the check command `tasks.md` maps to it stay the same. Such fixes go only into the fix plan.",
    "- If a fix changes what a scenario says, change the contract yourself in the review stage: edit the change's delta specs. Map every new or changed scenario to its check in the `## Scenario checks` section of `tasks.md`, and put its test in the fix plan, with a task to commit your spec edits with the fix. Report each added, removed or reworded scenario to the lead. The task does not go back to design: the lead records the change with `amend_contract` after the fixes are pushed.",
  ]);
  hasLines(section(lead, "Review"), [
    "- If the designer reports that it changed the contract (added, removed or reworded scenarios), the task stays in review and does not go back to design. Send the implementer the fix round as usual. When it reports the fixes pushed, call `amend_contract` with a `reason` before the second pass. It runs an independent check of the amendment and only the checks of the added and changed scenarios, then asks the user on a card that shows only the changes since approval. If it refuses, send its output to the designer for a contract problem or a failed amendment check, or to the implementer for a failing scenario check. This stays the same fix round.",
    '- The `set_stage` call with `stage: "monitor"` runs every scenario check on the final code, and skips a check that already passed on the same code. If nothing changed since the PR gate, it runs nothing. If a check fails, send the gate\'s full output to the implementer, and call `set_stage` with `stage: "monitor"` again when it reports.',
  ]);
  const pr = section(lead, "PR");
  const line = pr
    .split("\n")
    .find((l) => l.startsWith('- The `set_stage` call with `stage: "pr"`'));
  assert.ok(
    line?.includes(
      "runs every check (a check that already passed on the same code is not run again)",
    ),
  );
  assert.doesNotMatch(pr, /re-runs every check/);
  for (const text of [lead, designer]) {
    assert.doesNotMatch(
      text,
      /Send the implementer the fixes only after the user approves the changed contract/,
    );
    assert.doesNotMatch(text, /The lead takes the task back to design/);
  }
});

test("the reviewer withdraws or keeps a refuted finding in its second pass", () => {
  const text = read("reviewer.md");
  hasLines(text.slice(text.indexOf("Second pass")), [
    "Second pass, only when the lead asks: confirm each BLOCKING finding is fixed and mark it `[x]`. To judge a fix, look only at the lines it touched. To judge a refuted finding, read the code that the finding and the designer's reasons name. You may raise a new finding only on the lines the fix touched.",
    "- For a finding the designer refuted, check the designer's reasons against the code. Run your reproduction again if you had one. If the reasons hold, withdraw the finding: mark it `[x]` and append ` -- Withdrawn: <why the reasons hold>`. If they do not hold, keep it: leave it `[ ]` and append ` -- Kept: <why, with evidence>`. Withdraw only when the reasons show the finding was wrong, never to finish sooner.",
    "- When the lead passes on the user's decision to close a finding you kept, mark it `[x]` and append ` -- Closed by the user: <their reason>`.",
  ]);
});

test("the implementer follows the designer's review fix plan", () => {
  hasLines(read("implementer.md"), [
    "- Review fixes follow the designer's plan in the `Review fix round <N>` section your brief names. Fix one finding at a time, and write its test first. Do not choose another approach. If the plan does not work, report the problem to the lead. Tick each task of the section when its fix is pushed. Commit `tasks.md` with the fix.",
  ]);
});

test("the designer writes specs as concise behavioural contracts", () => {
  hasLines(read("designer.md"), [
    "- Write OpenSpec specifications as durable, concise behavioural contracts, not as descriptions of automated tests:",
    "  - Each requirement should describe one observable behaviour.",
    "  - Each scenario should cover one coherent behavioural case, not one sentence of a prompt. Merge scenarios that check the same behaviour.",
    "  - Use AND only to extend the preceding condition, action or outcome, not to append unrelated test cases.",
    "  - Avoid arbitrary test fixture values, exhaustive input permutations, internal call assertions and test execution commands.",
    "  - Include exact numerical limits only when they represent meaningful product or protocol constraints.",
    "  - Define shared constraints centrally rather than repeating them across scenarios.",
    "  - Preserve important edge cases without reproducing the mechanics of their automated tests.",
    "  - Prefer the smallest specification that unambiguously captures the intended behaviour. Add no scenario for behaviour that already exists and is already covered, or for a guard nobody asked for.",
    "  - When fixing a bug, amend the underlying behavioural contract rather than mechanically appending a regression test description.",
  ]);
});

test("the designer writes a minimum viable contract in simplified technical English", () => {
  const text = read("designer.md");
  hasLines(text, [
    "- Give each behaviour one test, not a unit test plus a thread-level test of the same rule.",
    "  - Prefer the smallest specification that unambiguously captures the intended behaviour. Add no scenario for behaviour that already exists and is already covered, or for a guard nobody asked for.",
    "- Write everything you produce in simplified technical English: the proposal, the design, the tasks, the specs and their scenarios. Use short sentences, common words, one idea per sentence and the active voice. Never use em dashes, and use only characters you can type on a standard keyboard.",
  ]);
  assert.doesNotMatch(text, /\u2014/);
});

test("the designer cuts scope to the MVP, reports every cut and writes a size note above the size threshold", () => {
  hasLines(read("designer.md"), [
    "- Cut scope to the MVP. Binding scope is the user's confirmed understanding plus the user's explicit words in your brief. A backlog task's description and acceptance criteria are context, not requirements: the lead challenged them in discuss, and what holds is in the understanding. Leave out everything else without asking: polish, extension points or hooks for later, redundant ways to do the same thing, cases nobody asked for, guards nobody asked for, and your own ideas. If a binding item looks non-MVP, keep it and flag it in your report.",
    `- If the change has more than ${SIZE_NOTE_THRESHOLD} scenarios, add a \`## Size\` section to \`design.md\`. Either justify keeping one change, or propose epic slices as backlog subtasks. Each slice ships something usable on its own, not one layer. The user decides.`,
    "- When the gate is clean, or when you are blocked, report to your parent thread: find it with `list_threads` (its title starts with a stage in square brackets), then `send_message_to_thread` with what the change contains, each scenario in one line, the spikes you ran and their results, everything you left out (one line each with the reason), and anything left open. Then stop. The lead may send you gate failures or the user's rejections later; fix them in the same way and report again.",
  ]);
});

test("the lead shows the cuts and size note before approval and adds scope only on the user's word", () => {
  const design = section(read("lead.md"), "Design");
  hasLines(design, [
    '- Then tell the user in the thread what they are about to approve: what changes, each scenario in one line, the designer\'s left-out list, any size note, and anything you decided for them. Then call `set_stage` with `stage: "build"`. This runs the script gate and an independent checklist check, and then asks the user to approve in a card above their message box that lists the scenarios and their checks. The user can confirm, cancel, or type a reply instead; a typed reply means not approved yet. If any of them says no, fix the cause; never work around a gate.',
    "- You may suggest backlog tasks for cuts that seem worth keeping. Nothing comes back into scope, and no backlog task is filed, unless the user says so.",
    "- If the user picks an epic over one change, file a backlog parent task with the slices as subtasks. Then ask the user how to go on, and keep this task open until they say.",
  ]);
  assert.ok(!design.includes("propose_epic_plan"));
});

test("a new backlog task holds only the MVP and extras are filed only on the user's word", () => {
  hasLines(read("backlog.md"), [
    "- A new task's acceptance criteria hold only the MVP of what the user asked. Mention extras to the user as possible separate tasks, and file them only if the user says so.",
  ]);
});

test("the lead gives a reason when it takes an approved spec back to design", () => {
  const lead = read("lead.md");
  const pattern =
    /`set_stage` with `stage: "design"` and a `reason`.*approved contract.*next approval card/;
  const find = (name: string) =>
    section(lead, name)
      .split("\n")
      .filter((line) => pattern.test(line));
  const build = find("Build");
  const review = find("Review");
  assert.equal(build.length, 1);
  assert.equal(review.length, 1);
  assert.ok(build[0]!.includes("specs changed after the design was approved"));
  assert.ok(
    review[0]!.startsWith("- If `amend_contract` says the approved copy cannot be trusted,"),
  );
});

test("only threads that talk to the user get the out-of-scope instructions", async () => {
  const withBacklog = read("out-of-scope.md");
  const without = read("out-of-scope-no-backlog.md");
  assert.equal(withBacklog.split("\n")[0], "# Out-of-scope findings");
  assert.equal(without.split("\n")[0], "# Out-of-scope findings");
  const linesOf = (text: string) => text.split("\n");
  const onlyIn = (text: string, word: string, start: string) => {
    const hits = linesOf(text).filter((line) => line.includes(word));
    assert.ok(hits.length > 0, `no line mentions ${word}`);
    for (const line of hits) assert.ok(line.startsWith(start), `${word} outside: ${line}`);
  };
  const callLine = (text: string, options: string) => {
    const line = linesOf(text).find((l) => l.startsWith("- Call `ask_user`."));
    assert.ok(line?.includes(`Give the options ${options}.`), "ask_user line");
  };
  for (const text of [withBacklog, without]) assert.ok(text.includes("one card per finding"));
  callLine(
    withBacklog,
    '"File a backlog task", "Start a new thread", "Accept, no backlog task" and "Fix it in current scope"',
  );
  for (const text of [withBacklog, without])
    assert.ok(
      text
        .split("\n")
        .includes(
          '- On "Fix it in current scope", if you lead a task, follow the Findings in scope section. Otherwise make it part of the work you are doing.',
        ),
    );
  assert.ok(linesOf(withBacklog).includes("- Do nothing before the user picks."));
  assert.ok(
    linesOf(withBacklog).includes(
      '- On "Accept, no backlog task", or if the user closes the card, do nothing more for that finding.',
    ),
  );
  onlyIn(withBacklog, "task_create", '- On "File a backlog task", create it with `task_create`');
  onlyIn(withBacklog, "start_thread", '- On "Start a new thread", call `start_thread`');
  callLine(without, '"Start a new thread", "Fix it in current scope" and "Not now"');
  assert.ok(
    linesOf(without).includes(
      '- On "Not now", or if the user closes the card, do nothing more for that finding.',
    ),
  );
  onlyIn(without, "start_thread", '- On "Start a new thread", call `start_thread`');
  assert.ok(!without.includes("File a backlog task"));
  assert.ok(!without.includes("Accept, no backlog task"));

  const { harness } = await import("./support/harness.ts");
  const systemPrompt = async (
    options: Parameters<typeof harness>[0],
    backlog: boolean,
    first = false,
  ) => {
    const h = harness(options);
    if (backlog) {
      mkdirSync(join(h.main, "backlog"), { recursive: true });
      writeFileSync(join(h.main, "backlog", "config.yml"), "project_name: x\n");
    }
    if (first) await h.input();
    return (await h.beforeAgentStart()).systemPrompt ?? "";
  };
  const has = (text: string) => text.split("\n").includes("# Out-of-scope findings");
  const parent = { "pi-gui-parent-session": "parent" };
  const a = await systemPrompt({ role: "lead", state: { stage: "discuss" } }, true);
  const b = await systemPrompt({ role: "lead", state: { stage: "discuss" } }, false);
  const c = await systemPrompt({ role: "none", inPrimary: true }, true);
  const d = await systemPrompt({ role: "implementer", state: { stage: "build" } }, true);
  const e = await systemPrompt(
    { role: "none", flags: parent, state: { stage: "build" } },
    true,
    true,
  );
  const f = await systemPrompt({ role: "none", inPrimary: true, flags: parent }, true);
  assert.ok(a.includes(withBacklog.trim()), "lead with a backlog");
  assert.ok(b.includes(without.trim()), "lead without a backlog");
  assert.ok(c.includes(withBacklog.trim()), "thread with no parent in the primary checkout");
  assert.ok(!has(d), "implementer");
  assert.ok(!has(e), "helper");
  assert.ok(!has(f), "child in the primary checkout");
});

test("the babysitter reports out-of-scope comments to the lead", () => {
  const text = read("babysitter.md");
  const line = text.split("\n").find((l) => l.startsWith("   - out of scope:"));
  assert.ok(line, "out-of-scope line");
  assert.ok(line.includes("report it to the lead with `send_message_to_thread`"));
  assert.ok(!text.includes("create a backlog task"));
});

test("the lead keeps the backlog in step with the task", async () => {
  const upkeep = read("lead-backlog.md");
  assert.equal(upkeep.split("\n")[0], "# Backlog upkeep");
  for (const word of [
    "task_search",
    "backlog_task",
    "In Progress",
    "Out-of-scope findings",
    "Done",
    "finalSummary",
    "Duplicate of",
    "commentsAppend",
    "task_archive",
    "read-only",
    "same outcome",
    "To Do",
  ])
    assert.ok(upkeep.includes(word), `lead-backlog.md lacks ${word}`);
  const closedLine = upkeep
    .split("\n")
    .find((line) => line.startsWith("- When the task ends as `closed`"));
  assert.ok(closedLine, "closed-ending line");
  assert.doesNotMatch(closedLine, /\bask\b/i);
  assert.ok(!upkeep.includes("ask the user when you find it"));
  assert.ok(!upkeep.includes("without that card"));
  assert.ok(
    upkeep
      .split("\n")
      .includes(
        "- When you or a worker find an issue that is out of scope, or the reviewer reports a NOTE, offer it to the user as the Out-of-scope findings section says.",
      ),
  );

  const lead = read("lead.md");
  assert.ok(!lead.includes("\n## Backlog\n"), "lead.md has no Backlog section");
  const review = section(lead, "Review");
  assert.ok(
    review
      .split("\n")
      .includes(
        '- For each NOTE, show the user one card as the Out-of-scope findings section says. Fix a NOTE only after the user picks "Fix it in current scope".',
      ),
  );
  assert.ok(!review.includes("turn it into a backlog task"));
  assert.ok(
    read("backlog.md")
      .split("\n")
      .includes(
        'Ideas, follow-ups, review notes and anything outside the current change never go into a loose file. They go into the current change only when the user picks "Fix it in current scope". The ones the user keeps for later go to the project backlog.',
      ),
  );
  assert.ok(!read("backlog.md").includes("never go into the current change"));

  const { harness } = await import("./support/harness.ts");
  const systemPrompt = async (role: "lead" | "implementer", backlog: boolean) => {
    const h = harness({ role, state: { stage: "discuss" } });
    if (backlog) {
      mkdirSync(join(h.main, "backlog"), { recursive: true });
      writeFileSync(join(h.main, "backlog", "config.yml"), "project_name: x\n");
    }
    return (await h.beforeAgentStart()).systemPrompt ?? "";
  };
  const hasUpkeep = (text: string) => text.split("\n").includes("# Backlog upkeep");
  assert.ok(hasUpkeep(await systemPrompt("lead", true)), "lead with a backlog");
  assert.ok(!hasUpkeep(await systemPrompt("lead", false)), "lead without a backlog");
  assert.ok(!hasUpkeep(await systemPrompt("implementer", true)), "implementer with a backlog");
});

test("the lead brings a finding picked for the current scope into the contract", () => {
  const scope = section(read("lead.md"), "Findings in scope");
  hasLines(scope, [
    'When the user picks "Fix it in current scope" on an out-of-scope card, the finding joins this task. Nothing is built outside the approved contract.',
    "- In discuss, add the finding to your understanding summary and to the designer's brief.",
    "- In design, send the finding to the designer with `send_message_to_thread`. The user approves it with the rest of the contract.",
    '- In build, pr, review and monitor (Merge), call `set_stage` with `stage: "design"` and a `reason` that names the finding, then send it to the designer, in review together with the BLOCKING lines of the current fix round. The user approves the changed contract on the next approval card, before anything is built.',
    "- If the change is already archived, tell the designer to restore it. If the pull request is already ready, tell the implementer to turn it back into a draft with `gh pr ready --undo`, because the review gate needs a draft.",
  ]);
  assert.ok(!scope.includes("amend_contract"));
  const designer = read("designer.md");
  hasLines(designer, [
    "- If design is reopened after the change was archived, restore it first: move `openspec/changes/archive/<date>-<name>/` back to `openspec/changes/<name>/`, and reset each main spec under `openspec/specs/` that the archive changed to its text on the base branch (`git show origin/<base>:<path>`), and delete each main spec the archive created that the base branch does not have. The final archive then applies the change once.",
  ]);
  assert.ok(!designer.includes("A finding the user picked for the current scope"));
});

test("the lead passes a short summary at monitor and done", async () => {
  const lead = read("lead.md");
  assert.match(section(lead, "Review"), /`stage: "monitor"` and a `summary`/);
  const monitor = section(lead, "Merge");
  for (const word of [
    "already shows the pull request",
    "one or two sentences",
    "the backlog task",
    "No backlog changes.",
    "800 characters",
    "another `set_stage` call",
  ])
    assert.ok(monitor.includes(word), `Merge lacks ${word}`);
  assert.doesNotMatch(monitor, /The card already shows the task name/);
  assert.match(monitor, /`stage: "done"`[^\n]*a `summary`/);
  const ending = section(lead, "Ending without merging");
  assert.match(ending, /outcome: "completed"[^\n]*a `summary`/);
  assert.match(ending, /outcome: "closed"[^\n]*a `summary`/);
  const description = await summaryDescription();
  for (const word of ["monitor", "done", "800"])
    assert.ok(description.includes(word), `summary description lacks ${word}`);
});

async function summaryDescription(): Promise<string> {
  const tools = new Map<string, { parameters: any }>();
  const fakePi = new Proxy(
    {
      registerTool: (tool: any) => tools.set(tool.name, tool),
      events: { on: () => () => {}, emit: () => {} },
    },
    { get: (target, key) => (key in target ? (target as any)[key] : () => undefined) },
  );
  const { default: lifecycle } = await import("../extensions/lifecycle.ts");
  lifecycle(fakePi as never);
  return tools.get("set_stage")?.parameters.properties.summary?.description ?? "";
}

test("the lead puts screenshots and a live preview in the summary", async () => {
  hasLines(section(read("lead.md"), "Merge"), [
    "- For work with a visible result, put screenshots of the final code after the text of the summary, each as `![<what it shows>, <commit>, <time>](</absolute/path.png>)`. They do not count toward the 800 characters. The implementer reports them; if they are missing, ask for them before the archive message. If a live preview runs, check that it answers, then add its link after the screenshots. If no screenshot can be taken, say so in the text and go on. Work with no visible result needs none.",
  ]);
  assert.ok(
    (await summaryDescription()).includes("at most 800 characters; embedded images do not count."),
  );
});

test("the lead's prompts call the monitor stage Merge", () => {
  const lead = read("lead.md");
  const leadHeadings = headings(lead);
  assert.equal(leadHeadings.filter((h) => h.depth === 2 && h.text === "Merge").length, 1);
  assert.deepEqual(
    leadHeadings.filter((h) => h.text === "Merge" && h.depth !== 2),
    [],
  );
  assert.deepEqual(
    leadHeadings.filter((h) => /^Monitor\b/.test(h.text)),
    [],
  );
  const merge = section(lead, "Merge");
  assert.match(merge, /called Merge/);
  assert.match(merge, /`set_stage` id stays `monitor`/);
  const workflow = read("workflow-lead.md");
  assert.ok(workflow.includes("Merge section"));
  assert.ok(!workflow.includes("Monitor section"));
});

test("the shared rules point to helper threads and forbid other agent CLIs through bash", () => {
  const always = read("always.md");
  for (const text of [
    "A helper thread edits nothing in this worktree.",
    "helper thread",
    "create_child_thread",
    "`Role:`",
    "`codex`",
    "`claude`",
    "through bash",
  ])
    assert.ok(always.includes(text), text);
});

test("the lead narrows the request, checks simpler options and cuts it to an MVP", () => {
  const discuss = section(read("lead.md"), "Discuss");
  for (const phrase of [
    "the real problem",
    "the situation and the pain",
    'one "why"',
    "Split a request",
    "Read the code before you ask",
    "an existing feature",
    "smallest end-to-end slice",
    "has this actually happened?",
    "the trigger that would bring it back",
    "premortem",
    "at most 3",
    "as backlog suggestions, not as scope",
    "only if the user agrees",
    "about 5 questions at most",
    "one at a time",
    "scope, security or the user experience",
    "never how to build it",
    "your recommended option first",
    "why the answer matters",
    "list them under Assumptions",
  ])
    assert.ok(discuss.includes(phrase), phrase);
  assert.ok(!discuss.includes("Find out what the user wants and why"));
  assert.ok(!discuss.includes("simpler path"));
  assert.ok(!discuss.includes("as your own call"));
});

test("the lead challenges the named solution before any detail question", () => {
  const discuss = section(read("lead.md"), "Discuss");
  const bullets = [
    '- Find the real problem first: the need, which is the situation and the pain today. Everything else in the request is the solution the user named. Platform, technology and look are part of that solution unless the user says why they need them. When the need is not plain, ask one "why". Split a request that holds several unrelated problems, and keep one problem per task.',
    "- Challenge the named solution before any detail question. Read the code before you ask. Then find the cheapest different solution that meets the need: another kind of solution, not a smaller version of the same one. It can be an existing feature, a config change, no code at all, or another platform or technology. Compare the two on code to write, setup and admin work, and who can use it.",
    "- When the cheaper one meets the need, make the choice between the two your first `ask_user` question, with your recommendation. It is a question of scope, not of how to build it. Never skip this question or make the choice only in the summary. A question you ask in discuss follows the Intent and scope setting. When Intent and scope is yours to decide, call `ask_user` the same way and pass your decision in `lead_decisions.understanding`. When you or the workflow lead made this choice, the summary says so, because the user has not seen the question. When there is no real alternative, or the request is so small that the other choice saves little work, such as a small bug fix or one new option, ask nothing extra: say it in the summary.",
    "- Judge an alternative only against the need. Never reject it because the user asked for the named solution, because it lacks a feature of that solution, or because of an existing scaffold or an earlier plan. This also holds when the user raises an alternative later: compare it again, do not defend the plan. Once the user picks on a card, gives a reason or repeats the choice, accept it and move on.",
  ].join("\n");
  const expected = `## Discuss\n\n${bullets}\n`;
  assert.equal(discuss.slice(0, expected.length), expected);
});

test("the lead writes an understanding summary and the user confirms it on a card", () => {
  const lead = read("lead.md");
  const discuss = section(lead, "Discuss");
  for (const phrase of [
    "`understanding`",
    "Does this capture what you want?",
    "Yes, that's right",
    "No, needs changes",
    "File a backlog task",
    "call `set_stage` again",
  ])
    assert.ok(discuss.includes(phrase), phrase);
  const start = discuss.indexOf("- The summary is concise");
  const end = discuss.indexOf("\n````\n", discuss.indexOf("\n````\n", start) + 1) + 6;
  assert.equal(
    discuss.slice(start, end),
    [
      "- The summary is concise, high level and user-facing: no file paths or commands. Keep each section to a few lines; the designer turns the summary into the proposal, so it is not a second spec. Put each title on its own line, with a blank line after it. Leave out Assumptions, Validation and Backlog suggestions when they have nothing. Use this shape (the Mermaid diagram shows the proposed solution, such as a user flow, a lifecycle or state change, or an architecture or data flow; leave it out when it does not help):",
      "",
      "````",
      "**Here's my understanding of what you want:**",
      "",
      "**Problem**",
      "",
      'For <who it is for>. <The need: the situation and the pain today, in one or two sentences. Not "there is no <the solution>".>',
      "",
      "**Requirements**",
      "",
      "- <What must be true after the change, as an observable result: 2 to 5 bullets. Name no solution: each one must still hold if a different solution were picked.>",
      "",
      "**Proposed solution**",
      "",
      '<The smallest solution that meets the requirements: say what will be done, in one to three direct sentences in plain words. Add short bullets when they help. Anything beyond the smallest solution goes under "Left out and why".>',
      "",
      "<A Mermaid diagram in a ```mermaid block, only when it helps>",
      "",
      "**Alternatives considered**",
      "",
      '- <Only when the user did not make this choice: "I chose <this> over <that>. You can still pick <that>.">',
      "- <Each other solution, also the one the user named if it lost: compare the code to write, the setup and admin work, and who can use it>. Pro: <its main pro>. Con: <its main con>. It lost because <why, judged against the problem and the requirements, not against the features of the named solution>.",
      "- <Only when there is no real alternative: say so, in place of the lines above>",
      "",
      "**Left out and why**",
      "",
      "- <What is left out>: <why the problem is solved without it>. Back when <the trigger that would bring it back>.",
      "",
      "Not changing: <one sentence naming what stays as it is>.",
      "",
      "**Assumptions**",
      "",
      "- <A default you picked instead of asking: one line each>",
      "",
      "**Validation**",
      "",
      "- <2 to 4 high-level checks in plain words, with no commands, file paths or scenario syntax>",
      "",
      "**Backlog suggestions**",
      "",
      "- <A rare, impactful, non-obvious concern, at most 3, filed only if the user agrees>",
      "````",
      "",
    ].join("\n"),
  );
  for (const old of ["MVP scope", "Simpler options considered", "Dropped or deferred"])
    assert.ok(!lead.includes(old), old);
  assert.ok(section(lead, "Design").includes("word for word"));
  const card = read("workflow-lead.md")
    .split("\n")
    .find((line) => line.includes("Does this capture what you want?"));
  assert.ok(card, "workflow-lead.md names the understanding card");
  for (const phrase of [
    "are answered in the workflow thread",
    "by the user or",
    "by the workflow lead",
    "confirms an understanding",
  ])
    assert.ok(card.includes(phrase), phrase);
});

test("the ask guidance says to answer the user's reply before asking again", () => {
  const line = read("ask.md")
    .split("\n")
    .find((l) => l.includes("answer_to_reply") && l.includes("answer what they said first"));
  assert.ok(line, "the reply bullet exists");
  assert.match(line, /plain text/);
  assert.match(line, /end(ing)? your turn/);
  assert.match(line, /answer_to_reply/);
});

test("the lead starts designers at medium and raises them to high only with a reason", () => {
  const lead = read("lead.md");
  hasLines(section(lead, "Design"), [
    "  - `medium` by default.",
    "  - `high` only for a hard or broad design, or when an earlier designer on this task failed a gate because it skipped work.",
    "    `high` needs a second line, `Reason: <why the design needs it>`. The plugin refuses a brief without it.",
  ]);
  assert.doesNotMatch(lead, /Choose the effort from the difficulty of the design/);
});

test("the lead and the reviewer say the review log is local and never committed", () => {
  for (const name of ["lead.md", "reviewer.md"]) {
    const ok = read(name)
      .split("\n")
      .some(
        (line) =>
          line.includes(".pi-gui/bundled-plugins/lifecycle/review-log.md") &&
          line.includes("This file is local to this machine and is never committed or pushed."),
      );
    assert.ok(ok, name);
  }
});

test("the lead confirms an epic's understanding before the workflow plan", () => {
  const discuss = section(read("lead.md"), "Discuss");
  const line = discuss
    .split("\n")
    .find((l) => l.includes("epic") && l.includes("propose_epic_plan"));
  assert.ok(line, "no epic line in Discuss");
  for (const part of [
    "set_stage",
    'stage: "discuss"',
    "understanding",
    "the stage stays discuss",
    "refused until the understanding is confirmed",
  ])
    assert.ok(line.includes(part), `missing: ${part}`);
  const confirm = line.indexOf("confirm the understanding of the whole epic first");
  const file = line.indexOf("Then file the backlog parent task");
  const plan = line.indexOf("call `propose_epic_plan`");
  assert.ok(
    confirm !== -1 && file > confirm && plan > file,
    "order: confirm, then file, then plan",
  );
  assert.doesNotMatch(line.slice(0, confirm), /file|backlog|subtask/i);
});

test("a ticket gives the lead the problem, not the solution", () => {
  hasLines(section(read("lead.md"), "Discuss"), [
    "- A backlog task, an epic's subtask and a brief from another thread give you the problem, not the solution. An agent wrote them. Only the problem in them and the user's own words they quote are binding. Their solution, their acceptance criteria and their scope are a named solution: challenge them once, when the task starts, against the code as it is now. Do not reopen which slices an epic has after the user confirmed the epic's understanding.",
  ]);
  hasLines(read("backlog.md"), [
    "- A task's description states the problem first and quotes the user's own words where they set the scope. Only those bind the lead that picks the task up: the solution and the acceptance criteria in a task are a proposal.",
  ]);
  hasLines(read("lead-backlog.md"), [
    "- When discuss drops or changes an acceptance criterion of the source task, change the task with `task_edit` to match the confirmed understanding, and add a note that says what was dropped and why. A dropped piece becomes its own task only if the user agrees.",
  ]);
});

test("a side remark of the user gets no requirement, scenario or check", () => {
  hasLines(section(read("lead.md"), "Discuss"), [
    '- A side remark from the user, such as "keep the drafts in the codebase", is done the cheapest way that does what they said. Give it one line under Proposed solution. It gets no requirement, no scenario and no check of its own unless the user asks to protect it. Say so in the designer\'s brief.',
  ]);
  hasLines(read("designer.md"), [
    "- A side remark of the user that your brief names as one becomes a task in `tasks.md`. It gets no requirement, no scenario and no check.",
  ]);
});

test("a lead asks the user against Lead decides only with a reason, never in its reply", () => {
  hasLines(section(read("lead.md"), "Decisions you make"), [
    "- Ask the user anyway only when the answer is the user's own to give: their taste, such as a look, a name or a wording, or something they said they want to decide or confirm themselves. Call `ask_user` with `ask_reason`, one sentence on why the user must answer. The card then shows with your reason on it. Never put such a question in your reply text: the user gets no card and no mark for it.",
  ]);
});

test("the prompts and gate checklists put scenario checks in tasks.md and none mentions Verified by", () => {
  const rule2 = read("always.md")
    .split("\n")
    .find((l) => l.startsWith("2. "));
  assert.equal(
    rule2,
    "2. Specs describe behaviour and carry no check commands. Every scenario has a check: a command that needs no human and exits non-zero when the behaviour is wrong. The change's `tasks.md` maps each scenario to its check in a `## Scenario checks` section: a `### <capability>` heading, a `#### <requirement>` heading, then one line per scenario, exactly `- <scenario name>: \\`<command>\\``, and right under it a cost line indented two spaces, exactly `(about <number> s|min|h)`, with `, expensive: <why>` before the closing bracket when the check is expensive. A scenario that cannot be given such a command is reworded into something measurable or cut from scope with the user's agreement. \"Verified manually\" does not exist.",
  );
  hasLines(read("implementer.md"), [
    "- Work one scenario at a time. Write the test or script that the change's `tasks.md` maps to the scenario under `## Scenario checks` first, run it and see it fail, then make it pass.",
  ]);
  const design = buildGatePrompt("design", []);
  assert.ok(
    design.includes(
      "Every scenario's check command in the `## Scenario checks` section of tasks.md could actually fail if the behaviour were wrong.",
    ),
  );
  const amendment = buildGatePrompt("amendment", []);
  assert.ok(
    amendment.includes(
      'has a check command on its "Check:" line that could actually fail if the behaviour were wrong.',
    ),
  );
  const prompts = new URL("../prompts/", import.meta.url);
  for (const file of readdirSync(prompts))
    assert.ok(
      !readFileSync(new URL(file, prompts), "utf8").includes("Verified by"),
      `${file} mentions Verified by`,
    );
  for (const kind of ["design", "scope", "amendment"] as const)
    assert.ok(!buildGatePrompt(kind, []).includes("Verified by"), `${kind} mentions Verified by`);
});

test("the implementer takes screenshots of visible work and reports them", () => {
  hasLines(read("implementer.md"), [
    "- When the work has a visible result, take screenshots of it after your last code commit and before you report. Take them again after each later fix that changes what is visible. Save them in the scratch folder and never commit them. Report each file's absolute path, what it shows, the commit and the time. If you have no way to take one, report that instead.",
  ]);
});

test("a spec-only change causes no check run", () => {
  const rule = read("always.md")
    .split("\n")
    .find((l) => l.startsWith("5. "));
  assert.ok(
    rule?.includes(
      "After implementing, run the checks your role's instructions name and report what you ran and what happened. Whatever your role's instructions say, run no tests and no scenario checks because of a change that touches only files under `openspec/`.",
    ),
  );
  assert.doesNotMatch(rule, /run the checks yourself/);
});

test("the lead leaves the checks of a gate to the gate", () => {
  hasLines(section(read("lead.md"), "Build"), [
    '- Do not call `check_gate` with `stage: "pr"` before `set_stage`, and do not re-run the scenario checks yourself. `set_stage` runs them. At every stage, never ask a worker to run scenario checks that a gate will run.',
  ]);
  for (const file of readdirSync(dir))
    assert.ok(!read(file).includes("every check runs once more"), file);
});

test("the implementer runs whole-repo suites once", () => {
  const text = read("implementer.md");
  hasLines(text, [
    "- Run the repository's whole-repo suites (its baseline checks), if it has them, once: after your last scenario passes and before you report to the lead. Run them again only if the code changed since that run.",
  ]);
  const step = text.split("\n").find((l) => l.startsWith("- After each scenario passes:"));
  assert.ok(step?.startsWith("- After each scenario passes: commit and push."));
  assert.doesNotMatch(step, /baseline/);
});

test("the babysitter runs the scenario checks only after its code fix", () => {
  const text = read("babysitter.md");
  hasLines(text, [
    "- After you push a change to the code, except the merge queue's update and an empty commit, run the check commands in the `## Scenario checks` section of the change's `tasks.md` once, so a fix cannot break acceptance. After any other push, run no checks.",
  ]);
  assert.ok(!text.includes("After anything you push"));
});

test("two runs tell flaky from broken", () => {
  hasLines(read("always.md"), [
    "13. Run a failing test outside this task's own work at most twice in total on the same code. If the second run passes, the test is flaky. If it fails, the test is broken. If the test covers code this task changed, fix it in this task. Otherwise report it to the lead as flaky or broken, with its name and its error, and go on with your work. Never skip it in this task's pull request.",
  ]);
});

test("the babysitter re-runs a failed CI job once", () => {
  const lines = read("babysitter.md").split("\n");
  const item = lines.indexOf(
    "   - A failed test outside this task's own work (rule 13): the failed CI run is its first run. When `gh run view <run id> --json attempt` prints 1 and you have not reported this test on the same code, start the second with `gh run rerun <run id> --failed`. Otherwise the second run is used: start no other. In the merge queue, do this only after the lead passes on the queue's message about the failure, because the queue re-runs the checks of its head itself. On your next wake-up, act on the result as rule 13 says.",
  );
  const optional = lines.indexOf(
    "   - In the merge queue or not: read `.pi-gui/bundled-plugins/lifecycle/state.json` in the worktree. The task is in the merge queue when it has `mergeApproval`. Then leave a failing optional check alone: no push and no re-run for it, because a push starts the queue's checks again.",
  );
  const other = lines.findIndex((l) => l.startsWith("   - For every other failure"));
  const step4 = lines.findIndex((l) => l.startsWith("4. CI."));
  assert.ok(step4 >= 0 && step4 < optional && optional < item && item < other);
  assert.ok(other < lines.findIndex((l) => l.startsWith("5. ")));
});

test("the lead has no unrelated broken test fixed in the task", () => {
  assert.ok(
    section(read("lead.md"), "Merge").includes(
      "A broken test that covers no code this task changed (rule 13) is an out-of-scope finding: do not have it fixed in this task, also when the message asks for a fix.",
    ),
  );
});

test("the lead finds or files the task for a flaky test", () => {
  const lines = read("lead-backlog.md").split("\n");
  const scope = lines.findIndex((l) =>
    l.startsWith("- When you or a worker find an issue that is out of scope"),
  );
  assert.equal(
    lines[scope + 1],
    "- A flaky test that a worker reports is the exception: show no card. Search the backlog for a task for that test. If there is none, file one with `task_create` without asking the user. The task asks first for a separate change that skips the test with the test framework's standard skip or tag mechanism, with a skip reason that names the task, and then for the fix. Do not start it: it waits like any other backlog task.",
  );
});

test("the rules and the designer state each check's duration, prefer cheap checks and mark expensive ones", () => {
  const rule2 = read("always.md")
    .split("\n")
    .find((l) => l.startsWith("2. "));
  assert.ok(
    rule2?.includes(
      "then one line per scenario, exactly `- <scenario name>: \\`<command>\\``, and right under it a cost line indented two spaces, exactly `(about <number> s|min|h)`, with `, expensive: <why>` before the closing bracket when the check is expensive.",
    ),
  );
  hasLines(read("designer.md"), [
    "- Give every check a cost line with a rough duration, as rule 2 shows: `(about <number> s)`, or `min`, or `h`. Estimate it from the kind of check: a named unit test takes seconds, a run that launches an app or a simulator takes minutes. The design gate refuses a check without it.",
    "- Prefer one cheap check per behaviour: a unit test over an end-to-end run, and one representative case over a matrix. Checks that share a slow setup, for example a simulator or app launch, share one run: map their scenarios to the same command.",
    "- Mark a check expensive when it runs a device or appearance matrix, compares pixels or screenshots, or runs a full UI suite: write `expensive: <why>` after the duration in its cost line. The project can list more expensive checks under `expensiveChecks` in `openspec/lifecycle.json`. The approval card lists every expensive check first, and confirming the design approves them.",
  ]);
});

test("the cost code and the designer prompt name no project, platform or suite", () => {
  const files = [
    readFileSync(new URL("../src/check-cost.ts", import.meta.url), "utf8"),
    read("designer.md"),
  ];
  for (const text of files)
    assert.doesNotMatch(
      text,
      /\b(pi-gui|ios|iphone|xcode|xcodebuild|simctl|playwright|electron)\b/i,
    );
});

function hasParts(text: string, parts: string[]) {
  for (const part of parts) assert.ok(text.includes(part), `missing: ${part}`);
}

test("the lead's try-first rules", () => {
  hasParts(section(read("lead.md"), "Try first"), [
    "The first line of its prompt must be exactly `Prototype: <short name>`, with no `Role:` header.",
    "a new branch `proto/<short-name>`",
    "in discuss `origin/<base>`",
    "in design the same plus the draft design",
    "from build onwards the task's latest pushed commit",
    '"Try a prototype first (recommended)" and "Build it without a prototype"',
    '"Keep it", "Change it" and "Drop it"',
    "`ask_reason`",
    "`gh pr ready --undo`",
    '`set_stage` with `stage: "review"`',
    "Never merge the prototype branch.",
    "or the same as in design while the task has no pushed commit",
    "do not have the change archived or the pull request marked ready, and do not call `set_stage` for the next stage",
    "This also holds when Merge is yours to decide.",
    "before you start the prototype: when the task is in the merge queue",
  ]);
  hasParts(section(read("lead.md"), "Review"), [
    "When no blocking finding is open and no prototype waits for the user's decision (see Try first), tell the implementer to archive",
  ]);
});

test("the helper's prototype rules", () => {
  hasParts(section(read("helper.md"), "Prototype"), [
    "Work in a clone of the repository in a new sub-folder of the scratch folder",
    "Do not use `git worktree add`",
    "Push only the prototype branch",
    "Never open a pull request",
    "Write no spec and no new tests.",
    "Report how to get the build",
    "where it differs from what the prompt asked, the shortcuts you took",
    "When nothing differs from the prompt, or you took no shortcut, say that too.",
  ]);
});

test("the shared rules name the prototype exception", () => {
  const rule = read("always.md")
    .split("\n")
    .find((l) => l.startsWith("1. "));
  assert.ok(rule, "rule 1");
  hasParts(rule, [
    "The one exception is a prototype",
    "It lives on its own branch and is never merged.",
  ]);
});

test("the lead's instructions cover helper settings", () => {
  const lines = read("lead.md").split("\n");
  const helper = lines.find((line) =>
    ["`create_child_thread`", "`model`", "`effort`", "helper"].every((word) => line.includes(word)),
  );
  assert.match(helper ?? "", /only when the user asks.*[Ll]eave them out otherwise/);
  const decides = lines.find((line) => line.includes('"You decide"'));
  assert.ok(decides?.includes("`create_child_thread`"));
});

test("one-off work is a task and not a scenario in the prompts", () => {
  hasLines(read("always.md"), [
    "1. The contract is an OpenSpec change in `openspec/changes/<name>/`, and its scenarios are the acceptance criteria. Nothing is built that is not in an approved change. The one exception is a prototype: something the user tries before they decide. It lives on its own branch and is never merged. One-off work is done once and changes no product behaviour, for example a release or a documentation edit. It is a task in the change's `tasks.md`, never a requirement or a scenario.",
  ]);
  hasLines(read("designer.md"), [
    "- One-off work becomes a task in `tasks.md` too. Name the command that proves it, when one exists. Every change to product behaviour still needs a scenario, also when it is small or a side effect of one-off work.",
    "- When the whole change is one-off work, write no delta specs. Put `skip_specs: true` in the change's `.openspec.yaml`, and say why there are no specs in a `## No specs` section of `proposal.md`. The user sees that reason on the approval card. The review bar then says that the change has no scenario checks.",
  ]);
  hasLines(read("implementer.md"), [
    "- Do the tasks in `tasks.md` that have no scenario too. When a task names a command that proves it, run that command. Report the result of each of these tasks to the lead. When the change has no specs, commit its folder with the first task.",
  ]);
  hasLines(section(read("lead.md"), "Design"), [
    "- When the change has no specs, tell the user so and give the reason before that call.",
  ]);
  assert.match(
    read("reviewer.md"),
    /the scenarios, the tasks without a scenario and the baseline checks/,
  );
});
