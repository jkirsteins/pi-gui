## Context

`plugins/lifecycle/extensions/lifecycle.ts`, function `assignRole`, gives a thread its role from the message it receives. For a briefed worker it calls `resolveRole(brief.role, roleTable, brief.effort)`, then `pi.setModel` and `pi.setThinkingLevel`. For a lead (the `next.kind === "role"` branch with no brief) it only writes the task state. The comment says "Its model is the user's choice." So the table's `lead` entry never takes effect.

A lead is assigned in three places, all through `assignRole`:

- the `input` handler: the first user message of a thread the user started from the New thread composer;
- the `before_agent_start` handler: the first `pi-gui.thread-message` run of a thread that has `pi-gui-workflow-lead` (epic workflow subtask) or `pi-gui-started-by` (`start_thread`) set;
- `afterSetup`: a thread whose lifecycle was just set up.

The New thread composer (`apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`) keeps `provider`, `modelId` and `thinkingLevel` state. Each is `undefined` until the user picks a value. It sends resolved values (pick, else the settings default) in `StartThreadInput`. The main process gets only the resolved values, so it cannot tell a pick from a default.

The composer already sends one app-owned flag, `pi-gui-task-kind`, inside `extensionFlags`. The main process (`resolveExtensionFlags` in `apps/desktop/electron/workspace/extension-flags.ts`) passes a flag to pi when an enabled extension registered it with the same type. It never remembers an app-owned flag (prefix `pi-gui-`) as a workspace default.

The user decided the rule (see brief): each picker is judged on its own; a touched picker wins; an untouched one takes the table; default settings are not a choice; workflow and `start_thread` leads always take the table; later in-thread changes are left alone; threads outside the lifecycle keep app defaults.

## Goals / Non-Goals

**Goals:** the acceptance criteria of TASK-423.7 and the rule above.

**Non-Goals:** worker roles, the role table's values, the workflow thread's own effort (TASK-423.2), per-role overrides in Settings (TASK-181), and any change in the main process.

## Decisions

### 1. The plugin applies the table; the app only marks picks

The plugin owns the role table, so the plugin sets the lead's model and effort, at role assignment, like it does for workers. The app passes only facts the plugin cannot know: which composer pickers the user touched. This keeps the table single-sourced and needs no new IPC and no main-process change.

Rejected: the main process reads `roles.json` and passes the values to `createSession`. That duplicates the table outside the plugin, and the main process would also need to know whether the thread will be a lead, which only the plugin decides.

### 2. Two app-owned flags

- `pi-gui-model-picked`: `true` when the user picked a model in the composer.
- `pi-gui-effort-picked`: a string that holds the effort the user picked in the composer. It carries the value, not a mark, because pi lowers an effort the starting model cannot use at thread creation (for example High to Off on a model without reasoning). Reading the thread's effort would then lose the pick (Spike 5).

Add both names to `apps/desktop/contracts/extension-flags.ts`:

```ts
/** Set to true by New thread when the user picked a model there. */
export const MODEL_PICKED_FLAG = "pi-gui-model-picked";
/** Set by New thread to the effort the user picked there. */
export const EFFORT_PICKED_FLAG = "pi-gui-effort-picked";
```

In `plugins/lifecycle/extensions/lifecycle.ts`, next to `TASK_KIND_FLAG`, add `const MODEL_PICKED_FLAG = "pi-gui-model-picked";` and `const EFFORT_PICKED_FLAG = "pi-gui-effort-picked";`. In `lifecycle()`, register `MODEL_PICKED_FLAG` with `type: "boolean"` and `EFFORT_PICKED_FLAG` with `type: "string"`. The model flag counts as on only when `pi.getFlag(name) === true`. The effort flag counts only when its value is one of `EFFORTS` from `src/roles.ts`.

Because they are app-owned and the lifecycle registers them, `resolveExtensionFlags` passes them to pi and never remembers them (Spike 1). Workflow and `start_thread` starts never set them, so those leads always get the table values.

### 3. The composer builds the flags with a pure helper

New file `apps/desktop/src/features/threads/picker-flags.ts`:

```ts
import type { ExtensionFlagValues } from "@pi-gui/session-driver";
import { EFFORT_PICKED_FLAG, MODEL_PICKED_FLAG } from "../../../contracts/extension-flags";

/** Marks the New thread pickers the user touched; a value from the default settings is not a pick. */
export function pickerFlags(picked: {
  readonly modelId: string | undefined;
  readonly thinkingLevel: string | undefined;
}): ExtensionFlagValues {
  return {
    ...(picked.modelId !== undefined ? { [MODEL_PICKED_FLAG]: true } : {}),
    ...(picked.thinkingLevel !== undefined ? { [EFFORT_PICKED_FLAG]: picked.thinkingLevel } : {}),
  };
}
```

