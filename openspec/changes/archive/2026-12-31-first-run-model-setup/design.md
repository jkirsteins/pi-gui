## Context

See `proposal.md` for the problem. Facts about today's code (`origin/jk`):

- Pi saves the default provider, model and effort in its `settings.json`. It has no field for a billing type.
- A thread's billing type is stored per provider. A new thread gets one only when `createSession` receives both `initialModel` and `billing`. Otherwise the driver applies the default rule at the first send, and the plan wins.
- New thread, the phone, child threads, scheduled tasks and `createSession` start on the default in two ways: with `newThreadDefaults(runtime)`, or with `buildCreateSessionOptions`, which returns `undefined` when model settings are shared by all projects.
- `scripts/check-client-core-owner.mjs` counts decisions and React state in each file under `apps/desktop/src` and fails when a count changes. `apps/desktop/AGENTS.md` says not to raise a count. `App.tsx` is at its limit of 1440 lines.

## Goals / Non-Goals

**Goals:** one setup panel on New thread, one default model with a billing type, one default effort.

**Non-Goals:** a default per maker, extra usage, other providers in the panel, TASK-180's checks, new sign-in or key storage, a change to the role table.

## Decisions

### 1. pi-gui saves the billing type next to the model it belongs to

`ui-state.json` gets `defaultModelBilling`: records of `{ provider, modelId, billing }`, one for each settings owner and model. The owner is `"app"` for settings shared by all projects, or the settings owner's workspace id for per-project settings, with `"app"` as the fallback.

- The entry of the current default model counts. pi-gui and pi save two files, so there is always a moment when one is new and the other old. With one entry per model, each model that pi can name in that moment has its own billing type. A default changed outside pi-gui gets the billing type last saved with that model, or the normal rule when there is none.
- `setDefaultModel` takes an optional `billing`. It writes the entry to disk before the driver call. When the write fails, the entry goes back, the error shows and the driver is not called. When the driver call fails, the entry goes back. Saves of the default run one after another, so a failed save cannot undo a later one. A call without `billing` removes the entry of that model.
- Main adds the value to the runtime snapshot as `settings.defaultBilling` in `serializeEffectiveRuntimeState`.

Alternative: write it to pi's `settings.json`. Pi owns that file, and command-line pi has no use for the field.

### 2. Each way to start on the default uses the saved billing type

- `newThreadDefaults` returns `billing`. The New thread controller uses it only when no model is picked.
- `buildCreateSessionOptions` returns `initialModel` and `billing` when a saved billing type counts, also with shared settings. With no saved billing type it returns what it returns today. With shared settings it reads the project file of the folder the thread runs in, because pi does the same: a new worktree does not have a file that git does not track.
- A thread with a lifecycle role and no model pick starts on its role table model, billed by the default rule, and does not get the default's billing type. The role check loads the project's runtime first when it is not loaded. If it did, the driver would refuse the first message before the lifecycle plugin can set the role model.
- `app-store-worktree.ts` spreads these options and then sets its own model. When the input names a model, it must not keep the default's `billing`: an `api` billing on `openai-codex` would stop the thread. Set `billing` from the input in that case, also when it is `undefined`.
- `phone-start.ts` sends the billing type of the picked entry in `pickerModels`, else the default's. When the default has no saved billing type, it is the one in the default's label. The label, the comparison and the start use this one value, so the driver does not choose again. Without this, the phone would show `API key` and the thread would bill to the plan. The phone sends no billing type, so the desktop remembers the options it last sent for the project and refuses a start whose model or billing type is different now.
- `threadDefault` uses `defaults.billing` for a thread with no lifecycle role. Role table models keep `defaultBillingOf`.
- `defaultBillingOf`, `modelLabel` and `shownBilling` do not change. They describe a thread with no stored billing type, which the driver bills by the default rule. A label from the saved default would be wrong there.

### 3. The setup decision is made once in main and saved

`ui-state.json` gets `modelSetup`: `"open"` or `"done"`. A pure function `nextModelSetup` in `apps/desktop/electron/application/model-setup.ts` decides from the loaded runtimes, the app-wide settings and the settings of every open project. `serializeEffectiveRuntimeState` calls it, because each way to show a runtime goes through there and brings those settings. The answer is saved for good:

- A saved value stays.
- A missing runtime, or one with no providers, leaves it undecided.
- A usable credential is `billing.plan` or `billing.api` on `anthropic`, `openai` or `openai-codex`. These flags already include a key in the environment. With one, or with a saved default model, the value is `"done"`, else `"open"`.

