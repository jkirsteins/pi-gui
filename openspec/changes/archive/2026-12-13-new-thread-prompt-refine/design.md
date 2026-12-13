# Design

## Context

The new-thread surface (`apps/desktop/src/features/threads/new-thread-view.tsx`) holds the draft in React state in `useNewThreadController` (`prompt`, `setPrompt` in `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`). No session exists yet on this surface.

Two features already run a cheap model from the Electron main process through `runSmallModelPrompt` in `packages/pi-sdk-driver/src/small-model-session.ts`: thread titles and the workspace icon pick. The icon pick passes no model, so only the fallback list is used. That is the path this change reuses.

## Goals and non-goals

Goals: an opt-in Refine button on the new-thread composer, a cheap model that rewrites the draft, at most 3 open questions as cards, Undo, and the guidance in one file.

Non-goals: refining later messages, refining on Send, a model setting, repository context for the model.

## Spikes and results

All spikes ran outside the worktree, in `/tmp/refine-spike/`, against the built packages of this worktree.

1. **The small-model helper works with no selected model from plain Node.** `spike.mjs` called `runSmallModelPrompt(workspace, { systemPrompt, userPrompt, skippedLabel }, { agentDir })` with no `model`. `models.json` in a temp agent dir routed `anthropic/claude-haiku-5-5` to a local OpenAI-compatible stub, and `auth.json` held an `anthropic` key. Result: one request to `claude-haiku-5-5`, and the helper returned the stub's text unchanged, including a surrounding ```` ```json ```` fence. So the parser must strip a fence.
2. **No credentials -> `null`, no request.** Same spike with an empty `auth.json`: the helper logged `Prompt refine skipped: no usable title model (selected: none).`, returned `null`, and the stub got no request.
3. **A failed request -> empty text, no exception.** `spike-500.mjs`: the stub answered HTTP 500. The helper returned `""` and did not throw. So the refiner treats empty text as a failure, separate from `null` (no model).
4. **`QuestionCard` renders without a session.** `card/render.tsx` was bundled with esbuild and rendered with `react-dom/server`, passing a hand-built record `{ kind: "select", requestId: "refine-q-1", title, options: ["a.ts", "b.ts"] }` and an `onRespond` callback, with no provider around it. Result: the card rendered its title, one button per option, and a "Dismiss" button. Its only context use (`OpenImageContext` in `message-markdown.tsx`) has a default value. It has no free-text field today.
5. **The main process already calls the small model.** Read, not run: `apps/desktop/electron/application/app-store.ts` calls `generateThreadTitle` and `pickWorkspaceIcon` directly, with `agentDir: dirname(resolveGlobalSettingsPath())`. The e2e tests route the cheap model through the test agent dir's `models.json` (see `apps/desktop/tests/core/auto-title-fallback.spec.ts`), so no test override hook is needed.
6. **Auth is read on every call.** Read in `small-model-session.ts`: each call creates a new `ModelRuntime` from `auth.json`. A test can change `auth.json` between two refines.

## Decisions

### 1. One new driver function, reusing the small-model helper

`packages/pi-sdk-driver/src/prompt-refiner.ts` exports:

```ts
export interface PromptRefineQuestion {
  readonly question: string;
  readonly options: readonly string[];
}
export type PromptRefineResult =
  | { readonly ok: true; readonly prompt: string; readonly questions: readonly PromptRefineQuestion[] }
  | { readonly ok: false; readonly reason: "no-model" | "failed" };

export async function refinePrompt(
  workspace: WorkspaceRef,
  options: { readonly draft: string; readonly signal?: AbortSignal },
  deps: { readonly agentDir: string },
): Promise<PromptRefineResult>;
```

It calls `runSmallModelPrompt` with `systemPrompt: PROMPT_REFINE_SYSTEM_PROMPT`, `userPrompt: [PROMPT_REFINE_INSTRUCTION, "", "<user_message>", draft, "</user_message>"].join("\n")`, `skippedLabel: "Prompt refine"`, and no `model`. There is no model option, so the thread's model can never be used. `null` maps to `{ ok: false, reason: "no-model" }`. Anything the parser rejects maps to `{ ok: false, reason: "failed" }`. Export `refinePrompt` and the two types from `packages/pi-sdk-driver/src/index.ts`.

Why not pass the thread's model like titles do: the user chose the cheap list always.

### 2. The answer is JSON; parsing is strict and small

Parsing steps:

1. Trim the text. If it starts with ```` ``` ````, drop the first line and a final line that is ```` ``` ````.
2. `JSON.parse`. On error -> failure.
3. `prompt` must be a string that is not empty after trimming -> else failure. Use it trimmed.
4. `questions`: if not an array, use `[]`. Keep entries whose `question` is a non-empty string after trimming. `options` is the entry's `options` filtered to non-empty strings (trimmed), or `[]` when it is not an array. Keep the first 3 kept entries.

