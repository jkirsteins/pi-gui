## Context

The sidebar row of a running thread shows a spinner and nothing else about the work. The row is built in the renderer from `DesktopAppState`, which the main process publishes (`AppStore.emit` in `apps/desktop/electron/application/app-store.ts`). The renderer does not hold transcripts of threads it does not show. So the activity text must be made in the main process and travel on the session record.

TASK-435.2 will later add a facts-based progress line. The epic roll-up subtitle (`.session-row__workflow-progress`, for example "17 of 27 merged - 1 running") already uses the row's second line. The activity line must not replace either.

## Spikes

All read-only, in the worktree and in the primary checkout.

1. **Recent output is in main for every thread, selected or not.** `handleSessionEvent` (app-store.ts, around line 5230) gets driver events for every subscribed session. `appendAssistantDelta` and `applyTimelineEvent` (`apps/desktop/electron/conversation/app-store-timeline.ts`) write them into `sessionState.transcriptCache`, keyed by `sessionKey`. The cache entry is only deleted when the session is removed (`session-state-map.ts` line 198). Result: the model-free text can be read from `transcriptCache` for any running thread.
2. **Tool rows carry readable labels.** `toolLabel` in `app-store-timeline.ts` makes labels such as "Read <file>", "Searched <x>", "Started child thread: <x>". A running tool row has `status: "running"`. Result: the label of a running tool row is a good model-free text.
3. **Session records are rebuilt on refresh.** `buildSessionRecord` (`app-store-utils.ts` line 275) rebuilds records from catalog snapshots, so a field written once into a record is lost on the next refresh. Fields like `turnWait` survive because `emit()` projects them at publish time (`withTurnWait`, app-store.ts line 6129). Result: `activity` is projected the same way, in a new `withThreadActivity` step in `emit()`.
4. **"The small model used for thread titles."** `generateThreadTitle` uses `runSmallModelPrompt` with the thread's own model first, then the fallback chain (Claude Haiku, GPT mini, Gemini Flash, Copilot Haiku). The thread's own model is often a large model. `completeWithFallbackModel` (same file, used by the prompt refiner) uses only the fallback chain, with one request and no agent session. Result: summaries use `completeWithFallbackModel`. This is cheaper and fits "small model". It still needs no new setting.
5. **Core tests can drive a fake running thread.** `emitTestSessionEvent` (`apps/desktop/tests/helpers/electron-app.ts` line 1589) injects driver events. `sidebar-child-activity.spec.ts` uses it to make a thread run. `main.ts` already has stub hooks for the title model (`setDeferredThreadTitleMode`). Result: the core test can inject output and stub the summary the same way.
6. **Unit lane works for main-process modules.** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-progress.spec.ts` passed (1 test, 4.2 s) in the primary checkout. Several unit specs import `../../electron/...`. The worktree has no `node_modules` yet; the implementer runs `pnpm install` first.
7. **Row layout.** `.session-row` is a grid. Row 2 holds the workflow progress and the quick answer; row 3 holds the quick-answer alert. An element on `grid-row: 4` sits below all of them, and empty rows take no height (`gap: 0`).

## Goals / Non-Goals

Goals:

- A one-line activity text on every running thread's sidebar row, refreshed from output every 15 seconds.
- A small-model summary at run end and every 3 minutes of a run.
- A failed or missing summary keeps the model-free text and never touches the run.
- A look that is clearly different from the roll-up subtitle.

Non-goals (epic decisions): agent-written todo lists, loop heuristics, progress pings or notifications, any stop or change of a run based on progress, the conversation header and transcript. Also not done: saving the line across app restarts, showing it on the phone app, a setting to turn it off or to pick the summary model.

## Decisions

### Meaning of "turn"

A turn is one run: from the start of the agent's work on a message to `runCompleted`. A single model step inside a run is not a turn. This matches "every few minutes during a long turn". An end-of-run summary would be invisible if the line disappeared when the run ends, so the line stays on the row after the run, until the next run produces model-free text. The user chose this in design. The user also chose: only the small fallback models, never the thread's own model, and no saving across restarts.

### Data

`apps/desktop/contracts/desktop-state.ts`:

```ts
export interface ThreadActivity {
  readonly text: string;
  readonly source: "output" | "summary";
}
// on SessionRecord:
/** One-line "what the agent is doing" text for the sidebar; not saved. */
readonly activity?: ThreadActivity;
```

### Pure helpers: `apps/desktop/electron/conversation/thread-activity.ts`

- `ACTIVITY_MAX_CHARS = 80`.
- `oneActivityLine(text: string): string | undefined`: collapse every run of whitespace (including newlines) to one space, trim, return undefined when empty, cut to 77 characters plus "..." when longer than 80.
- `activityFromTranscript(transcript: readonly TranscriptMessage[]): string | undefined`: walk from the end. The first tool row with `status === "running"` wins (its `label`). Else the newest assistant message: its last non-empty line, through `oneActivityLine`. Else the newest tool row of any status (its `label`). Else undefined. User messages and other items are skipped.
- `activityExcerpt(transcript): string`: the last 30 items that are assistant messages ("Assistant: " plus the text after `redactSecrets`) or tool rows ("Tool: <toolName>"), one per line, joined, and cut to the last 4000 characters. User messages, tool labels and tool input are left out. `redactSecrets` is defined in tasks.md "Review fix round 1".

### Owner: `apps/desktop/electron/conversation/thread-activity-owner.ts`

```ts
export const ACTIVITY_REFRESH_MS = 15_000;
export const ACTIVITY_SUMMARY_EVERY_MS = 180_000;
export const ACTIVITY_SUMMARY_HOLD_MS = 60_000;