`"open"` is saved so that the panel stays after the first credential and after a restart in the middle of setup. `"done"` is saved also for a person who needs no setup, so that a key they remove later does not open it. Desktop state gets `modelSetupOpen`. `finishModelSetup()` saves `"done"` through `saveSetting`, which restores the old value on failure. "Skip" and "Done" both call it.

A profile from an older version has no saved value. The rule then runs once at the first start after the update.

Both new fields go in the type, the decoder and the known-field list of `app-store-persistence.ts`, with validation. A field missing there makes pi-gui refuse the whole file.

### 4. The panel is made of parts of Settings

`features/threads/model-setup-panel.tsx` shows, from top to bottom:

1. Two native `<details>` elements, "Anthropic" and "OpenAI", both closed. To open one is to choose that maker. This needs no React state.
2. In each one, `ProviderRow`: `anthropic` for Anthropic; `openai-codex` and `openai` for OpenAI. The panel passes the `openai` record with `oauthSupported: false`, because a ChatGPT sign-in there has no proven billing (TASK-470.14).
3. The default model and default effort rows of Settings > Models.
4. "Skip" and "Done". "Done" is disabled while there is no default model or the credential of its billing type is gone.

The panel shows no provider ids. New text goes through `src/i18n` as its `AGENTS.md` says.

To share the parts without raising a count, move code, do not copy it:

- `ProviderApiKeyDialog` and its state go from `settings-providers-section.tsx` to `provider-api-key-dialog.tsx`, as a hook that gives the open function and the dialog.
- The two default rows go from `settings-models-section.tsx` to `default-model-rows.tsx`.
- The handlers for sign-in, sign-out, keys, default model and effort go from `secondary-surfaces.tsx` to one hook that takes a workspace. Settings passes its workspace, and New thread passes its own.

After the moves, `--write` may lower the counts of the old files and add the new files with the counts that moved. The sum must not go up. In `new-thread-view.tsx`, choose between panel and message box without a new decision, for example with a lookup as `settings-utils.tsx` does. In `App.tsx`, fold props into an existing spread, so that it does not grow.

### 5. The default model list has one line per model and billing type

The default select uses `modelChoices` in place of `pickerModels`. Its value names provider, model and billing type. With no saved billing type it shows the one from the default rule. The held value of the pending action includes `billing`, so the pick shows at once.

## Spikes

The questions in this table were answered in a throwaway clone of the branch's base, with the real app and a local fake Anthropic server that records the credential of each request. The clone was 511 commits behind `jk`; the code facts above were read again on `jk`.

| Question | Result |
| --- | --- |
| Does New thread bill to a saved `api` default when a plan is there too, after a restart? | Yes. The first request carried `x-api-key`. |
| Does `createSession` do so? | Not at first: it sent the plan token. It did after the `buildCreateSessionOptions` change in decision 2. |
| What happens when the key is removed? | No request was sent. The notice in the spec showed. The plan was not used. |
| Does the panel replace the message box, stay after a key is saved, and stay away after "Skip" and a restart? | Yes, all three. |
| Does a saved key or only `ANTHROPIC_API_KEY` in the environment keep the panel away? | Yes, both. |
| Does `ui-state.json` accept the new fields as they are? | No. It refused the file until the fields were in the known-field list. |
| Does a pick inside a thread move the default? | No (read in pi 1.12.0): `setModel` saves the default only with `persist`, and neither pi-gui nor the lifecycle plugin passes it. |
| Does a saved `api` default stop a worker that the role table moves to another provider? | No (read in the driver, not run): the billing type is stored with its provider, and a new provider gets the default rule. |

The two checks below ran on two clones of `origin/jk` at 3bbe9bfdc: one unchanged (base) and one with the prototype. They took turns, one Playwright worker at a time. The machine has 10 cores, and other threads kept its load average high.

**Quit after "Skip" and "Done".** The app also hangs on the base. Each side did 37 timed quits: 7 on a fresh profile, 10 after "Skip", 10 after "Done" and 10 after a sent message. The base has no panel, so there the same steps ran without the button.

| | Base | Prototype |
| --- | --- | --- |
| 1-minute load average | 34 to 883 | 146 to 979 |
| Longest time from the quit call to `will-quit` | 0.5 s | 0.9 s |
| Median time to exit | 5.2 s | 7.1 s |
| Longest time to exit after "Skip" | 120 s, killed | 18 s |
| Longest time to exit after "Done" | 30 s | 68 s |
| Took more than 30 s | 2 of 37 | 6 of 37 |
| Killed at the 120 s limit | 2 of 37 | 0 of 37 |

