## Context

`plugins/lifecycle/roles.json` holds each role's model and default effort. When a thread gets a brief, `extensions/lifecycle.ts` (`assignRole`) calls `resolveRole(brief.role, roleTable, brief.effort)` and sets that model and effort. `src/assign.ts` (`nextAssignment`) refuses a brief whose effort is above `table[role].effort` unless line 2 is `Reason: <text>`. So the reason rule follows the table with no code change.

The user decided every value (TASK-423.1). This change makes no other product decision.

## Goals / Non-Goals

**Goals:** the 3 acceptance criteria of TASK-423.1, and lead guidance on when a designer at `high` is worth it.

**Non-Goals:** an epic-workflow lead at high (TASK-423.2), prompt caching (TASK-423.3), the gate on Haiku (TASK-423.4), implementer retries (TASK-423.5), per-role overrides in Settings (TASK-181), and any change to the implementer, reviewer or gate.

## Decisions

### 1. The role table

`plugins/lifecycle/roles.json` becomes:

```json
{
  "lead": { "model": "claude-bridge/claude-opus-5-5", "effort": "medium" },
  "designer": { "model": "claude-bridge/claude-opus-5-5", "effort": "medium" },
  "implementer": { "model": "claude-bridge/claude-sonnet-5-5", "effort": "medium" },
  "reviewer": {
    "model": "openai-codex/gpt-6.2-sol",
    "effort": "high",
    "fallback": "claude-bridge/claude-opus-5-5"
  },
  "babysitter": { "model": "claude-bridge/claude-sonnet-5-5", "effort": "medium" },
  "gate": { "model": "claude-bridge/claude-opus-5-5", "effort": "medium" }
}
```

### 2. No code change for the reason rule

`nextAssignment` already reads `table[brief.role].effort`. With the designer at `medium`, a designer brief at `high` needs a `Reason:` line. Spike 1 shows it.

### 3. The lead's Design section

In `plugins/lifecycle/prompts/lead.md`, section `## Design`, replace the line
`  Choose the effort from the difficulty of the design; you may not choose the model.`
with these lines, in the same indented style as the Build section's implementer rule:

```
  You may not choose the model. Choose the effort by this rule:
  - `medium` by default.
  - `high` only for a hard or broad design, or when an earlier designer on this task failed a gate because it skipped work.
    `high` needs a second line, `Reason: <why the design needs it>`. The plugin refuses a brief without it.
```

The test `the lead starts designers at medium and raises them to high only with a reason` in `plugins/lifecycle/test/prompts.test.ts` reads `section(read("lead.md"), "Design")` and checks:
- `/^\s*- `medium` by default\./m`
- `/^\s*- `high` only for a hard or broad design, or when an earlier designer on this task failed a gate because it skipped work/m`
- `/`high` needs a second line, `Reason: /`
- `/The plugin refuses a brief without it/`
- and `assert.doesNotMatch(read("lead.md"), /Choose the effort from the difficulty of the design/)`.

### 4. Tests that change

- `test/roles.test.ts`:
  - Delete `the implementer runs on Sonnet, the reviewer on GPT-6.2 Sol and every other role on Opus`, `the lead defaults to high effort` and `the designer runs on Opus with high effort by default`. They assert the old values.
  - Add `the designer and the lead run on Opus at medium by default`: for `designer` and `lead`, `resolveRole(role, table)` has `provider` `claude-bridge`, `modelId` `claude-opus-5-5` and `effort` `medium`; `resolveRole("designer", table, "high")` has `modelId` `claude-opus-5-5` and `effort` `high`.
  - Add `the babysitter runs on Sonnet at medium and the other roles keep their models`: `Object.keys(table).sort()` deep-equals `["babysitter", "designer", "gate", "implementer", "lead", "reviewer"]`; `babysitter` and `implementer` resolve to `claude-bridge`, `claude-sonnet-5-5`, `medium`; `gate` to `claude-bridge`, `claude-opus-5-5`, `medium`; `reviewer` to `openai-codex`, `gpt-6.2-sol`, `high`.
  - Keep the other tests in the file, including `every role but the reviewer runs through the Claude Code bridge`, `the roles are lead, designer, implementer, reviewer and babysitter, with no verifier` and `a brief's effort replaces the table default but never the model`. They are still true. They are no longer spec scenarios, but they run in the suite.
