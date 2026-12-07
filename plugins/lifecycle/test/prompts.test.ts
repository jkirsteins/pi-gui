import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const dir = new URL("../prompts/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), "utf8");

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

test("the reviewer judges each scenario's test and a weak test is blocking", () => {
  const text = read("reviewer.md");
  const start = text.indexOf("First pass");
  const end = text.indexOf("Second pass");
  assert.ok(start !== -1 && end > start, "missing first pass section");
  assert.match(
    text.slice(start, end),
    /^- Judge each scenario's "Verified by" check against the scenario's WHEN and THEN\. A check that cannot fail, or that tests something weaker than the scenario, is BLOCKING\./m,
  );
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
  assert.match(done, /the app offers (the user )?to archive the task/i);
  assert.match(done, /do not ask (the user )?about archiving/i);
});

test("the lead is told to record the backlog task id with set_stage", () => {
  const discuss = section(read("lead.md"), "Discuss");
  assert.match(discuss, /`backlog_task`/);
  assert.match(discuss, /`set_stage`/);
  assert.match(read("backlog.md"), /`backlog_task`/);
  assert.match(read("backlog.md"), /`set_stage`/);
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

test("the designer instructions cover spikes, verified-by lines, check_gate build and reporting to the lead", () => {
  const text = read("designer.md");
  assert.match(text, /^# Your role: designer/);
  assert.match(text, /spikes in a throwaway folder outside the worktree/i);
  assert.match(text, /openspec new change/);
  assert.match(text, /\*\*Verified by:\*\*/);
  assert.match(text, /Edit only files under `openspec\/`/);
  assert.match(text, /Do not run git commit/);
  assert.match(text, /`check_gate` with `stage: "build"`/);
  assert.match(text, /report the question to the lead/i);
  assert.match(text, /`send_message_to_thread`/);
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
  const monitor = section(read("lead.md"), "Monitor");
  assert.match(monitor, /merge card/i);
  assert.match(monitor, /`merge-approved` message is the user telling you to merge/);
  assert.match(monitor, /do not ask in prose whether to merge/i);
  assert.match(monitor, /typing "merge" still counts/i);
  assert.match(monitor, /merge only when the user says so/);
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

test("the lead starts implementers at medium and uses low for mechanical work", () => {
  const build = section(read("lead.md"), "Build");
  assert.match(build, /^\s*- `medium` by default\./m);
  assert.match(build, /^\s*- `low` for mechanical work/m);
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
  const monitor = section(read("lead.md"), "Monitor");
  const stop = monitor.search(
    /^ {2}\d+\. Stop the PR Babysitter with `stop_child_thread` \(reason: merging\) unless it is idle\./m,
  );
  const merge = monitor.indexOf("gh pr merge");
  assert.notEqual(stop, -1, "missing the step that stops the babysitter");
  assert.ok(merge > stop, "the babysitter must be stopped before gh pr merge");
});

test("the lead closes a task without merging only when the user decides it", () => {
  const lead = read("lead.md");
  assert.match(lead, /outcome: "closed"/);
  assert.match(lead, /gh pr close/);
  assert.match(lead, /only when the user decides/);
  assert.match(lead, /never to get past a failing gate/);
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
  assert.ok(ready < review.indexOf('stage: "monitor"'), "ready before monitor");
});

test("the reviewer pins the reviewed commit and edits nothing but the review log", () => {
  const reviewer = read("reviewer.md");
  assert.match(
    reviewer,
    /^- [^\n]*headRefOid[^\n]*write the head commit SHA at the top of `\.pi\/task\/review-log\.md`[^\n]*review that commit only/m,
  );
  assert.match(reviewer, /^- Edit no file except `\.pi\/task\/review-log\.md`\./m);
});

test("the reviewer says whether each blocking reproduction was run or reasoned", () => {
  assert.match(read("reviewer.md"), /BLOCKING finding[^\n]*\b(run|ran)\b[^\n]*reasoned/i);
});

test("a review on the fallback model is reported to the lead and the user", () => {
  assert.match(
    read("reviewer.md"),
    /If your thread says you run on the fallback model[^\n]*?, name the fallback model in the report/,
  );
  assert.match(
    read("lead.md"),
    /^- If the reviewer's report says it ran on the fallback model, tell the user that the review ran on the fallback model/m,
  );
});

test("the always-push rule says the plugin pushes at turn end and agents still push", () => {
  const rule = /^6\. Always push\..*$/m.exec(read("always.md"))?.[0] ?? "";
  assert.match(rule, /when a turn ends the plugin commits what is left in the worktree/i);
  assert.match(rule, /designer, implementer, babysitter or a thread with no role/);
  assert.match(rule, /not for the lead or the reviewer/i);
  assert.match(rule, /pushes the worktree's commits for every role/i);
  assert.match(rule, /pushes the primary checkout's commits/i);
  assert.match(rule, /You still commit and push yourself as before/i);
  assert.match(
    rule,
    /A push the plugin cannot make goes to the lead, who asks the user; a worker never asks the user about it\./,
  );
});

test("the backlog instructions say the plugin pushes backlog commits at turn end", () => {
  const line = /^- Use the backlog tools.*$/m.exec(read("backlog.md"))?.[0] ?? "";
  assert.match(
    line,
    /in the repository's primary checkout and commit them there; the plugin pushes those commits when the turn ends\./,
  );
});

test("the designer leaves commits to the plugin at turn end", () => {
  const designer = read("designer.md");
  assert.match(designer, /Do not run git commit\./);
  assert.match(designer, /plugin commits and pushes what you wrote when your turn ends/);
  assert.doesNotMatch(designer, /implementer commits the change/);
});

test("the lead asks the user about work the plugin could not push", () => {
  const push = section(read("lead.md"), "Work the plugin could not push");
  assert.match(push, /Push failed at the end of a turn/);
  assert.match(push, /Ask the user how to proceed with `ask_user`/);
  assert.match(push, /Retry, merge or discard nothing before the answer/i);
  assert.match(push, /The plugin never clears a hold by itself\./);
  assert.match(
    push,
    /leaves that checkout and branch alone until you clear the hold, whatever happens to the checkout or the remote in between/,
  );
  assert.match(push, /listed under "Push holds" in Task state/);
  assert.match(push, /act on a hold another task reported only when the user asks/i);
  assert.match(
    push,
    /Only after the answer has been carried out, call `clear_push_hold` with the checkout and branch exactly as listed and the user's answer/,
  );
  assert.match(
    push,
    /When the user chooses to leave the work local, keep the hold\. A hold on this task's worktree blocks the gates into pr, monitor and done/,
  );
  assert.match(
    push,
    /Carry out the answer within your own rules: for example merge the base branch into the branch \(never rebase or force-push\) and push, or tell the worker to\./,
  );
  assert.match(push, /Never discard commits unless the user says so/);
});