- pi-gui's own quit work ends at `will-quit`. Each quit got there in under 1 s, so the wait is not in the panel or in the save of its mark.
- Fourteen quits that took more than 12 s were sampled. The app was the only process left in its group each time. Five samples had stacks (two on the base, three on the prototype), and in all five the main thread waited at the same place inside Electron.
- Four of the prototype's six quits over 30 s came one after another in one load peak (640 to 979), with no base run next to them. In the 9 pairs that ran back to back, the base had 1 over 30 s (killed) and the prototype 2 (34 s and 48 s).
- TASK-466 found the same wait in a bare Electron app without pi-gui code, up to 310 s. This change needs no fix for it.

**Existing tests.** The 11 spec files with a failure in an earlier run ran again on both clones. Only two tests fail because of the prototype. Both are in `new-thread-composer.spec.ts`: "refreshing after a provider becomes available auto-enables that provider's models" and "settings do not show stale enabled-model pills when no providers are connected". They failed 2 of 2 times on the prototype and passed 2 of 2 on the base. They start with no credential and look for the message box, and the panel is in its place.

| Other failures | Base | Prototype | Cause |
| --- | --- | --- | --- |
| `new-thread-process` :244 | 2 of 2 failed | 2 of 2 failed | "Archive task" does not show. Same error on both. |
| `provider-api-keys` :284 | 2 of 2 failed | 2 of 2 failed | Fails on `jk`. An extra request reaches the fake server; one prototype run timed out instead. |
| `auto-title-fallback` :106 | 1 of 1 failed | 1 of 1 failed | Two title requests, one expected. Same error on both. |
| `app-quit` :30 and :107 | 1 of 1 failed | 1 of 1 failed | The slow exit above, against a limit of 5 s. |
| `scheduled-tasks` :69 | 1 of 4 failed | 0 of 4 failed | The slow exit above, killed at 120 s. |
| `ui-state-persistence` :232 | 0 of 4 failed | 1 of 5 failed | The same. |
| `review-scopes` :102 | 0 of 4 failed | 1 of 4 failed | The same. |
| `composer-shell-commands` :209 | 0 of 4 failed | 1 of 4 failed | The same. |

`provider-settings` and `sidebar-model-mark` passed on both. The other 15 spec files passed on the first prototype, on the older base, and did not run again on `jk`. In the last four rows, the three repeats of each test all passed on both clones. For those repeats the prototype also saved the setup mark as soon as it was decided, as decision 3 says.

## Review fix round 1

Each finding was reproduced on a00617c00 and tried again with the fix in a scratch clone. "App" is the real app with the fake server; "unit" is a unit test of the real code.

| Finding | On a00617c00 | With the fix |
| --- | --- | --- |
| 1. The phone shows `API key`, the key is removed, the phone starts | Starts with `plan` (reviewer's probe) | Refused, also when repeated. A new start after the new list bills to `plan` (unit). `phone-start-live` passes on both sides. |
| 2. Two picks at once, the first fails | The second pick loses its billing type, in both modes (unit) | It keeps it. |
| 3. `ui-state.json` cannot be written | Settings shows `API key` and no error (app) | Settings shows `Plan` and an alert. A new pick works when the file can be written again. |
| 4. Only a project that is not loaded has a default | The setup opens (app) | It does not open. |
| 5. Only the root folder has another default | The request carries the plan token (app) | It carries `x-api-key`. |
| 6. A lead starts, the default's key is gone | The thread stays on Haiku with `api` and sends nothing (app) | It runs on `claude-bridge/claude-opus-5-6` with the plan. |
| 7. The default's only credential is gone | "No models available" (reviewer's probe) | The notice names the missing key (unit). |
| 8. The default's key is gone, the plan is still there | "Done" is enabled (reviewer's probe) | The rule says not ready (unit); the button was not tried in the app. |

**Common cause.** Findings 7 and 8 have one cause: a default that cannot send was treated as no default, or as a good one. Findings 2 and 3 have one cause: the save was not one step. Finding 5 is a separate wrong folder. Round 1 kept one saved billing type per settings owner; round 2 replaces that.

**Finding 6.** It is wider than reported. In a driver test the role model was refused also with the key present, and the message went out on the API key. Both rules hold after the fix: a role thread does not use the default, so the default's missing key does not stop it; every other thread, and a role thread with no role model available, still sends nothing. A change in the driver was tried first. It touched the check that guards every send, and three existing billing tests failed with it (those tests were not run without it in the clone), so the fix is in the app.

**Finding 1.** It is also on `jk`: the phone sends only provider and model, and the desktop works out the billing type at the start. This change adds one more way to meet it, a saved `API key` default next to a plan. A billing field in the protocol would need a new phone version, and old phones would still have the fault.

## Review fix round 2

Each finding was reproduced on 89b498964 and tried again with the fix in a scratch clone. "App" is the real app; "unit" is a unit test that calls the real code.