- `test/assign.test.ts`: add `a designer brief at high needs a Reason line and a designer at medium does not`, with the three briefs from its scenario. Use the existing `blockedError` helper and `nextAssignment`.
- `test/role-guard.test.ts`: the three designer briefs `Role: designer | Effort: high | Task: Fix x` become `Effort: medium`. Without this they are refused and the tests fail. These tests have no scenario in this change; the suite must still pass.
- `test/prompts.test.ts`: add the test from Decision 3.

`test/lifecycle-model-fallback.test.ts` and `test/usage-warning.test.ts` do not depend on these defaults: the first briefs a reviewer and an implementer, the second fakes a model in its context. `test/lifecycle-task-kind.test.ts` sends a designer header at `high` to a thread that is not a child and checks it stays a lead, so it does not change.

## Spikes

1. **Reason rule with the new table.** A script in `/tmp/spike-423-1/` loaded `roles.json`, set designer and lead to `medium` and babysitter to Sonnet, and ran `nextAssignment` from `src/assign.ts`. Results:
   - `Role: designer | Effort: high | Task: x` with no reason -> blocked, error `Effort "high" is above the designer default "medium". Put "Reason: <why>" on the line right after the header.`
   - the same with `Reason: broad design` on line 2 -> designer, effort `high`.
   - `Role: designer | Effort: medium | Task: x` -> designer, effort `medium`.
   - `Role: designer | Task: x` -> designer, no effort.
   - `Role: babysitter | Effort: high | Task: x` -> still blocked (babysitter default stays `medium`).
2. **Where the lead's table effort is used.** `rg` over `plugins/`, `apps/desktop/electron`, `apps/desktop/src` and `packages/` for `roles.json`, `resolveRole` and `setThinkingLevel`. `resolveRole` runs only for a briefed worker (`assignRole`) and for the gate. A lead has no brief, so nothing sets its model or effort from the table. The lead thread runs on the model and effort its thread was created with. The table's `lead` entry is what `resolveRole("lead")` returns, which is what the scenario checks. Making a lead thread apply the table is out of scope (Decision 6).

### 5. Spec structure

OpenSpec cannot rename or drop one scenario inside a MODIFIED requirement: `openspec validate --strict` fails with "omits scenario(s) the current spec still has". So the three role-models requirements that assert old values are REMOVED, and two new requirements replace them. The new scenarios fold in the unchanged facts (providers, the exact set of roles, a chosen effort keeps the model), so no unchanged scenario is copied. The designer-naming scenario is not carried over; its test stays in `role-guard.test.ts`.

### 6. The lead entry has no effect on real lead threads yet

The table's `lead` entry has no effect on real lead threads until a follow-up applies it (spike 2). The user decided to ship the table change only. The workflow thread files the follow-up under TASK-423.

## Risks / Trade-offs

- A designer at medium may write a thinner design. Mitigation: the lead raises it to high with a reason, and the gate still checks the contract.
- A babysitter on Sonnet may fix CI less well. The user kept Sonnet, not lower, because the babysitter pushes small fixes.

## Review bar

The checks prove: the model, provider and default effort of every role in the table, that the table holds exactly the six entries, that a chosen designer effort keeps the model, the reason rule for a designer brief at high and medium, and the text of the lead's designer-effort rule.

They leave out, as accepted risks: whether a lead thread runs at the table's effort (Decision 6; no code reads it today), designer thread naming (its test still runs in the suite but is not a scenario), the quality of designs and babysitter fixes at the new settings, and the real token savings.