export interface ThreadActivityDeps {
  readonly now: () => number;
  readonly setInterval: (fn: () => void, ms: number) => unknown;
  readonly clearInterval: (handle: unknown) => void;
  readonly isRunning: (key: string) => boolean;
  readonly transcriptFor: (key: string) => readonly TranscriptMessage[];
  readonly titleFor: (key: string) => string;
  readonly summarize: (input: { title: string; excerpt: string }) => Promise<string | null>;
  readonly changed: () => void;
  readonly warn: (message: string, error?: unknown) => void;
}

export class ThreadActivityOwner {
  constructor(deps: ThreadActivityDeps);
  runStarted(key: string): void;
  runEnded(key: string): void;
  tick(): void;
  activityFor(key: string): ThreadActivity | undefined;
  forget(key: string): void;
  dispose(): void;
}
```

Behaviour:

- Per key it keeps: `activity`, `runStartedAt`, `lastSummaryAt` (run time of the last periodic request), `summaryShownAt`, `requestSeq`, `inFlight`.
- `runStarted` records `runStartedAt = now()` and starts the one shared interval (every `ACTIVITY_REFRESH_MS`) when it is not already running.
- `tick` runs for every key that `isRunning`. It computes `activityFromTranscript`. When there is text, and no summary was shown less than `ACTIVITY_SUMMARY_HOLD_MS` ago, it sets `{ text, source: "output" }`. Then, when run time minus `lastSummaryAt` is at least `ACTIVITY_SUMMARY_EVERY_MS` and no request is in flight, it requests a summary. When no key runs and nothing is in flight, it stops the interval. It calls `changed()` once per tick when any activity changed.
- `runEnded` first refreshes the model-free text (no hold check), then always requests a summary, even if one is in flight.
- A request bumps `requestSeq`. On answer, only the newest request applies. The answer goes through `oneActivityLine`; when that gives text, the activity becomes `{ text, source: "summary" }`, `summaryShownAt = now()`, and `changed()` runs. A null, empty or rejected answer logs `warn` and changes nothing. The owner never rethrows.
- `forget` drops the key's state.

The owner has no reference to the session driver, so it cannot affect a run.

### App store wiring (`app-store.ts`)

- Construct the owner in the constructor. `isRunning` reads `sessionFromState(...).status === "running"`; `transcriptFor` reads `sessionState.transcriptCache`; `titleFor` reads the session title; `changed` calls `this.emit()`; `summarize` calls a new constructor option override first (`summarizeThreadActivityOverride`), else `summarizeThreadActivity` from the driver package with `agentDir: dirname(resolveGlobalSettingsPath())`, like the title generator.
- In `handleSessionEvent`: on `sessionUpdated` with `status === "running"` while the known session was not running, call `runStarted` (next to `threadPauses.runStarted`). On `runCompleted` call `runEnded`. On `sessionClosed` call `forget`.
- In `emit()`, add `withThreadActivity(state)` around the existing chain. It sets `activity` on records whose owner activity differs (same text and source keeps the record object), and removes it from records the owner has none for. Like `withTurnWait`, it keeps the identity of unchanged rows.
- Dispose the owner where the store disposes its other timers.

### Driver: `packages/pi-sdk-driver/src/thread-activity-summarizer.ts`

`summarizeThreadActivity(input: { title: string; excerpt: string }, deps: { agentDir: string }): Promise<string | null>` calls `completeWithFallbackModel` with `skippedLabel: "Thread activity summary"`. System prompt: "You summarize what a coding agent is doing right now. Answer with one short sentence of at most 12 words, in the present tense, without quotes or a trailing period. Answer with the sentence only." User prompt: the title and the excerpt, wrapped in `<thread_title>` and `<recent_output>` tags. It returns the text on `completed`, else null. Export it from `packages/pi-sdk-driver/src/index.ts`.

### Test hooks (`main.ts`)

Next to `setDeferredThreadTitleMode`: `setThreadActivitySummary(answer: string | null)` makes the override resolve to that answer; `tickThreadActivity()` calls `store.tickThreadActivity()`, a public method that calls `owner.tick()`. Expose both in `apps/desktop/tests/helpers/electron-app.ts` like `emitTestSessionEvent`.

### Renderer

In `SessionRow` (`apps/desktop/src/features/threads/sidebar.tsx`), after the workflow progress element and inside the row (not the select button), render when `thread.session.activity` is set and the row is not the drag overlay:

```tsx
<span
  className="session-row__activity"
  data-testid="thread-activity"
  data-activity-source={activity.source}
  title={activity.text}
