## Context

Today `pickerFlags` marks the New thread pickers the user touched with two start flags: `pi-gui-model-picked` (`true`) and `pi-gui-effort-picked` (the effort). The app saves them per thread in `extensionFlagsBySession` and gives them to pi. The lifecycle plugin reads them with `pi.getFlag` when a thread becomes the lead and when an epic plan is approved. A pick in a running thread changes neither flag.

## Goals / Non-Goals

**Goals:** the user's confirmed understanding of 2026-12-29.

**Non-Goals:** sidebar changes, a Default line on the phone, settings per role (TASK-181), the lead's worker-model switch card, the role table's values.

## Decisions

### 1. The saved start flags are the record

A picker is on Default when the thread's entry in `extensionFlagsBySession` does not have its flag. The two flag names stay. A user pick sets the flag, and choosing Default removes it.

- The map is already saved, copied to a fork, removed with its thread, and sent to the renderer as `snapshot.extensionFlagsBySession`. So there is no new field and no migration, and an old thread keeps the picks its start flags recorded.
- One function `picksOf(flags)` in `contracts/extension-flags.ts` turns a thread's saved flags into `{ model: boolean; effort?: string }`. The renderer's buttons and `decisionPolicyOf` both use it, so there is one meaning of Default. A thread with no entry gives no picks.
- A fork gets its source's picks, as it gets its other flags today.
- Rejected: a new saved map. It needs its own decoder, state field, fork copy, clean-up and migration.

pi must not get the two flags any more. The plugin stops registering them, and pi reports an unregistered flag as `Unknown option`. So:

- `resolveExtensionFlags` always accepts the two names with their types (`boolean`, `string`), also when no extension registers them. Today it drops them when the lifecycle is off, and a New thread pick would then show as Default.
- A new `withoutPicks(flags)` in `contracts/extension-flags.ts` removes the two names. It is used at the three places that give flags to pi: `createSession` and `forkSession` in `app-store-worktree.ts`, and `flagsForOpening`. The saved record keeps them.

### 2. The plugin asks for the picks each time

`DecisionPolicy` (event `pi-gui:decision-policy`) gets `picks: { model: boolean; effort?: string }`. `decisionPolicyOf` in `app-store.ts` gets them from `picksOf`. `askPolicy` returns them.

- `applyLeadModel` keeps the model when `picks.model` is true. It sets `picks.effort` when that is a known effort, else the table's effort. It still sets the effort last, because pi's `setModel` resets it.
- The `propose_epic_plan` branch of `tool_result` sets `high` unless `picks.effort` is a known effort.
- With no answer, both count as Default. The answer comes from the "Thread orchestration" built-in. A lead cannot start workers without that built-in, so this state is not a working lifecycle.
- Rejected: change the flag on the live session. Spike 1 shows the plugin does not see it.

### 3. All user picks go through two functions

In `app-store-composer.ts`, `changeSessionModel` already serves the picker, the palette, the phone and `/model`. A new `changeSessionThinking` does the same for the effort, and `applySessionThinkingLevel` and the `/thinking` branch both call it. Each function records the pick through a new store function `recordPick(sessionRef, picker, value | undefined)`. It updates the map and the state, and schedules the save.

One rule holds for both pickers: a change writes its record when it succeeds, and a failed change writes nothing. The driver ends a thread's calls in the order main sent them, so the last accepted change is the last one recorded. Two small values in memory complete the rule:

- The effort asked last, while its driver call is pending. A model change right after it sends this effort. It is not the record, so nothing has to be put back when the call fails.
- A mark for a model Default that made no driver call, because there is no usable default model. It succeeds at once, before older picks end. A model pick that started before the mark does not write its record.

Rejected: a number for every change of a picker. The driver already gives the order for every change that makes a call, so only the Default without a call needs a mark.

The plugin and pi change values inside the runtime, not through these functions. So their changes never count as a pick.

### 4. Main works out the default value

New file `apps/desktop/electron/orchestration/thread-default.ts` with one pure function. It gets the thread's facts and returns the models to try, in order, and the effort.

| Thread | Model | Effort |
| --- | --- | --- |
| Lead | the table's lead model | `high` when the thread runs an epic workflow, else the table's lead effort |
| Worker | its role's model, then the role's fallback | the effort in its brief, else its role's effort |
| Any other thread | the default model setting | the default effort setting |

- A thread has a lifecycle role only when its folder passes `isTaskWorkspace`, is not Freeform, and the lifecycle built-in is on. With no parent it is the lead. With a parent, `parseBrief` reads its role from the child record's `goal`. A child without a readable brief is a helper and counts as "any other thread".
- "Runs an epic workflow" is `workflowOf(ref) !== null`. A workflow exists only after the user approved its plan.
- The values come from `plugins/lifecycle/roles.json` through `resolveRole`, so there is one table.
- Each model carries `defaultBillingOf(runtime, provider)`. Without it the driver keeps the thread's billing type when the provider stays the same, and a thread moved from `API key` to Default would go on billing to the key.
- "Any other thread" uses `newThreadDefaults`. It reads the effective settings (`getEffectiveModelRuntime`), so a worktree gets its repo's settings. With no default model there, the thread keeps its model and only the record is removed. With no default effort, main gives none, and the driver uses what pi starts a new thread on: the model's own effort setting, else `medium`.

