## Context

`threadIndicator()` in `apps/desktop/src/features/threads/thread-groups.ts` picks one status mark per sidebar row. A row shows "slot" or "paused" only for its own `session.turnWait` (`"slot" | "load"`, from `apps/desktop/contracts/desktop-state.ts`). `anyNested()` already walks every depth of `thread.children`, and a nested run and a nested question already roll up with it. A nested `turnWait` does not. `sidebar.tsx` (around line 2021) renders the slot and paused marks with the tooltips `t("turnSlots.waitingForSlot")` and `t("turnSlots.pausedHighLoad")`.

## Goals / Non-Goals

Goals: an idle parent row shows that a thread under it waits at the turn gate, with a tooltip that names a child.

Non-goals: Agent turns settings, the turn gate, the thread header chip, `folderActivity()`, a quick resume control on the parent.

## Decisions

### 1. Indicator logic

In `threadIndicator()`, after the nested run line and before the own failure line, add:

```ts
if (anyNested(thread, (entry) => entry.session.turnWait === "load")) return "paused";
if (anyNested(thread, (entry) => Boolean(entry.session.turnWait))) return "slot";
```

The indicator values stay "slot" and "paused", so `data-sidebar-indicator`, the CSS classes and the mark look stay the same. Update the doc comment above `threadIndicator()` to list "nested turn-gate wait" after "nested run". `children` already leaves out archived and pinned children, so they do not roll up, as for a nested run.

### 2. Tooltip

In `sidebar.tsx`, the slot and paused marks pick their `title` from the row's own wait. When `thread.session.turnWait` is set, keep the current keys. When it is not set, the mark came from a nested thread, so use the new keys:

- `"turnSlots.childWaitingForSlot": "A child thread is waiting for a free slot"`
- `"turnSlots.childPausedHighLoad": "A child thread is paused - high load"`

Add both keys to `apps/desktop/src/i18n/messages/en.ts` next to the existing `turnSlots` keys. `zh-CN.ts` is partial on purpose and falls back to English, so it needs no change.

## Spikes

- Ran `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "status mark priority with nested threads"`: passes in this worktree after `pnpm install --frozen-lockfile`. The new unit test goes in the same file and reuses `indicatorsFor`, `session` and `link`.
- Ran the existing e2e `turn-gate.spec.ts -g "a child started over the limit waits visibly and starts when a slot frees"` with the same command prefix as the new scenario. The new e2e test reuses its setup: `startRig` with `{ settings: { cap: 1 } }`, `held()` replies, `create_child_thread` through `tool()`, `turnWaitOf`, `sidebarRow` and `expandChildren`. First run: the sidebar slot checks passed, then the test failed at line 269 (the follow-up "Follow-up 9Z" count), which the new test does not use. Second run: passed in 6.6s. So the command runs, the slot setup is reliable, and the existing test has a follow-up flake outside this change.

- Ran the existing e2e `turn-gate.spec.ts -g "a busy machine pauses a scheduled run and a reviewer, then resumes them"`. The new paused test reuses its setup: `{ settings: { loadPauseEnabled: true } }`, `feedLoad()` (the `feedTurnLoad` test hook) and a "Role: reviewer" brief, which waits for load while an ordinary brief does not. Result: passed in 6.5s.

## Review bar

The scenario checks prove: which mark a row shows for every own and nested turn-gate wait combination named in the unit scenario, that the parent row on the real Electron sidebar shows the slot mark and the paused mark, each with its child tooltip on the mark itself and with the mark receiving the pointer at its center, while its child waits, and that each mark clears when the child runs. They do not prove the mark's look, or that the system draws the native tooltip after the hover delay; the hit test at the mark's center stands in for the hover. These are accepted risks.
