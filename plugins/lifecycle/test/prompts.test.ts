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

test("the lead treats the merge card as the go-ahead and does not ask in prose", () => {
  const monitor = section(read("lead.md"), "Monitor");
  assert.match(monitor, /merge card/i);
  assert.match(monitor, /`merge-approved` message is the user telling you to merge/);
  assert.match(monitor, /do not ask in prose whether to merge/i);
  assert.match(monitor, /typing "merge" still counts/i);
  assert.match(monitor, /merge only when the user says so/);
});
