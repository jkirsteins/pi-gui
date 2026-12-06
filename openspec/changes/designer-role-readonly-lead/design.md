## Context

The lifecycle plugin knows four roles (`plugins/lifecycle/src/roles.ts`). The edit guard (`src/guard.ts`, wired in `extensions/lifecycle.ts` on `tool_call`) decides by stage only. The lead writes the OpenSpec change in design, and also the archive commit and the PR description. The user wants single-purpose roles: a read-only lead and a dedicated designer.

## Goals / Non-Goals

**Goals:**

- A designer role that writes the change and does nothing else.
- A lead that cannot use `edit` or `write` at all.
- Tests that prove the guard's wiring, not just the pure rule.

**Non-Goals:**

- Blocking file writes through bash. The guard cannot tell a reading command from a writing one reliably, and the lead needs bash to read (`git diff`, `gh pr view`). A prompt rule covers it.
- Moving `set_stage`, the backlog tools or merging away from the lead (the user's decision).
- Reusing worker threads across stages in general (backlog TASK-90).
- Desktop app changes. Sidebar titles do not depend on role names.

## Decisions

- **The guard takes the role.** `editAllowed` gets the thread's role (or none). Rule order: the state file is always refused; the lead is always refused; the designer may edit `openspec/` and paths outside the worktree only; everyone else keeps today's stage rules. The extension passes the current `assignment` role. A blocked or unassigned thread uses the stage rules, as today.
- **Refusal messages name who edits instead.** The lead's refusal says the designer writes the spec and the implementer everything else. The designer's says only `openspec/` is editable. The stage refusal stays as it is.
- **The designer does not commit.** Today the spec reaches git with the implementer's first commit. Keeping that avoids giving the designer git and PR duties. The designer's `check_gate` for build does not need a commit.
- **Designer model and effort:** `claude-bridge/claude-opus-5-5`, effort high. Design is judgment work, like the lead.
- **Requirements handoff:** the brief the lead writes. The lead cannot write files, so the brief is the only channel. The lead's instructions require the brief to carry every decision from discuss. Follow-up questions go designer -> lead -> user -> lead -> same designer thread.

## Spikes

Both were run in `/tmp/spike-guard` against this worktree's plugin, using the fake `pi` harness pattern from `test/backlog-task.test.ts`:

- Firing `tool_call` through the harness on a thread whose first message is plain (a lead) returns the guard's decision. Today an `edit` on `openspec/x.md` is allowed (returns undefined) and on `.pi/task/state.json` it is blocked. So a harness test can prove the lead is blocked, and it fails on today's code.
- A thread whose first message is `Role: implementer | Effort: low | Task: x` gets `# Your role: implementer` in `before_agent_start`'s system prompt, so the same harness can prove a designer thread gets `designer.md`.

## Risks / Trade-offs

- [The lead edits through bash anyway] -> Prompt rule in `lead.md` and `always.md`. The reviewer can flag it as a broken repository rule.
- [Requirements lost in the brief] -> The lead's instructions require all discuss decisions in the brief, and the approval card still shows the user every scenario before build.
- [A designer edit after approval changes the spec] -> The PR gate already refuses a spec whose fingerprint changed since approval, so this is caught.
