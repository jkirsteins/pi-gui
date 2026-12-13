# Proposal

## Why

A first prompt to a coding agent often lacks a clear goal, a way to tell when the work is done, or a scope. The agent then guesses. Products such as Bolt, v0, Augment Code and Cursor offer an "enhance prompt" button, and Anthropic and OpenAI offer prompt improvers. Current practice shows what helps a strong agent: an explicit goal, explicit "done when" checks, an explicit scope, concrete words in place of vague ones while every name stays as written, and questions about real ambiguity instead of guesses. It also shows what hurts: a weak model that invents requirements, padded rewrites ("You are an expert ..."), and changes the user does not see.

The user wants this as an opt-in step, run by a cheap model, when they start a new thread in pi-gui.

## What Changes

- The new-thread composer gets a "Refine" button. Nothing happens unless the user presses it. Send works as before.
- Refine sends only the draft text to the first cheap model that has credentials, from the same fixed list thread titles use: `anthropic/claude-haiku-5-5`, `openai/gpt-5.4-mini`, `google/gemini-flash-latest`, `github-copilot/claude-haiku-5.5`. It never uses the thread's selected model.
- The refined prompt replaces the draft in the composer. The user reads it, edits it if they want, and presses Send as usual.
- When the model finds real ambiguity, it returns at most 3 questions with suggested answers. The app shows them one at a time as question cards above the new-thread composer. The user picks an answer, types their own, or dismisses the card. Each answer is appended to the draft as a plain question and answer line. No second model call is made.
- An "Undo" button restores the draft as it was before Refine, in one click.
- The button is disabled for an empty draft and shows a pending state while the model runs.
- When no cheap model has credentials, or the model gives no usable answer, the user sees a short message and the draft stays unchanged.
- The refinement guidance (system prompt and instruction) lives in one versioned prompt file, `packages/pi-sdk-driver/src/prompt-refine-prompt.ts`.

## Capabilities

### New Capabilities

- `new-thread-prompt-refine`: the Refine button on the new-thread composer, the cheap model that rewrites the draft, the question cards for open questions, Undo, and the guidance file.

### Modified Capabilities

(none)

## Impact

- `packages/pi-sdk-driver/src/prompt-refiner.ts` (new): builds the request, runs it with the existing small-model helper (`small-model-session.ts`, fallback list only), parses the answer.
- `packages/pi-sdk-driver/src/prompt-refine-prompt.ts` (new): the guidance text.
- Desktop main process and preload: one new IPC call that returns the refine result. It does not change app state.
- Desktop renderer: the Refine and Undo buttons and the question cards on the new-thread surface. `QuestionCard` gets an optional field for a typed answer. Existing callers do not pass it and do not change.
- New tests: `packages/pi-sdk-driver/test/prompt-refiner.test.mts`, `apps/desktop/tests/core/prompt-refine.spec.ts`.
- Privacy note: the draft is sent to a cheap model's provider (one the user already has credentials for), which can differ from the thread's provider. This only happens when the user presses Refine.

## Out of scope

- Refining follow-up messages in an existing thread.
- Automatic refinement on Send, or a review card on Send.
- A setting to choose the refine model (TASK-344).
- Repository code, file lists or other context for the cheap model.
- The lead's discuss recap (TASK-305.12) and the Intent tab (TASK-244.4).
