# Tasks

Paths are under `plugins/lifecycle/` unless they start with `apps/`. Decisions are in `design.md`.

## 1. The raise (Decisions 1 to 4)

- [x] 1.1 In `test/lifecycle-worker-model.test.ts`, write the three new tests that "Scenario checks" names below. See them fail.
  - Extend the file's `thread` helper: a `pickedEffort` option, answered on the `pi-gui:decision-policy` event as `{ values: {}, picks: { effort } }`, and a way for `call` to abort its signal while a check runs.
  - Write a small change `x` into the project with one scenario and its check in `tasks.md`: `exit 1`, `true` or `sleep 20`. The project has no remote, so the gate with `true` fails only on the commit and push part.
  - For the restart, make a second implementer `thread` at `low` on the same project.
- [x] 1.2 In `test/gates.test.ts`, write "a check that times out counts as failed and a scenario without a check does not". Call `runChecks` with a fake `exec`, so nothing waits. A `bash` result of `{ code: 124, stdout: "", stderr: "", killed: "timeout" }` calls `onCheckFailed` once. A scenario with `verifiedBy: undefined` calls it zero times. Both return a failure text. See it fail. Then in `src/gates.ts`, add `onCheckFailed` to `GateRun` and call it in `runChecks`. The test passes.
- [x] 1.3 `src/model-switch.ts`: add `readEffortRaise` and `writeEffortRaise`.
- [x] 1.4 `extensions/lifecycle.ts`: write the raise in `setStage`, and add `applyEffortRaise` after `applyModelSwitch` in `before_agent_start`. The tests from 1.1 pass.

## 2. The default and the lead's rule

- [x] 2.1 `roles.json`: set the implementer's effort to `low`.
- [x] 2.2 `prompts/lead.md`, Build section: replace the `medium` line and the `low` line of the effort rule with these two lines:

  ```text
  - `low` by default. Every brief points at an approved change whose scenarios describe the work.
  - Do not raise it yourself for a failed scenario check. When one fails at the gate into `pr` or `monitor`, pi-gui runs the implementer at `high` from its next run for the rest of the task, unless the user picked its effort.
  ```

  In the paragraph of the same rule about the `Reason:` line (not the designer's rule in the Design section), add at the end: "`medium` needs it too." Leave the other lines.

## 3. Existing tests that hold the old default

An implementer brief at `medium` without a `Reason:` line is now refused.

- [x] 3.1 Change the implementer briefs from `medium` to `low`, and the efforts expected from them:
  - `test/lifecycle-role-recovery.test.ts`: three briefs, and the expected efforts in two tests
  - `test/lifecycle-workers.test.ts`: the `IMPLEMENTER` constant
  - `test/lifecycle-model-fallback.test.ts`: "an implementer whose model cannot be set is blocked and tries no fallback"
  - `test/lifecycle-setup-offer.test.ts`: "briefed threads and threads without a UI get no setup card". It passes either way, but a refused brief is not what it tests.
- [x] 3.2 `test/assign.test.ts`: in "an effort at or below the role's default needs no reason", use a babysitter at `medium` in place of the implementer at `medium`. In "a brief that raises effort without a reason is refused and blocks the thread", add an implementer at `medium`.
- [x] 3.3 `test/roles.test.ts`: in "the babysitter runs on Sonnet at medium and the other roles keep their models", expect `low` for the implementer.
- [x] 3.4 `test/prompts.test.ts`: replace "the lead starts implementers at medium and uses low for mechanical work" with "the lead starts implementers at low and pi-gui raises them after a failed check".
- [x] 3.5 `apps/desktop/tests/unit/thread-default.spec.ts`: in "each kind of thread has its own default", expect `low` for the implementer.

These use an implementer brief at `medium` but never pass it through the plugin, so leave them: `apps/desktop/tests/unit/freeform-threads.spec.ts`, `apps/desktop/tests/core/sidebar-child-activity.spec.ts` and `apps/desktop/tests/core/child-parent-flag.spec.ts`.

## 4. Finish

- [x] 4.1 Run all plugin tests with `node bin/test.mjs` in `plugins/lifecycle`, the unit test from 3.5, and `pnpm check` at the root. Commit and push.

## Scenario checks

### role-models

#### A failed scenario check raises the implementer to high

- A failed check at either gate raises the implementer at its next run: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "a failed scenario check at either gate runs the implementer at high from its next run"`

#### The raise leaves other cases alone

- A timeout counts as a failed check and a missing check does not: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "a check that times out counts as failed and a scenario without a check does not"`
- Other failures do not raise the implementer: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "a gate that fails for another reason, a stopped check and check_gate do not raise the implementer"`
- A picked effort and an effort of high or above stay: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-worker-model.test.ts "a failed scenario check leaves an effort the user picked and an effort of high or more"`

#### Role models and default efforts

- The designer and the lead default to Opus at medium: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the designer and the lead run on Opus at medium by default"`
- The babysitter runs on Sonnet and the other roles keep their models: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the babysitter runs on Sonnet at medium and the other roles keep their models"`

#### A raised effort needs a reason

- Raised effort without a reason is refused: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a brief that raises effort without a reason is refused and blocks the thread"`
- Raised effort with a reason is accepted: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a brief that raises effort with a Reason line is accepted"`
- Default or lower effort needs no reason: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "an effort at or below the role's default needs no reason"`
- The threshold is each role's own default: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "the reason is required above each role's own default"`
- An empty or misplaced reason does not count: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "an empty or misplaced Reason line does not count"`
- A decorated reason line is read: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a Reason line in backticks or bold is still read"`

#### A thread's role is assigned once

- Unbriefed thread: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a thread started without a brief leads the task"`
- Briefed thread: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "a valid brief assigns its role, task and effort"`
- Later messages: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "an assigned role never changes, whatever later messages say"`
- Brief handled late: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a thread whose first message was a brief takes that role at a later message"`
- Plain first message handled late: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a thread whose first message was plain leads even if a later message is a brief"`

#### A child thread is a worker or a helper, never the lead

- A child without a brief is a helper: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a child thread without a brief becomes a helper and never leads"`
- A child saved as lead takes the role from its first brief: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a child thread saved as lead takes the role from its first brief"`
- A child saved as lead without a brief becomes a helper: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a child thread saved as lead without a brief becomes a helper"`
- A thread without a parent leads as before: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-role-recovery.test.ts "a thread without a parent leads as before"`

### role-instructions

#### The lead starts the implementer at low effort

- Low by default, and pi-gui raises it: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead starts implementers at low and pi-gui raises them after a failed check"`
- High and xhigh only as escalation after skipped work: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead raises effort only after a worker skipped work"`
- Wrong despite full context goes to the user: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead asks the user instead of raising effort when a worker was wrong despite full context"`
- The old difficulty line is gone: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead no longer chooses effort from difficulty alone"`

### task-workers

#### A worker keeps its role when it gets more work

- Second brief to an existing worker: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a worker that gets a second brief keeps its role, model and title"`

#### Briefed workers keep their rules next to helpers

- Briefed workers keep their rules: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "briefed workers keep their rules when helpers are allowed"`

### model-picker

#### Default gives a running thread the value pi-gui would use now

- Each kind of thread has its own default: `pnpm build:shared && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-default.spec.ts -g "each kind of thread has its own default"`
