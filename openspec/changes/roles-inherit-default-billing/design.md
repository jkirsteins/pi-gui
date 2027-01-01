## Context

A thread stores one billing type with its provider in its session file (`pi-gui-billing`). The thread's credential view shows pi only the credential of that type. Pull request #327 adds a saved billing type for the default model, and starts a role thread directly on its role model, but with the default rule's type instead of the saved one.

This design was tested on a merge of `origin/jk` (`4f1646488`) and pull request #327 (`5b16b0c34` in the scratch clone).

## What the spikes showed

All runs used the real driver, fake credentials and a local fake server. An extension called `pi.setModel` in `before_agent_start`, as the plugin does.

| Thread | Credentials | Extension sets | Result |
|---|---|---|---|
| `openai`, API key | all | `anthropic` Opus | First run on the Anthropic API key. **The next send went to the plan.** |
| `anthropic`, Extra usage | all | `openai-codex` | **Extra usage was lost**, the thread became Plan. |
| `anthropic`, Plan | all | `anthropic` Opus | Stays on Plan. |
| `openai`, API key | no Anthropic key, plan ready | `anthropic` Opus | `setModel` and `hasConfiguredAuth` give `false`. The thread stays on `openai`. |
| `openai`, API key | all | `openai-codex` | Both give `false`. |
| `openai-codex`, Plan or Extra usage | Anthropic key, no Anthropic plan | `anthropic` Opus | Both give `false`. |

- pi's checks take no billing type, but they read the thread's own credential view. So the plugin already gets the right answer for the thread's type. It needs no new API to learn that a sign-in is missing.
- With the prototype of decision 2, the first two rows stay on API key and on Extra usage in both sends, and the config names the type from the first run. The 10 tests of `thread-billing.test.mts` pass with it.
- A gate call through `ctx.modelRegistry.complete` used the thread's own credential and sent `claude-sonnet-5-6` with effort `low`. Without a credential it returned `Provider is not configured: anthropic`, which is not plain enough.
- The driver accepts a pick of `openai-codex` with billing `api`. Only the send then fails, with pi's `/login` text. Decision 3 closes this.
- `claude-opus-5-6` and `claude-sonnet-5-6` are in pi's own `anthropic` list, so roles work with the bridge switched off.

## Decisions

### 1. The app gives a role thread its billing type when it creates the thread

`buildCreateSessionOptions` in `apps/desktop/electron/application/app-store.ts` works out the inherited type: the saved type of the default model, else `defaultBillingOf` for the default's provider, else `defaultBillingOf` for the role's provider. It passes the type to `roleStartModel` in `thread-default.ts`. `roleStartModel` returns the first role model that is available and for which `missingBilling` finds nothing. With none, the thread starts on the default model with its saved type, as pull request #327 does for normal threads. That thread sends nothing when its credential is gone.

The plugin still sets the role model at the first message. It is normally the model the thread already has.

Alternative: the plugin sets the billing type. Rejected. The user wants roles to name only provider and model, and pi's `setModel` has no billing type.

### 2. The driver owns the lock

A thread is a role thread when the last `lifecycle-role` entry in its session has `kind: "role"`. The plugin writes that entry with the first message, and it survives a restart. The driver reads it next to `pi-gui-billing`. `SessionConfig` gets one new field, `lockedBilling`: the stored billing type of a role thread, also while the thread is on a provider without billing types.

- When an extension moves a role thread to `anthropic`, `openai` or `openai-codex`, `adoptSessionNameAndConfig` and `ensureSendBilling` store the locked type for the new provider, not the default rule's.
- Every pick goes through `checkModelPick`: the picker, `/model`, the command palette, the phone and Default. There a role thread refuses another type, or none. A pick on a provider with billing types that names no type takes the locked one.

A pick on the New thread screen comes before the role entry, so it is not locked.

Alternative: only hide the lines in the picker. Rejected, because the phone and a typed command would pass it. Alternative: keep the type for every thread, which is TASK-470.17. Rejected here, because normal threads must not change.

### 3. `openai-codex` on an API key is refused at the pick

`requireBillingCredential` throws `openai-codex models cannot bill to an API key.` Default for a reviewer on an API key then goes on to its fallback, Opus.

### 4. The lists filter on the locked type

`modelChoices` in `apps/desktop/contracts/model-options.ts` keeps only lines of `current.lockedBilling` when it is set. The picker, `/model`, the palette and the phone's list all use it.

### 5. Default in a role thread uses the thread's own type

`threadDefault` gets the thread's `lockedBilling` and puts it on the role's models. Without one, it uses the inherited type of decision 1.

### 6. The plugin names what is missing

A new file `plugins/lifecycle/src/billing.ts` reads the last `pi-gui-billing` entry and gives the sentence for a provider and a billing type. The plugin does not import the driver packages, so it has its own copy of the two sentences of `missingCredentialMessage`. A test compares them, so they cannot drift. The gate check asks `hasConfiguredAuth` before its call and throws that sentence. `runGateCheck` already turns an error into a failed gate.

### 7. The model button

The Rust picker view gets the billing label as a new fact, and gives `Default - <label>` when the model is on Default and has a label. The picker sends no label for an `openai` thread that is not on an API key, because no plan is claimed for it.

## Risks and trade-offs

- [The driver knows the name of a plugin's session entry] -> One constant and one small function. The lock then holds on every route and after a restart.
- [A role thread on Plan that needs Extra usage must be started again] -> The user chose this for now. The stop message still says "or pick another model or billing type". Its text stays as it is in this change.
- [Pull request #327 changes before it merges] -> The build starts only after it is merged. Task 1.1 checks the names this design uses. Until then, `openspec validate` notes that one changed requirement of `thread-billing` does not exist yet. That pull request adds it.
- [An old role thread on the Claude bridge has no stored billing type, so it is not locked until it moves to a model with one] -> TASK-470.10 moves those threads.
- [The overlap with TASK-470.17] -> This change does its part for role threads. That task can later drop the role condition.

## Review bar

The scenario checks prove which credential and model each request carries, which billing type is stored, which picks are refused, what the lists offer and what the texts say. They use fake credentials and a local fake server. The driver, desktop and plugin parts run for real in the end-to-end tests.

They leave out:

- Real Anthropic and OpenAI accounts, and how those services bill.
- The phone app's own screens. The checks cover the list the desktop sends and the refusal in the driver.
- The look of the model button, such as its width in a narrow window.
- Role threads that were started before this change.

## Size

The change has more than 12 scenarios, because a changed requirement must repeat its scenarios. Nine scenarios are new. Six more get a new expected result. The others change only a provider name or are repeated without a change.

Keep it as one change. Role threads that inherit an API key but lose it at the next send would bill the plan without a word, so the lock in the driver cannot come later. The button text could be its own change, but it is small, and the user asked for clear billing together with the inheritance.
