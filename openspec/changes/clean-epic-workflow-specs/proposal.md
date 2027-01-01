# Clean up the specs of the epic workflow area

## Why

The main specs read like automated tests. They hold test data, lists of inputs and outputs, element selectors and long AND chains. A reader cannot see the product rules in them, and small code changes make them wrong.

This is backlog task TASK-305.20. The user asked: "I want existing specs cleaned up too. Remove overly granular specs and simplify the rest to be atomic."

## What Changes

16 main specs under `openspec/specs/` get shorter, clearer text with the same meaning:

- `epic-workflow`, `merge-queue`, `project-runs`, `sub-thread-cards`
- `child-thread-control`, `child-completion-notice`, `child-restart-status`, `child-thread-identity`
- `silence-watch`, `same-project-threads`, `start-thread-tool`, `thread-messages`
- `base-branch-sync`, `task-pull-requests`, `worker-model-switch`, `task-workers`

In these files:

- Each requirement states one behaviour. Each scenario covers one case.
- Test data, test steps, function names and `Verified by` lines go away. The tests stay.
- A rule that several places repeat is stated once.
- Every product rule and every important edge case stays. A rule is dropped only after the user says yes.

Six more tasks (TASK-305.21 to TASK-305.26) clean the other specs. They copy the method in `design.md`.

Not in this change:

- App code, automated tests, lifecycle prompts and gates.
- Every other spec file.
- A permanent length or style check for specs.
- Fixes for places where a spec and the app disagree. They go to the user.

## No specs

This change is a one-off text clean-up. No product behaviour changes, so there is nothing to add, modify or remove in a delta spec. The implementer edits the 16 main specs directly. A delta would repeat each old requirement and would hide the comparison that matters: old text against new text. An independent reviewer makes that comparison (see `## Review bar` in `design.md`).

## Impact

- Text only, all under `openspec/`.
- Open pull requests 257, 180 and 341 change some of these specs. `design.md` says how this change keeps them working.
