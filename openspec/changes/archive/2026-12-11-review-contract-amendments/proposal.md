## Why

Sometimes a reviewer's BLOCKING finding needs an approved scenario to change. Today the lead then takes the task back to design. That deletes the approval, shows the user the full design card again, and sends the task through build, pr and review again. The pr gate re-runs every scenario check (e2e checks can take up to 30 minutes each) and a second model scope check. 3 of the last 9 archived changes with review rounds took this detour (`epic-workflow`, `pi-runtime-process`, `verify-epic-workflow-runtime-port`).

The user wants a review fix to change the contract without leaving review, and to see only what changed. An eval of the current and the proposed flow (design.md, "Eval") showed that amendments almost never only add scenarios, so every amendment shows the user one card with the changes.

There is also a gap today. Code-only review fixes are never re-checked before the pull request is marked ready. The plugin runs in many repositories, so it cannot rely on what a repository's CI runs. The plugin itself must be the source of truth for scenario checks.

## What Changes

This change builds on TASK-297 (OpenSpec change `rework-approval-delta`), which is merged into `jk` first. TASK-297 keeps a copy of the approved specs, needs a `reason` to go back to design after approval, and shows the changes since approval on the re-approval card.

- In a Spec task, `amend_contract` uses TASK-297's copy of the approved specs. It trusts the copy only when its fingerprint equals the approved fingerprint in the task state. It reads that copy once per call, so the check and the card compare with the same approved text. Approving a plan saves a copy of the plan in `.pi/task/approved-plan.md`, only once the approval is recorded, so a refused approval leaves no copy.
- New lead-only tool `amend_contract`, usable only in the review stage. It compares the change's delta specs with the approved copy and keeps the task in review:
  - It runs the design script gate, then one independent model check of the amendment, then only the checks of added and changed scenarios, for fast feedback.
  - The model check gets the proposal, the approved specs and the changes. Besides the design checklist's items on checks and outcomes, it asks whether each added or changed scenario serves the proposal and repeats no approved scenario with a weaker check. If it fails, no card is shown and the lead gets the findings.
  - Every amendment then shows the user TASK-297's re-approval card, "Approve design: <task> (changed since approval)", cut to the changes. The reason is "Why it changes", and the "Changes" tab is the only tab. A changed `Verified by` command counts as a change. The workflow board can list and answer it, like any re-approval.
  - It uses TASK-297's comparison for the card, the checks to run and the model check input. It adds no comparison of its own.
  - On success it records the new fingerprint and replaces the approved copy with TASK-297's `saveApprovedCopy`.
  - When the approved copy cannot be trusted, it tells the lead to go back to design with a `reason`, as TASK-297 requires.
- In a Plan task, `amend_contract` always asks. The card shows a diff of the plan file against the approved plan, without the `Review fix round` sections. No model check and no checks run.
- A **check ledger** in `.pi/task/checks.json` records every scenario check a gate or `amend_contract` runs: the command, its exit code, and the tree hash of HEAD. A run is recorded only when the worktree is clean. The file is protected like `state.json`.
- A check is not run again when the ledger shows that its command passed on the same code. "The same code" means a HEAD tree that differs from the recorded one only under `openspec/`, so the archive commit does not count as a code change.
- The pr gate (`buildToPr`) uses the ledger. It still runs a command shared by several scenarios once.
- The monitor gate runs every scenario check of the current contract, with the same skip rule. If nothing changed since the pr gate, it runs nothing. If review fixes changed code, every check runs once on the final code.
- The monitor gate also refuses while the change's delta specs differ from the approved fingerprint. It finds the change in `openspec/changes/archive/` after the archive commit.
- The designer may edit a change's delta specs in the review stage, so it can write the amended scenarios.
- `designer.md` says that fixing a test, adding a regression test, or changing code so a check passes is not a contract change. `designer.md` and `lead.md` describe the amend-in-review flow in place of the trip back to design. `lead.md` says the pr and monitor gates skip checks that passed on the same code, and that the monitor gate re-checks review fixes. The Review bullet replaces the one TASK-297 writes. The rule to give a `reason` when going back to design stays for the cases that still go back: a PR gate that finds changed specs in build, and an approved copy that cannot be trusted in review.
- Plan tasks have no scenarios, so the ledger does not affect them.

Out of scope: CI changes, test impact analysis, and any change to discuss, design or build outside these flows. Going back to design stays possible.

## Capabilities

### New Capabilities

- `contract-amendments`: the lead changes an approved contract during review, with only the delta checked and shown.

### Modified Capabilities

- `build-gate`: checks are recorded in a check ledger, and a check that passed on the same code is not run again.
- `review-gate`: the monitor gate needs the approved contract and runs every check on the final code.
- `edit-guard`: the designer may edit a change's delta specs in review, and nobody may edit the check ledger.
- `role-instructions`: the lead and the designer amend the contract in review instead of going back to design, and the lead knows the monitor gate re-checks review fixes. TASK-297's requirement "The lead gives a reason when it reopens an approved spec" now covers the Build section and the review fallback.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: the new `amend_contract` tool; the plan copy is saved on plan approval; the monitor gate gets the change and its fingerprint; the refusal message for the ledger.
- `plugins/lifecycle/src/`: a new `amend.ts` (the checks to run and the model check input on top of TASK-297's `specChanges`, and the plan diff); a new `ledger.ts`; `gates.ts` (fingerprint of any folder, shared check runner with the ledger, monitor checks); `gate-agent.ts` (an `amendment` checklist); `guard.ts`; `state.ts` (ledger path).
- `plugins/lifecycle/prompts/lead.md` and `designer.md`.
- Tests under `plugins/lifecycle/test/`.