No case costs much more than the others: all are rows of one function.

A new IPC call `setSessionDefault(workspaceId, sessionId, "model" | "effort")` goes to main's conversation owner in `app-store-composer.ts`. It makes one driver call, then removes the record. When every model is refused, the error is shown and the pick stays. The transcript line is `Model set to Default (<model name>)` or `Thinking set to Default (<effort>)`.

Each change is one driver call, so the driver's own pick order is the only queue:

- `setSessionModel(ref, selection, { fallbacks, thinkingLevel })` tries the models in order inside one pick. It goes to the next model only when one is refused before it is set. It then sets the model and the picked effort together. The picked effort is sent because the driver otherwise takes the default effort after a model without thinking levels. It returns the thread's `SessionConfig`.
- `setSessionThinkingLevel(ref, level | undefined)` returns the level it really set, which can be lower than the asked one. With no level it uses pi's start effort for the model.
- A later pick, or a message sent to an idle thread, already waits for the picks before it in the driver. Main stores what the driver returns.
- Rejected: a second queue in main. It cannot make two driver calls succeed or fail as one, and a call that never ends would block it too.

- Rejected: a hidden plugin command that sets the value. The app would still need its own path for threads with no role, and the two paths could disagree.

### 5. The pickers

`ModelSelector` gets `modelIsDefault`, `thinkingIsDefault`, `showDefaultValue`, `onSetModelDefault` and `onSetThinkingDefault`.

- On Default the button reads `Default`, the Default line is the active one, and no other line is active. So a click on the value the thread already runs on is sent, and counts as a pick. A click on the active Default line is sent too: it sets what pi-gui would use now.
- The Default line is the first line. The model list hides it while the filter has text. Its second text is the real value, only when the picker is on Default and `showDefaultValue` is set. Only the running thread's composer sets that. On New thread the line reads only `Default`, because the lifecycle may replace the value.
- On New thread, choosing Default clears `picked` or `thinkingLevel`. The start input does not change: it still sends the default settings' values, without the flags.
- New thread shows the effort picker also when no default effort is set.
- With no usable default model, the New thread button keeps `Pick a model` or `No models available`, and a start still needs a pick. There is no default to run on.
- The value held while a change is pending (`sessionModelKey`, `sessionThinkingKey`) also says whether it is Default. So the button changes at once. `use-slash-menu.tsx` holds its picks in the same form.
- Read-only threads show the same buttons, disabled, as today.

## Spikes

1. **Does a flag changed on a live session reach the plugin?** No. pi copies the flag values once, when it creates the session (`flag-spike.mts` against the installed pi SDK). A reload also carries over the old values. So the plugin asks over `pi-gui:decision-policy`, which it already asks for each call.
2. **Can main read the role table?** Yes. A module in `apps/desktop/electron` that imports `plugins/lifecycle/roles.json` and `resolveRole` passed a Playwright unit test. It returned Opus at `medium` for a lead, and GPT at `low` with the Opus fallback for a reviewer brief at `low`.
3. **Is the record there before the plugin asks at the first message?** Yes, by reading the code: `app-store-worktree.ts` calls `recordExtensionFlags` in the "session" step, before the prompt is sent.

## Risks / Trade-offs

- The button no longer names the model a thread runs on. The user chose this. The open list and `/status` show it.
- Choosing Default in a lead whose table model has no sign-in shows an error and keeps the pick.

## Review bar

The checks prove:

- the buttons, the Default line and its value on the real Electron app, on New thread and in a running thread, with one pick from the command palette;
- the New thread button when there is no default model, with a test that exists today;
- one restart check on the real Electron app with a lifecycle lead: an effort the plugin set leaves the picker on Default, picks and Default both survive, and an approved epic plan keeps a picked effort;
- the default value of each kind of thread, the fallback model, and the kept pick when every default model is refused, as a unit test with a fake driver;
- a thread saved before this change, as a unit test that reads a saved state file with the real persistence code and uses the `picksOf` function that the buttons and the plugin's answer use;
- that each other way to pick is recorded, as a unit test of main's conversation owner;
- the plugin's rule, with a fake pi and a fake answer to the policy event.

They leave out, as accepted risk: looks and layout; a real `claude-bridge` or `openai-codex` model; a real phone; the picks of a fork; how the error looks when every default model is refused; and the short time while a change is pending.

## Size

The change has 16 scenarios in its delta files, but only 6 are new, and one of those uses a test that exists today. The other 10 are in the 3 changed requirements, which must be written out in full: 6 of them change and 4 stay as they are. Keep it as one change. The Default line without the record would give a button that says `Default` after a pick, and the record without the line would give no way back.

Expected size: about 300 lines of code and 450 lines of tests.