In `use-new-thread-controller.tsx`, in the start callback, the `flags` object becomes the current value merged with `pickerFlags({ modelId, thinkingLevel })` (the raw state, not the resolved values):

```ts
const flags = {
  ...(taskKindChoiceShown && taskKind === "plan"
    ? { ...extensionFlags, [TASK_KIND_FLAG]: "plan" }
    : extensionFlags),
  ...pickerFlags({ modelId, thinkingLevel }),
};
```

Add `modelId` and `thinkingLevel` to the callback's dependency list if they are not there yet. Nothing else in the hook changes.

### 4. The lead branch of `assignRole` sets the model and effort

Add one function inside `lifecycle()`:

```ts
/** Sets the table's lead model and effort, except for what the user picked in New thread. */
async function applyLeadModel(ctx: ExtensionContext): Promise<void>;
```

Steps, in this order:

1. `const target = resolveRole("lead", roleTable);`
2. `const modelPicked = pi.getFlag(MODEL_PICKED_FLAG) === true;`
3. `const picked = pi.getFlag(EFFORT_PICKED_FLAG);` and `const effort = (EFFORTS as readonly unknown[]).includes(picked) ? picked : target.effort;`
4. If `!modelPicked`: find the model with `ctx.modelRegistry.find(target.provider, target.modelId)`. If it is found, call `await pi.setModel(model)`. If it is not found, or `setModel` returns `false`, send one message and go on:
   ```ts
   pi.sendMessage({
     customType: "lifecycle-model-fallback",
     content: `The lead runs on ${current} because ${primary} is not available (no sign-in or unknown model). To use ${primary}, sign in with /login ${target.provider} and start a new thread.`,
     display: true,
   });
   ```
   where `primary` is `${target.provider}/${target.modelId}` and `current` is `${ctx.model.provider}/${ctx.model.id}` when `ctx.model` is set, else `"the thread's model"`.
5. `pi.setThinkingLevel(effort as never);` This runs in every case and comes last, because pi's `setModel` resets the effort to the default effort setting (Spike 2). It sets the picked effort, or the table effort when none was picked.

Call it in the existing lead branch of `assignRole`, after the task state is written and before `remember(next)`:

```ts
if (next.kind === "role") {
  if (!readState(p.checkout.root)) writeState(...);   // unchanged
  await applyLeadModel(ctx);
}
remember(next);
```

Replace the comment "Its model is the user's choice." with "It runs on the table's lead model and effort, except for what the user picked in New thread."

Why this covers every rule:

- `assignRole` returns early when the place is not active (no task worktree, or no OpenSpec), so threads outside the lifecycle are untouched.
- `assignRole` returns early for a thread that already has a role, also after a restart (the saved `lifecycle-role` entry is restored). So the values are set once and later user changes are left alone.
- A child thread never reaches the lead branch (it becomes a helper or is blocked), so helpers are unchanged.

TASK-423.2 can reuse `applyLeadModel` or the same pattern (read flags, set the model, set the effort last).

### 5. A missing lead model does not block the lead

A worker whose model cannot be set is blocked, because a worker on the wrong model breaks the cost rule. A lead is the user's own thread. Blocking it would leave the user with a thread that does nothing until they sign in. So the lead keeps the thread's model, leads, and the message tells the user how to get the table model. The lead table entry has no `fallback`, so no fallback model is tried.

"Not available" means only that `ctx.modelRegistry.find` returns nothing or `pi.setModel` returns `false`. A signed-out Claude Code is not detected: pi still sets the bridge model, so the lead runs on it, as workers do. Signing in to Claude Code is up to the user (decided by the user in review round 1).

### 6. Tests

New file `plugins/lifecycle/test/lifecycle-lead-model.test.ts`. Build its own fixture like `lifecycle-model-fallback.test.ts`: a git repo with `openspec/config.yaml` committed, a task worktree from `git worktree add`, a fake `pi` and a fake `ctx`. The fake `pi`:

