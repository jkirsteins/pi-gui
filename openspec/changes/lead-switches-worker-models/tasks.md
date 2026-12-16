# Tasks

Names, file paths, texts and the order of checks follow design.md "Decisions". Scenario checks run with `node plugins/lifecycle/bin/check.mjs <test file> "<test name>"` from the worktree root.

## 1. Record files

- [x] 1.1 Add `plugins/lifecycle/src/model-switch.ts` with `ModelRef`, `PendingSwitch`, `parseModelRef`, `readPendingSwitch`, `writePendingSwitch`, `clearPendingSwitch`, `readWorkerModel` and `writeWorkerModel`, exactly as design.md "Files" says. Paths: `join(taskDir(root), "model-switches", `${sessionId}.json`)` and `join(taskDir(root), "worker-models", `${sessionId}.json`)`. Writes call `mkdirSync(..., { recursive: true })` and `keepOutOfGit(root)` first. `clearPendingSwitch` uses `rmSync(path, { force: true })`.

## 2. Tests first

- [x] 2.1 Write `plugins/lifecycle/test/lifecycle-worker-model.test.ts`. Build a local fake at the top of the file, modelled on `start()` in `lifecycle-model-fallback.test.ts`:
  - `project()`: a git repository with a task worktree that has `openspec/config.yaml`, and `writeState(root, { stage: "design", taskName: "Ship it" })`. Returns `root`.
  - `thread(root, opts)` with `opts`: `sessionId`, `role` (`"lead" | "designer" | "implementer" | "reviewer" | "babysitter" | "helper"`), `task` (default "Ship it"), `effort` (default "high"), `model` (default `openai-codex/gpt-6.2-sol`), `hasUI` (default true), `confirm` (default true), `unknown` and `signedOut` (lists of `provider/id`), `refused` (models whose `setModel` returns false). It loads `lifecycle(fakePi)` once and runs every `session_start` handler. `getEntries()` returns one `lifecycle-role` custom entry: `{ kind: "helper" }` for a helper, else `{ kind: "role", role, task, effort }`. `getFlag("pi-gui-parent-session")` returns `"lead-session"` for a helper and `undefined` otherwise. `pi.setModel(model)` records `provider/id` in `modelsSet` and returns false for `refused`; on true it changes the current model that `ctx.model` returns. `pi.getThinkingLevel()` returns the current level (starting at `effort`); `pi.setThinkingLevel(level)` records it in `levelsSet` and sets it. `appendEntry` records in `saved`, `setSessionName` records in `names`, `sendMessage` records in `messages`. `ctx.modelRegistry.find(provider, id)` returns `undefined` for `unknown`, else `{ provider, id }`; `ctx.modelRegistry.hasConfiguredAuth(model)` returns false for `signedOut`. `ctx.ui.confirm(title, message)` records `{ title, message }` in `cards` and returns `opts.confirm`. `ctx.ui.setStatus` and `ctx.ui.select` do nothing.
  - The returned object has `call(name, params)` (runs the tool with `ctx`, returns its text), `run(text)` (runs every `before_agent_start` handler with `{ systemPrompt: "", messageType: "custom", message: { role: "custom", customType: "pi-gui.thread-message", content: text } }`), `selectModel(model)` (runs every `model_select` handler with `{ type: "model_select", model: { provider, id }, previousModel: undefined, source: "set" }`), and the lists `cards`, `messages`, `modelsSet`, `levelsSet`, `saved`, `names`.
  - Write the workers with `writeWorkers(root, ...)` and read results with the `model-switch.ts` functions.

  Write the seven tests named in `specs/worker-model-switch/spec.md`, each checking every item in its scenario's THEN. For "a confirmed switch at any stage ...", loop over `discuss`, `design`, `build`, `pr`, `review` and `monitor`, writing that stage with `writeState` before each call. For the reviewer's recorded model in the first two tests, create the record by running a reviewer thread (`run`, then `selectModel` where the scenario says so), not by writing the file. Verify all seven fail before section 3 and 4 exist.

## 3. The tool

- [x] 3.1 Register `switch_worker_model` in `plugins/lifecycle/extensions/lifecycle.ts` right after `switch_task_kind`. Description: "Ask the user to switch one of your worker threads (designer, implementer, reviewer or babysitter) to another model, at any stage, with a reason. Shows a confirm card with the worker, its current model, the proposed model and the reason. Only the user's yes switches it; the worker runs on the new model from its next run and keeps its role, task and effort. Only the task lead may call it." Parameter descriptions: `worker` "The worker's role.", `model` "The model to switch to, as provider/model-id, for example claude-bridge/claude-opus-5-5.", `reason` "Why the worker should switch, shown to the user." Implement the checks, card and results in the order and with the texts of design.md "The tool, in the lead's process". Verify "an unknown or signed-out model is refused before any card", "a switch without a reason, by a non-lead, for a thread that is not one of the lead's workers, or without a UI is refused without a card", "a declined or closed card leaves the worker's model unchanged" (its lead part) and "a confirmed switch at any stage shows the worker, both models and the reason, and waits for the worker's next run" pass.

## 4. The worker side

- [x] 4.1 In `before_agent_start`, add the apply step and the record step of design.md "The apply step, in the worker's process", right after the existing `assignRole` call for thread messages. Use `ctx.sessionManager.getSessionId()` as the session id.
- [x] 4.2 Add `pi.on("model_select", ...)`, which records `event.model` with `writeWorkerModel` when `place` (use `place ??= await locate(ctx)`) is active and the assignment is a role other than lead.
- [x] 4.3 Verify all seven tests in `lifecycle-worker-model.test.ts` pass, and that `node --test plugins/lifecycle/test/lifecycle-model-fallback.test.ts plugins/lifecycle/test/lifecycle-role-recovery.test.ts plugins/lifecycle/test/lifecycle-switch-task-kind.test.ts plugins/lifecycle/test/lifecycle-helpers.test.ts` still passes.

## 5. Prompts

- [x] 5.1 Change `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/reviewer.md` as design.md "Prompts" says.
- [x] 5.2 In `plugins/lifecycle/test/prompts.test.ts`, replace the test "a review on the fallback model is reported to the lead and the user" with "a review on a model other than the reviewer's usual one is reported to the lead and the user". It checks that `reviewer.md` matches `/If your thread says you run on a model other than your usual one[^\n]*fallback[^\n]*switched[^\n]*name the model you ran on in the report/` and that `lead.md` matches `/^- If the reviewer's report says it ran on a model other than its usual one, tell the user which model the review ran on/m`. Add "the lead may switch a worker's model with a reason and names each switch in the merge recap": the `## Worker models` section of `lead.md` (text from that heading to the next `## `) mentions `switch_worker_model`, `reason`, a card, "next run", and `summary` together with "merge card", and matches `/Tell the user in this thread which worker[^\n]*from which model to which and why/`. Verify both pass and the rest of `prompts.test.ts` still passes.

## 6. Integration

- [x] 6.1 Run `pnpm --dir plugins/lifecycle test` (the whole plugin suite) and verify it passes.
- [x] 6.2 Run `openspec validate lead-switches-worker-models --strict` and verify it passes.
