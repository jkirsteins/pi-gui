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
  assert.match(pr, /`gh pr ready`/);
  const review = section(lead, "Review");
  assert.match(
    review,
    /implementer to archive the change[^\n]*`openspec archive <name> -y`[^\n]*push/i,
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
