## Why

Lifecycle lead threads are about 30% of Claude plan spend. The role table (`plugins/lifecycle/roles.json`) has a `lead` entry (today `claude-bridge/claude-opus-5-5` at `medium`), but nothing applies it. A lead runs on whatever model and effort its thread was created with: the New thread composer pickers, or the app's default model and "Default reasoning effort for new threads" settings. So lowering the lead to `medium` (TASK-423.1) saved nothing. This is TASK-423.7, a subtask of TASK-423 ("Cut lifecycle token cost").

## What Changes

- When a thread becomes the task lead, the lifecycle plugin sets the role table's lead model and effort, as it already does for workers.
- Each picker of the New thread composer is judged on its own. A picker the user touched keeps its value. An untouched picker takes the table value. The app's default model and default effort settings do not count as a choice.
- The composer marks a touched picker with an app-owned flag. `pi-gui-model-picked` is a boolean, `true` when the user picked a model. `pi-gui-effort-picked` is a string that holds the effort the user picked. The lifecycle plugin registers both flags. It sets the picked effort itself, so pi lowering the effort at thread creation does not lose the pick. No change in the main process: the flags travel the same way as `pi-gui-task-kind` does today.
- Leads started by an epic workflow or by `start_thread` carry no picked flags, so they always get the table model and effort.
- The model and effort are set once, when the role is assigned. A change the user makes later in the thread is left alone.
- When the table's lead model is not available (pi does not know the model, or pi refuses to set it), the lead keeps the thread's model, still leads, and shows a message that names the table model. The table effort is still applied when the effort picker was untouched.
- A signed-out Claude Code is not detected. pi still sets the bridge model, so the lead then runs on the bridge model, as workers do. Signing in to Claude Code is up to the user.
- Threads outside the lifecycle are not touched.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-models`: adds the requirement that a lead runs on the role table's lead model and effort, with the per-picker rule and the unavailable-model behaviour, and the requirement that the composer marks touched pickers.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts` (lead branch of `assignRole`, two new flags)
- `apps/desktop/contracts/extension-flags.ts` (two flag names)
- `apps/desktop/src/features/threads/picker-flags.ts` (new) and `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`
- Tests: `plugins/lifecycle/test/lifecycle-lead-model.test.ts` (new), `apps/desktop/tests/unit/picker-flags.spec.ts` (new), plus fake `pi` stubs in existing plugin test helpers.
- Out of scope: worker roles, the role table's values, the workflow thread's own effort (TASK-423.2), per-role overrides in Settings (TASK-181).