No cap on options in code. The guidance asks for 2 to 4.

### 3. The guidance text

`packages/pi-sdk-driver/src/prompt-refine-prompt.ts` starts with the comment `// Edit this file to tune how prompts are refined.` and exports exactly this text, one array entry per line, joined with `"\n"`:

`PROMPT_REFINE_SYSTEM_PROMPT`:

```
You improve a user's first message to a coding agent before they send it.
The coding agent is strong and can read the repository. It needs a clear request, not more words.
Rules:
- Keep the user's intent. Do not change what they asked for.
- Do not add requirements, features, steps or constraints the user did not ask for.
- Keep every file name, path, identifier, command, URL, error text and ticket ID exactly as written.
- Replace vague words only with the meaning the message already gives. Never guess a meaning.
- Keep it short. No role ("You are an expert"), no greeting, no filler.
- Use the same language as the user's message.
- Shape the prompt with these parts. Leave out a part when the message gives nothing for it.
  Goal: one or two sentences.
  Done when: short checks that follow from what the user asked.
  Scope: what to change, and what not to change, when the message says so.
  Context: other details from the message.
- When something important is truly unclear and the agent would have to guess, ask about it. Ask at most 3 questions. Give each question 2 to 4 short suggested answers. Ask nothing when the message is clear enough.
- Do not put your questions or guessed answers into the prompt.
Return only JSON, with no other text:
{"prompt": "<the improved message>", "questions": [{"question": "<question>", "options": ["<answer>", "<answer>"]}]}
Use an empty questions list when there is nothing to ask.
```

`PROMPT_REFINE_INSTRUCTION`:

```
Improve the user's message below. Follow the rules. Return only the JSON.
```

The section words Goal, Done when and Scope match the vocabulary of the lead's discuss recap (TASK-305.12). Nothing is built from that task.

### 4. Main process: one IPC call that does not change app state

- Channel `refinePrompt: "pi-gui:refine-prompt"` in `desktopIpc` in `apps/desktop/contracts/ipc.ts`.
- `PiDesktopApi.refinePrompt(workspaceId: string, draft: string): Promise<PromptRefineResult>`. The renderer-side type lives in a new `apps/desktop/contracts/prompt-refine.ts` with the same shape as decision 1 (contracts do not import the driver).
- Preload: `refinePrompt: (workspaceId, draft) => ipcRenderer.invoke(desktopIpc.refinePrompt, workspaceId, draft)`.
- `register-desktop-ipc.ts`: `ipcMain.handle(desktopIpc.refinePrompt, (event, rawWorkspaceId, rawDraft) => capabilities.refinePrompt({ workspaceId: expectNonEmptyString(rawWorkspaceId, "workspaceId"), path: requireWorkspacePath(event, rawWorkspaceId) }, expectNonEmptyString(rawDraft, "draft")))`.
- `DesktopIpcCapabilities.refinePrompt: (workspace: WorkspaceRef, draft: string) => Promise<PromptRefineResult>`, wired in `main.ts` as `refinePrompt: (workspace, draft) => store.refinePrompt(workspace, draft)`.
- A public method on the app store in `apps/desktop/electron/application/app-store.ts`, next to the `generateThreadTitle` wiring: `refinePrompt(workspace: WorkspaceRef, draft: string): Promise<PromptRefineResult> { return refinePrompt(workspace, { draft }, { agentDir: dirname(resolveGlobalSettingsPath()) }); }`. It lives there because `resolveGlobalSettingsPath` is private to that file and honours `PI_CODING_AGENT_DIR`, which the e2e tests use for their agent dir.

The method returns a result, not `DesktopAppState`, so the action-helper guard (`scripts/check-action-helper.test.mjs`) does not treat it as a state method. The workspace path is only the session's working folder. The model gets no project name and no repository content.

### 5. Renderer: a small hook owns the refine state

New `apps/desktop/src/features/threads/hooks/use-prompt-refine.ts`, used by `useNewThreadController`. Input: `api`, `workspaceId`, `prompt`, `setPrompt`, `setComposerError`. State: `undoDraft: string | undefined`, `questions: readonly PromptRefineQuestion[]`, `questionIndex: number`, `answered: number` (answers given in this refine).

