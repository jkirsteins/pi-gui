# Proposal

## Why

The implementer is about a quarter of Claude plan spend and runs at medium effort on every task. Only 22 of 125 merged tasks since Dec 17 (18%) had a failed scenario check at the `pr` gate. Most tasks can start cheaper, and the gate already shows which ones need more. This is backlog task TASK-423.5.

## What Changes

- The implementer's default effort goes from medium to low.
- When a scenario check fails or times out at the gate into `pr` or `monitor`, the lifecycle plugin runs the implementer at high from its next run, for the rest of the task. No agent has to remember it.
- The implementer's thread shows one note that says so and why.
- An effort the user picked in that thread stays. So does an effort of high or xhigh.
- The lead's effort rule says the same. An implementer brief at `medium` is now above the default, so it needs a `Reason:` line.

Left out:

- A raise after a CI failure: it reached the implementer 2 times in 148 threads.
- A raise from `check_gate` or `amend_contract`.
- Keeping the raise when a new implementer thread replaces the old one (TASK-437.3).
- The implementer's model, the other roles, overrides in Settings (TASK-181), and measuring the result (a follow-up backlog task).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-models`: the implementer's default, the raise, and scenarios whose implementer brief at medium would now be refused.
- `role-instructions`: the lead's effort rule.
- `task-workers`: a worker's effort can change through the raise, and one brief at medium.
- `model-picker`: Default for an implementer means low.

## Impact

- `plugins/lifecycle/`: `roles.json`, `src/gates.ts`, `src/model-switch.ts`, `extensions/lifecycle.ts`, `prompts/lead.md` and tests.
- `apps/desktop`: no product code. It reads `roles.json`, so one unit test changes.
- Implementers that already run keep their effort until a scenario check fails.