- `registerFlag(name, options)` records `{ name, type: options.type }`;
- `getFlag(name)` returns the test's flag values;
- `setThinkingLevel(l)` records the call and sets `level = l`;
- `setModel(model)` records `provider/id`, returns `false` when the test refuses that model, and otherwise sets `level = "high"` (to act like pi's reset to a `high` default effort setting) and returns `true`;
- `sendMessage`, `appendEntry` (records saved role entries), `setSessionName`, `getSessionName`, `registerTool`, `registerMcpServer`, `unregisterMcpServer`, `events` as in `lifecycle-model-fallback.test.ts`.

The fake `ctx` has `cwd`, `hasUI: false`, `model: { provider: "p", id: "m" }`, `sessionManager` (entries: the first user message, plus a saved `lifecycle-role` lead entry for the restart case), and `modelRegistry.find` that returns `undefined` for unknown models. Drive the `input` handler for composer threads and the `before_agent_start` handler with `{ messageType: "custom", message: { role: "custom", customType: "pi-gui.thread-message", content } }` for workflow and `start_thread` threads. Assert on the recorded calls, the final `level`, the last saved role entry, and displayed messages. The "outside the lifecycle" test uses a second fixture without `openspec/config.yaml` and a `ctx.cwd` set to the primary checkout.

The tests and their names are in the scenarios. Use those names exactly.

New file `apps/desktop/tests/unit/picker-flags.spec.ts` with the test `only the pickers the user touched are marked`, calling `pickerFlags` with the four cases of its scenario.

Existing fake `pi` objects that lack `setModel`, `getThinkingLevel` or `setThinkingLevel` now fail when a thread becomes the lead. Add no-op stubs (`setModel: async () => true`, `getThinkingLevel: () => "medium"`, `setThinkingLevel: () => {}`) to `plugins/lifecycle/test/support/harness.ts` and to any other test fake that the full plugin suite shows failing for this reason. Do not change what those tests assert.

## Spikes

1. **Picked flags pass the main process and are not remembered.** In `/tmp/spike-423-7/`, a copy of `resolveExtensionFlags` (with its contracts import pointed at a copy) was run with node 26 type stripping. With a runtime whose enabled extension registers `pi-gui-model-picked` as `boolean` and `pi-gui-effort-picked` as `string`, the input `{ "pi-gui-effort-picked": "high", "pi-gui-model-picked": true }` gave `applied` with both values and `chosen` `{}`. (The first run used two booleans, with the same result.) With no extension registering them, `applied` was `{}`. So the plugin must register the flags, and no main-process change is needed. The existing unit test `app-owned flags reach pi but are never remembered as workspace defaults` already covers this rule, so this change adds no scenario for it.
2. **pi's `setModel` resets the effort.** In `/tmp/spike-423-7/pi.mjs`, a real `createAgentSession` (from `@earendil-works/pi-coding-agent` in the primary checkout) with a custom provider, settings `defaultThinkingLevel: "high"`, and session `thinkingLevel: "low"` printed `start spike/a low`, then after `session.setModel(model b)` printed `after setModel b high`. The source agrees: `setModel` calls `_getThinkingLevelForModelSwitch`, which returns the per-model or default effort setting. So the plugin sets the effort last (Decision 4, step 5). The extension API's `setModel` returns `false` without calling the session when the provider has no configured auth (`agent-session.js`, the `setModel` action), which is the "refused" case.
3. **The session model is set before the plugin runs.** `packages/pi-sdk-driver/src/session-supervisor.ts` creates the session with `initialModel` and `initialThinkingLevel` before the first prompt. `assignRole` runs in the `input` or `before_agent_start` handler of the first run, so the plugin's `setModel` and `setThinkingLevel` replace the creation values for that run. Workers already rely on the same timing. The `_prepareRun` source notes that image normalisation runs after `before_agent_start` "so extension-driven model selection determines the resize profile", which confirms a model set in that handler is used for the run.
4. **Where leads are assigned and who sets flags.** `rg` over `plugins/lifecycle/extensions/lifecycle.ts` and `apps/desktop/electron/application/app-store.ts`: leads are assigned only in `assignRole` (called from `input`, `before_agent_start` and `afterSetup`). `startLead` (workflow) passes only `workflowLeadFlag`; the `start_thread` path passes only `startedByFlag` and `taskKindFlag`. Neither passes a model or effort, so their threads start on the settings defaults and carry no picked flags.
5. **pi lowers a picked effort at creation (review round 1).** The reviewer's real-pi probe started a thread on a model without reasoning, with a picked High, and with the Claude bridge loaded. pi set the effort to Off at creation. Restoring `getThinkingLevel()` after the switch to Opus then gave Low. With `pi-gui-effort-picked` set to `"high"` and the plugin setting that value last, the same probe ended on `claude-bridge/claude-opus-5-5` at `high`.

## Review bar

The scenario checks prove:

- the plugin's decision logic with a fake `pi`: which model and effort it sets for a lead in each case (untouched pickers, picked model, picked effort, workflow and `start_thread` leads, outside the lifecycle, later messages and restart, unavailable model), the picked effort after pi lowered or reset it, the message, and the flag registration;
- the composer helper's output for each combination of touched pickers.

They leave out, as accepted risk:

- the wiring in `use-new-thread-controller.tsx` (that the start callback passes the raw picker state to `pickerFlags` and merges the result into `extensionFlags`);
- the real pi runtime and the Electron app end to end, including the model and effort the thread header shows. No core-lane test is added: the core lane has no reliable `claude-bridge` provider, so a real lead could not be put on the table model there.