- `refine()`: if `prompt.trim()` is empty, return. Run `runAction({ key: newThreadRefineKey(workspaceId), label: "Refining prompt...", run: () => api.refinePrompt(workspaceId, prompt) })`. The draft sent is remembered as `original`.
  - On `{ ok: true }`: `setUndoDraft(original)`, `setPrompt(result.prompt)`, set `questions`, `questionIndex = 0`, `answered = 0`, clear the composer error.
  - On `{ ok: false, reason: "no-model" }`: `setComposerError("Refine needs an Anthropic, OpenAI, Google or GitHub Copilot sign-in.")`. Draft untouched.
  - On `{ ok: false, reason: "failed" }` or a thrown error: `setComposerError("Refine failed. Your draft is unchanged.")`. Draft untouched.
  - After a non-success outcome, call `dismissAction(key)` so no second error UI shows, as `startThread` does.
- `answer(text)`: append to the draft with `setPrompt((current) => current + (answered === 0 ? "\n\nAnswers to open questions:\n" : "\n") + "- " + question + " -> " + text)`, then `answered += 1` and `questionIndex += 1`.
- `skip()`: `questionIndex += 1`.
- `undo()`: `setPrompt(undoDraft)`, then clear `undoDraft`, `questions`, `questionIndex`, `answered`.
- `reset()`: clear all refine state. Called from `resetSurface` and after a successful `startThread`.
- `refining`: `usePendingKeys([key]).has(key)`.
- New action key in `apps/desktop/src/app/actions/action-keys.ts`: `newThreadRefineKey = (workspaceId: string) => \`new-thread-refine:${workspaceId}\``.

The current card is `questions[questionIndex]` when it exists. It becomes a dialog record `{ kind: "select", requestId: \`prompt-refine-${questionIndex}\`, title: question, options }`. `QuestionCard`'s `onRespond` maps `{ value }` to `answer(value)` and `{ cancelled: true }` to `skip()`.

Why answers are appended with no second model call: nothing is invented, and the result is deterministic.

### 6. Renderer: buttons and card placement

- In `NewThreadComposerFooter`, inside `.composer__actions`, before the attach button:
  - When `undoDraft` is set: a `button button--ghost` named "Undo refine" that calls `undo()`.
  - Always: a `button button--secondary` with text "Refine", `aria-label="Refine prompt"`, `disabled={refining || !prompt.trim()}`, `aria-busy={refining || undefined}`, showing the existing `action-indicator__spinner` instead of the text while `refining`.
- In `NewThreadView`, the current card renders inside `.conversation.conversation--composer`, directly before `<ComposerSurface>`, the same place `composer-panel.tsx` puts `questionCard` for threads. The existing `.question-card` styles apply.

### 7. `QuestionCard` gets an optional typed answer

Add an optional prop `onAnswerText?: (text: string) => void` to `QuestionCard` in `apps/desktop/src/features/extensions/question-card.tsx`. When it is set, the card renders, after the options, a `<form className="question-card__answer">` with an `<input type="text" aria-label="Your answer" className="question-card__answer-input">` and a `button button--secondary` named "Use answer", disabled while the trimmed text is empty. Submitting calls `onAnswerText(text.trim())`. Existing callers do not pass the prop, so their cards do not change. Add minimal CSS in `apps/desktop/src/styles/main.css` next to the other `.question-card` rules: the form is a flex row with a gap, the input takes the free width.

Why not the composer for typed answers, as thread cards do: on the new-thread surface the composer holds the refined draft.

### 8. Test setup

- Driver tests (`packages/pi-sdk-driver/test/prompt-refiner.test.mts`) copy the stub-server and temp agent dir pattern of `packages/pi-sdk-driver/test/workspace-icon-picker.test.mts`. Remove provider env keys (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `COPILOT_GITHUB_TOKEN`, `GH_TOKEN`, `GITHUB_TOKEN`) for the test process, as the title tests do.
- The e2e file `apps/desktop/tests/core/prompt-refine.spec.ts` follows `auto-title-fallback.spec.ts`: `seedAgentDir(agentDir, { withOpenAiAuth: false })` (an OpenAI key would make `openai/gpt-5.4-mini` usable and reach the real API), write `auth.json` with an `anthropic` key or `{}`, write `models.json` routing `anthropic/claude-haiku-5-5` to a `startScriptedOpenAiServer` stub, launch with `scrubProviderEnv: true` and `testMode: "background"`, and open the surface with `openNewThread`. The stub's reply callback may return a promise; the busy-state test holds it until it checks the button. The workspace is `makeGitWorkspace` so both Local and Worktree can be selected.
- Card locators: `window.getByTestId("extension-dialog")` for cards, its `.question-card__title` for the title.

## Risks and tradeoffs

- A cheap model may still add things. Mitigation: strict guidance, the user sees the result before Send, and Undo is one click.
- A cheap model may break the JSON format. Then the user gets "Refine failed" and keeps the draft. No retry.
- If the user edits the draft while the model runs, the refined prompt replaces those edits. Undo restores the draft as sent. This is accepted for the MVP.
- The draft goes to a cheap model's provider that can differ from the thread's provider, only on a button press.