| Finding | On 89b498964 | With the fix |
| --- | --- | --- |
| 1. A start while another default is being saved | No billing type for the old default, in both settings modes (unit, the driver call is held open) | `api` for the old default, the new type for the new one, and the old state again when the save fails. |
| 2. A known project, no folder argument, no credential | No setup panel on New thread until the test gives up (app) | The panel shows. With a default only in another project that is not loaded, it stays away (app). |
| 3. A lead starts in a project whose runtime is not loaded, the default's key is gone | The thread stays on Haiku (app, after a restart; also unit) | It runs on `claude-bridge/claude-opus-5-6`. |
| 4. No saved billing type, the phone shows `API key`, a plan is added, Default is sent | Accepted with no billing type (unit) | Refused, and the new list is sent. The next start sends the billing type of its label. |

**Finding 2 depends on the project icon.** A project with no saved icon is scanned at each start, and the full refresh after the scan makes the decision. A project with a saved or hidden icon has no scan, so nothing decides. The first version of the test passed without the fix for this reason. The test must give its projects an icon.

**What each fix reads, and what happens when it is not ready:**

| State | Who reads it | Not loaded | Half saved, or changed in between |
| --- | --- | --- | --- |
| Saved billing type | `buildCreateSessionOptions` (New thread, `createSession`, child threads, scheduled tasks, agent starts) and `serializeEffectiveRuntimeState` (Settings, New thread, phone, Default in a thread) | No entry: the normal rule | Found by the model that pi's settings name, so old and new are each right. pi-gui's file is written first, so a crash between the two files is safe too. |
| Settings and providers for the setup | `refreshState`, `loadWorkspaceRuntime`, opening a thread; all through `serializeEffectiveRuntimeState` | No providers: no decision, and the next load decides | Per-project settings are read again for every open project before each call. |
| Runtime for the role check | `buildCreateSessionOptions` and `createThreadSession` | It is loaded first. Threads without a role do not load it. | `ensureRuntimeLoaded` reads again when the configuration changes during the load. |
| Options the phone was shown | `handlePhoneStart` | Refused for a phone that shows options; the list is sent | Compared by provider, model and the billing type in the label. A project that was not loaded when the list was sent differs too, so the start is refused. |

## Risks / Trade-offs

- [Existing tests that start with no credential now meet the panel] -> They press "Skip" through one shared test helper. No test switch in product code.
- [With a saved billing type, a thread starts with an explicit model. Pi then no longer falls back to another model when the default has no credential] -> This is what the user confirmed: say so and do not switch.
- [An older pi-gui refuses a `ui-state.json` with new fields] -> The same is true of every new field today. Not changed here.
- [The New thread screen shows the default, not the role model. With the default's key gone it shows the notice and blocks Start, also for a lifecycle thread] -> The user picks a model or adds the key. Starts from a thread, and child threads, use the role model.
- [A phone form that is open while the desktop restarts must start twice] -> The first start is refused and sends the new list. The desktop does not know what the form shows. Phones from before protocol version 6 show no billing type and are not refused.
- [A thread that starts in the same moment as the very first pick of a billing type can still start on the normal rule] -> The thread shows and uses the same billing type. Only the moment decides which one it gets.
- [The role check needs the Claude Code sign-in check of the app start to be finished] -> An agent start before that finds no role model and uses the default. With the default's key gone it sends nothing and names the key.
- [After "Skip", a user has no model] -> The existing "No models available" notice points to Settings.

## Review bar

What the checks prove:

- The panel test drives the real app from an empty profile to a sent request, and reads the credential on the fake server. The model and effort come from the app state.
- The billing tests read the credential that was sent, not a label. A plan and a key are both present, so the wrong one would be seen.
- The skip test restarts the real app on the same profile.
- The unit tests cover the setup rule for each credential, the billing type of a phone start, and Default in a running thread.
- The tests of review fix round 1 fail on a00617c00, and those of round 2 fail on 89b498964. They are not scenario checks, so the gate does not run them. Fork CI runs `pnpm check`, which covers the tests in `tests/unit` only; the tests in `tests/core` run only locally.

What they leave out, and a reviewer must read or try:

- A real plan sign-in. OAuth cannot run in a test. The panel uses the existing sign-in call.
- Child threads and scheduled tasks have no test of their own. They use the same `buildCreateSessionOptions` as `createSession`. Read that a child thread passes its brief there; its role model is tested only as a unit.
- The refusal on a real phone.
- Settings per project (`per-repo`), except the save and the setup rule, and a default changed outside pi-gui.
- A restart in the middle of setup, and a failed save of "Skip".
- How the panel looks. The pull request needs screenshots of it closed, with both makers open, and in a narrow window.
