# One "Questions" decision type - implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the decision type `subtask_question`, so one "Questions" row decides for every lead's question.

**Architecture:** A card's decision type comes from one shared function in the desktop contracts. The workflow owner, the drawn cards and the notifications already route through it. The type list shrinks to ten ids in the desktop contracts and in the lifecycle plugin's mirror. The phone protocol is not touched.

**Tech Stack:** TypeScript (Electron main, contracts, lifecycle plugin), Playwright unit and Electron core tests, OpenSpec.

**Spec:** `openspec/changes/one-questions-decision/design.md`

## Global Constraints

- Work on the branch `jk` in the primary checkout. Do not create a branch.
- Do not edit `crates/` or `apps/ios/`: the phone protocol keeps `subtask_question`.
- The tool name `answer_subtask_question` stays.
- Run tools directly; the root scripts may be unusable:
  - unit: `node_modules/.bin/playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/<spec> -g "<name>"`
  - core (Electron): `node apps/desktop/scripts/run-core-spec.mjs <spec> -g "<name>"`
  - plugin: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/<file> "<name>"`
  - lint: `node node_modules/eslint/bin/eslint.js --max-warnings 0 <files>`
  - types: `cd apps/desktop && pnpm exec tsc -p tsconfig.electron.json --noEmit && pnpm exec tsc -p tsconfig.json --noEmit`
  - specs: `npx -y @fission-ai/openspec@2.3.0 validate --all --no-interactive`
- Commit after each task. End commit messages with the session's attribution lines. Do not push.

## Review Focus

1. A card opened before the upgrade: an `ask_user` card with no `decisionType` must still be routed (as `question`), not left without a type. Test in Task 1.
2. A setting flip while a card is open: "Questions" changes from "ask" to "lead" after the card showed to the user. The card must not be relayed a second time or answered twice. Test in Task 1 (the existing scenario already flips `design`; add the `question` flip).
3. A saved `subtask_question` value: it must be dropped on load and must not change `question`. Test in Task 2.
4. An old decision entry of type `subtask_question`: the desktop transcript and the phone projection must still show it. Test in Task 2.
5. A thread outside an epic: its question cards must behave exactly as before. Covered by the unchanged tests in `plugins/lifecycle/test/lead-decisions.test.ts`; run them in Task 2.

---

### Task 1: A subtask lead's card is routed by its own type

**Files:**
- Modify: `apps/desktop/contracts/workflow-cards.ts` (`cardType`, lines 30-37)
- Modify: `apps/desktop/electron/workflows/app-store-workflows.ts` (`questionNotice`, about line 128; the entry type, about line 390)
- Test: `apps/desktop/tests/unit/workflow-questions.spec.ts`

**Interfaces:**
- Produces: `export function cardDecisionType(dialog: SessionExtensionDialogRecord | HostUiRequest): LeadDecisionType | undefined` in `workflow-cards.ts`. Rule: the dialog's `decisionType` when `isDecisionType` accepts it; else `"question"` when `dialog.kind === "select" && dialog.askUser === true`; else `undefined`.

- [x] **Step 1: Change the routing scenario test.** In "a lead's card goes to the workflow lead only when the workflow thread lets it decide": settings `design` "lead", `backlog` "lead", `question` "ask" (was `subtask_question` "ask"). New expectations:
  - the workflow thread got exactly two messages, for d1 (design confirm) and o1 (the `askUser` card with `decisionType` `backlog`);
  - the cards for the user are exactly q1, m1 and x1;
  - answering q1, m1 or x1 from the workflow thread is refused;
  - add an `askUser` select card with no `decisionType` (id n1): it is among the cards for the user;
  - after `question` changes to "lead", q1 and n1 are each relayed exactly once, and a second relay pass sends nothing more.
- [x] **Step 2: Change the entry type expectations.** In "answer_subtask_question answers through main and records the answer, and refusals record nothing": the decision entry's `details.type` is `"question"` (two places, was `"subtask_question"`).
- [x] **Step 3: Run both tests and see them fail.**
- [x] **Step 4: Implement `cardDecisionType`** (replace `cardType`, export it) and use it for the entry type in `answerQuestion` in place of the `subtask_question` expression.
- [x] **Step 5: Change the last line of `questionNotice`** to: `Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact. The answer can be one of the options or your own text.`
- [x] **Step 6: Run `workflow-questions.spec.ts` whole. Expected: all pass.** Fix any other test in that file that read the old last line.
- [x] **Step 7: Lint, typecheck, commit** ("Route a subtask lead's question by its own decision type").

### Task 2: Ten decision types

**Files:**
- Modify: `apps/desktop/contracts/lead-decisions.ts` (`DECISION_TYPES`, `DECISION_LABELS`, `DECISION_DEFAULTS`)
- Modify: `plugins/lifecycle/src/decisions.ts` (`DECISION_TYPES`, `DECISION_LABELS`)
- Test: `apps/desktop/tests/unit/lead-decision-settings.spec.ts`, `apps/desktop/tests/unit/phone-decisions.spec.ts`, `apps/desktop/tests/unit/phone-projection.spec.ts`

**Interfaces:**
- Consumes: `cardDecisionType` from Task 1 (no code names `subtask_question` after Task 1).
- Produces: `LeadDecisionType` without `"subtask_question"`.

- [x] **Step 1: Write the failing tests.**
  - `lead-decision-settings.spec.ts`: `DECISION_TYPES` has exactly the ten ids `question, backlog, understanding, design, amendment, worker_model, task_kind, waive_checks, merge, done`, in this order; every value of `DECISION_DEFAULTS` is `"ask"`; `toDecisionValues({ subtask_question: "lead", merge: "lead" })` equals `{ merge: "lead" }`. Remove the old `DECISION_DEFAULTS.subtask_question` assertion.
  - `phone-decisions.spec.ts`: the thread's rows are the ten ids in order; remove the two `subtask_question` assertions.
  - `phone-projection.spec.ts`: a transcript decision entry whose saved details have `type: "subtask_question"` and `label: "Subtask questions"` is projected with `decision_type` `"subtask_question"` and that label.
- [x] **Step 2: Run them and see the first two fail.** The third may already pass; it pins Review Focus 4.
- [x] **Step 3: Remove the id** from the three records in `lead-decisions.ts` and the two in `plugins/lifecycle/src/decisions.ts`.
- [x] **Step 4: Typecheck.** Fix every remaining use the compiler reports.
- [x] **Step 5: Run** the three unit specs, then `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts` and `plugins/lifecycle/test/ask.test.ts` whole. Expected: all pass.
- [x] **Step 6: Lint, commit** ("Remove the Subtask questions decision type").

### Task 3: The workflow agent's instructions

**Files:**
- Modify: `apps/desktop/electron/workflows/workflow-agent-prompt.ts` (the line for no decided type)
- Test: `apps/desktop/tests/unit/workflow-agent.spec.ts`

- [x] **Step 1: Write the failing test:** with every type "ask", the instructions contain `The user decides every type. Every card of a lead shows to the user in this thread.` and do not contain `except subtask questions`. With `question` "lead", the list of decided types contains `Questions`.
- [x] **Step 2: Run it and see it fail.**
- [x] **Step 3: Replace the text** of the `decided.length === 0` branch with `- The user decides every type. Every card of a lead shows to the user in this thread.`
- [x] **Step 4: Run `workflow-agent.spec.ts` whole. Expected: all pass. Commit** ("Workflow agent instructions for one Questions type").

### Task 4: Epic end-to-end tests on the real Electron surface

**Files:**
- Test: `apps/desktop/tests/core/epic-workflow.spec.ts`, `apps/desktop/tests/core/lead-decisions.spec.ts`

- [x] **Step 1: Run** `node apps/desktop/scripts/run-core-spec.mjs epic-workflow.spec.ts -g "a lead's question is answered through the workflow thread"`. Expected: it fails, because with the defaults the question now shows to the user.
- [x] **Step 2: Make that test set "Questions" to "Lead decides"** for the workflow thread before the lead asks (through the same store call or control the file's other tests use for a pin). Its other assertions stay.
- [x] **Step 3: Add a test "a lead's question shows to the user in the workflow thread by default":** the same setup with default settings; the workflow thread shows the question card with the subtask's id and title, the workflow thread's model gets no message with "Question id:", and answering the card in the workflow thread returns the answer to the lead's `ask_user` call.
- [x] **Step 4: Run** `epic-workflow.spec.ts` and `lead-decisions.spec.ts` whole. Fix every test that counted eleven rows or relied on the old default. Expected: all pass, apart from tests that also fail on the commit before Task 1 (check each such failure on that commit and name it in the report).
- [x] **Step 5: Commit** ("Epic tests for one Questions type").

### Task 5: Specs

**Files:**
- Create: `openspec/changes/one-questions-decision/specs/lead-decisions/spec.md`, `.../specs/epic-workflow/spec.md`, `.../specs/desktop-remote-api/spec.md`

- [x] **Step 1: Write the three delta files** with `## MODIFIED Requirements`, each holding the full new text of every requirement it changes:
  - `lead-decisions`, "Each decision type has a project default and an optional thread pin": ten types, every default "ask"; its scenario's values follow.
  - `epic-workflow`, "A lead's card goes to the workflow lead only when the workflow thread lets it decide": "An `ask_user` card has its `decisionType`, or `question` when it has none"; the scenario as Task 1 tests it. Also the scenario "a lead's question is answered through the workflow thread" (with "Questions" set to "Lead decides") and the new default scenario of Task 4, each with its `Verified by` command.
  - `desktop-remote-api`: the scenario that lists "the eleven rows" lists the ten rows.
- [x] **Step 2: Run** the specs command from Global Constraints. Expected: no error for this change.
- [x] **Step 3: Archive the change** with `npx -y @fission-ai/openspec@2.3.0 archive one-questions-decision --yes`, run the specs command again, and check `git diff --stat openspec/specs` names only the three spec files.
- [x] **Step 4: Commit** ("Specs: one Questions decision type").

### Task 6: Final checks

- [x] **Step 1: Run the whole unit suite** (`node_modules/.bin/playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit`) and `pnpm --dir plugins/lifecycle test`. Expected: all pass.
- [x] **Step 2: Review the diff** (`git diff <first commit>^..HEAD`) for leftovers: `grep -rn "subtask_question\|Subtask questions" apps/desktop plugins openspec/specs` must print only the phone-projection test of Task 2.
- [x] **Step 3: Report** what changed, each check and its result, and that the running app gets the change only with a rebuild and relaunch.
