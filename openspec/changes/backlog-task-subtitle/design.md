# Design

## Context

The lifecycle plugin names threads through `sessionName()` in `plugins/lifecycle/src/roles.ts`: leads as `[Stage] task`, workers as `<Role label>: task`. The sidebar already parses the lead format in `apps/desktop/src/features/threads/stage-title.ts` to draw the stage badge. Task state lives in `.pi/task/state.json` (`src/state.ts`). Worker threads run in the same worktree as their lead, so they can read the same state file.

## Goals / Non-Goals

**Goals:**

- Carry the backlog task ID in the thread title, so it reaches the sidebar with no new data path through pi-sdk-driver, main or preload.
- Show it in the sidebar on its own line, so the title keeps its width.

**Non-Goals:**

- Changing the chat header. It shows the raw title, which then contains the ID.
- Renaming workers started before the ID was recorded.
- Checking that the ID exists in the backlog. The format check is enough to keep titles parseable.

## Decisions

1. **The ID travels in the title, not in session metadata.** Title format: lead `[Stage] <ID>: <task>`, worker `<Role label>: <ID>: <task>`. This is the same approach the stage badge uses. The alternative, a separate session field, would need new plumbing through pi-sdk-driver and the IPC boundary, against the rule to keep the driver thin.
2. **Task state gets `backlogTask?: string`.** `readState` accepts it only when it is a string. `set_stage` gets `backlog_task`. It is validated against `/^[A-Za-z]+-\d+(\.\d+)*$/`, upper-cased, and merged into the next state the same way `task_name` is. An invalid value returns a refusal before anything is written. Because `transitionError` allows staying in the current stage, the lead can attach the ID at any point with `set_stage` on the current stage, which runs no gate.
3. **Naming stays in one function.** `sessionName(role, task, stage?, backlogTask?)` inserts `<ID>: ` before the task for both formats. `nameLead` passes `state.backlogTask`. The worker naming in the `input` handler passes `readState(place.checkout.root)?.backlogTask`.
4. **The sidebar parser is extended rather than duplicated.** `splitStageTitle` returns `{ stage?, backlogTask?, title }`. After removing the stage tag, it matches `^(?:([^:]+): )?([A-Z][A-Z0-9]*-\d+(?:\.\d+)*): (.+)$` and rebuilds the title as `<Label>: <rest>` or `<rest>`. It only matches upper case, because the plugin always writes upper case. That makes ordinary prose less likely to be mistaken for an ID.
5. **Subtitle markup.** Inside `.session-row__body`, below `.session-row__title-line`, a `<span className="session-row__backlog-task">` holds the ID. It is styled like `.session-row__context` (11px, muted). The title's `title` attribute becomes the raw title whenever a stage or an ID was parsed.
6. **Testing the plugin wiring.** `test/backlog-task.test.ts` loads `extensions/lifecycle.ts` with a stub `ExtensionAPI`. The stub records `registerTool`, `on`, `setSessionName`, `getSessionName`, `appendEntry` and `setModel`. A spike confirmed the extension loads under node 26 this way and registers `set_stage` plus the `session_start`, `input` and `before_agent_start` handlers. The test creates a temporary git repository with `openspec/config.yaml` and a linked worktree, so `locate()` treats it as an active task worktree.

## Risks / Trade-offs

- A user-chosen title such as "Note: ABC-1: x" would be shown with a subtitle. -> Acceptable. Only titles shaped exactly like the lifecycle format match.
- Rows with an ID are taller, so fewer threads fit. -> Only linked threads grow, and the user chose this over a chip.
- Other places that show raw titles (chat header, aria labels) show the ID prefix. -> They already show the `[Stage]` prefix, so this is consistent.
