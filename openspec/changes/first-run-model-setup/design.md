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

`ui-state.json` gets `defaultModelBilling`: a record of `{ provider, modelId, billing }`. The key is `"app"` for settings shared by all projects, or the settings owner's workspace id for per-project settings, with `"app"` as the fallback.

- The entry counts only when its provider and model equal the current default. A default changed outside pi-gui then gets the normal rule, not a stale billing type.
- `setDefaultModel` takes an optional `billing`. It sets the entry before the driver call, so the state it sends has both, and puts the old entry back when the call fails. A call without `billing` removes the entry.
- Main adds the value to the runtime snapshot as `settings.defaultBilling` in `serializeEffectiveRuntimeState`.

Alternative: write it to pi's `settings.json`. Pi owns that file, and command-line pi has no use for the field.

### 2. Each way to start on the default uses the saved billing type

- `newThreadDefaults` returns `billing`. The New thread controller uses it only when no model is picked.
- `buildCreateSessionOptions` returns `initialModel` and `billing` when a saved billing type counts, also with shared settings. With no saved billing type it returns what it returns today.
- `app-store-worktree.ts` spreads these options and then sets its own model. When the input names a model, it must not keep the default's `billing`: an `api` billing on `openai-codex` would stop the thread. Set `billing` from the input in that case, also when it is `undefined`.
- `phone-start.ts` sends the billing type of the picked entry in `pickerModels`, else the default's. Without this, the phone would show `API key` and the thread would bill to the plan.
- `threadDefault` uses `defaults.billing` for a thread with no lifecycle role. Role table models keep `defaultBillingOf`.
- `defaultBillingOf`, `modelLabel` and `shownBilling` do not change. They describe a thread with no stored billing type, which the driver bills by the default rule. A label from the saved default would be wrong there.

### 3. The setup decision is made once in main and saved

`ui-state.json` gets `modelSetup`: `"open"` or `"done"`. A pure function `nextModelSetup(saved, runtime)` in `apps/desktop/electron/application/model-setup.ts` decides, and `refreshState` calls it:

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
4. "Skip" and "Done". "Done" is disabled while `newThreadDefaults` has no model.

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

## Risks / Trade-offs

- [Existing tests that start with no credential now meet the panel] -> They press "Skip" through one shared test helper. No test switch in product code.
- [With a saved billing type, a thread starts with an explicit model. Pi then no longer falls back to another model when the default has no credential] -> This is what the user confirmed: say so and do not switch.
- [An older pi-gui refuses a `ui-state.json` with new fields] -> The same is true of every new field today. Not changed here.
- [After "Skip", a user has no model] -> The existing "No models available" notice points to Settings.

## Review bar

What the checks prove:

- The panel test drives the real app from an empty profile to a sent request, and reads the credential on the fake server. The model and effort come from the app state.
- The billing tests read the credential that was sent, not a label. A plan and a key are both present, so the wrong one would be seen.
- The skip test restarts the real app on the same profile.
- The unit tests cover the setup rule for each credential, the billing type of a phone start, and Default in a running thread.

What they leave out, and a reviewer must read or try:

- A real plan sign-in. OAuth cannot run in a test. The panel uses the existing sign-in call.
- Child threads and scheduled tasks have no test of their own. They use the same `buildCreateSessionOptions` as `createSession`.
- Settings per project (`per-repo`) and a default changed outside pi-gui.
- A restart in the middle of setup, and a failed save of "Skip".
- How the panel looks. The pull request needs screenshots of it closed, with both makers open, and in a narrow window.
