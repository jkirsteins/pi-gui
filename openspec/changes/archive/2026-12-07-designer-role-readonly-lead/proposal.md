## Why

The task lead both orchestrates and designs: it talks to the user, writes the whole OpenSpec change, runs the design spikes, and at the end also writes the archive commit and the pull request description. That mixes two jobs in one agent. Every other role has one job. The user wants clear single roles: the lead orchestrates and never edits files, and a dedicated designer writes the spec.

## What Changes

- New role **designer** (`Role: designer | Effort: <effort> | Task: <task>`), run on `claude-bridge/claude-opus-5-5` with default effort high. The designer runs the spikes, writes the OpenSpec change, gives every scenario its "Verified by" line, runs `check_gate` for build, and reports to the lead. Its questions for the user go through the lead. It does not commit; the implementer commits the change with its first scenario, as today.
- **The lead is read-only.** The edit guard refuses every `edit` and `write` call from the lead, at every stage, inside and outside the worktree. The lead keeps `set_stage`, `check_gate`, the backlog tools, worker threads, `gh` reads, and merging when the user tells it to. The lead's instructions forbid changing files through bash as well, because the guard only covers the edit tools.
- **The designer edits only the spec.** Inside the worktree the guard lets the designer edit only `openspec/`, at every stage. Files outside the worktree stay editable for spikes.
- Implementer, reviewer and babysitter keep today's edit rules.
- The lead's instructions change: in design it starts one designer and sends gate failures and the user's rejections back to that same designer thread. After the PR gate it has the implementer write the pull request description and mark it ready. After review it has the implementer make the archive commit.
- The rules shown to every role say who may edit what.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-models`: adds the designer role and its model; the role list changes from four roles to five.
- `edit-guard`: edit rules now depend on the role as well as the stage; the lead edits nothing, the designer edits only the spec.
- `role-instructions`: the lead delegates design to a designer and file work to the implementer; a new designer instruction file.

## Impact

- `plugins/lifecycle/src/roles.ts`, `plugins/lifecycle/roles.json`: new role and its model.
- `plugins/lifecycle/src/guard.ts`, `plugins/lifecycle/extensions/lifecycle.ts`: role-aware edit guard and its refusal messages.
- `plugins/lifecycle/prompts/lead.md`, `always.md`, new `designer.md`.
- Tests in `plugins/lifecycle/test/`.
- The desktop app does not change: thread titles like "Designer: <task>" need no special handling in the sidebar.