>
  {activity.text}
</span>
```

CSS in `apps/desktop/src/styles/sidebar.css`: copy the `.session-row > .session-row__workflow-progress` block for `.session-row > .session-row__activity`, with `grid-row: 4` and `font-style: italic`. `sameEntry` in `apps/desktop/contracts/thread-groups.ts` needs no change: it compares `session` by identity, and the record object changes when its activity changes.

## Risks / Trade-offs

- Cost: each running thread makes one small-model request every 3 minutes, plus one per run end. With 20 running threads that is about 7 requests a minute to the cheapest model with a sign-in. Accepted for the MVP.
- Lead threads run many short runs (one per child message), so they make one end-of-run request per run. Accepted; the requests are small.
- The excerpt is sent to the fallback model's provider. That provider may differ from the thread's own provider. The same is already true for prompt refinement. Since review fix round 1, the excerpt holds only assistant text and tool names, never user messages or tool input, and secret-looking tokens are replaced with "[redacted]". A secret that matches none of the redaction rules and that the assistant wrote in its own text can still reach that provider. This is an accepted risk.
- Since review fix round 3, a quoted value after a secret name is read up to its real closing quote, and escaped quotes (`\"`, `\'`) inside it are skipped. So a JSON password with an escaped quote is redacted whole. By the user's decision, any other redaction corner case found after round 3 is an accepted known risk, and it does not reopen review. Examples: a secret split over lines, unusual separators, and nested or encoded values.
- The line is not saved, so after a restart rows have no line until a run produces output.

## Review bar

The scenario checks prove:

- the model-free text rules (which item wins, one line, 80 characters);
- the timing: 15-second refresh, summary at run end and every 3 minutes, 60-second hold, the end summary staying after the run;
- that null, empty and rejected summaries keep the model-free text and the owner never throws;
- that the excerpt holds no user text and no tool input, and that the redaction rule replaces the listed secret forms;
- that a new run keeps the previous run's line until it has its own output, and that a summary request from before the run start does not apply;
- that `summarizeThreadActivity` sends one short request with the title and recent output to a small fallback model, never to the thread's own model, and returns null with no sign-in or on a failed request (against a local fake model server);
- on the real Electron sidebar: the line renders in its own element, with the right source, below and apart from the roll-up subtitle, in italics while the subtitle is upright, and not in the conversation header.

They leave out, as accepted risks:

- the wording and quality of real small-model summaries (the model is faked);
- the real 15-second timer in Electron (the core test calls the tick hook);
- exact layout, colour and truncation of the line in narrow sidebars;
- that a run is unaffected by a failing summary at the process level (covered by design: the owner has no driver reference and never rethrows).
