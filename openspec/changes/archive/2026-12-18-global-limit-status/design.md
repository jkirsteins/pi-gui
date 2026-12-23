## Context

Two kinds of limit message exist today, and both stay inside single threads:

- Refused requests. The built-in `anthropic` provider gets HTTP 429 with `anthropic-ratelimit-unified-*` headers. pi-claude-bridge rebuilds those headers from Claude Code's rate-limit events and always reports HTTP 200 with `status: rejected` (`node_modules/pi-claude-bridge/src/rate-limit.ts`). Each thread's run then fails on its own. `NotificationManager.handleEvent` (`apps/desktop/electron/platform/notification-manager.ts`) sends one notification per `runFailed`.
- Extra usage. `plugins/lifecycle/extensions/usage-warning.ts` reads the same headers through `readUsage` (`plugins/lifecycle/src/usage.ts`). It sets a status line warning and calls `ctx.ui.notify(..., "error")` once per thread. An error-level notice becomes a desktop notification through `requiresAttention`. Only lifecycle threads get it.

`createPlanLimitsExtension` in `packages/pi-sdk-driver/src/session-usage.ts` already listens to `after_provider_response` for every thread and parses plan-limit headers for the context meter. pi's event carries `status` and `headers` (`AfterProviderResponseEvent` in pi-coding-agent's `extensions/types.d.ts`). The extension runs in each thread family's runtime process, so only Electron main sees all threads.

The phone draws the Rust core's `BannerView` (`crates/pi-remote-core/src/view.rs`, `banner()`) in `apps/ios/Pi/Views/RootView.swift`, above both the thread list and the thread screen. Today the banner shows only the connection state.

## Goals / Non-Goals

**Goals:**

- One app-wide status per provider, shown once in the sidebar and on the phone banner.
- A clear restore time: local time plus a relative time that updates.
- One notification per limit episode, not one per thread.
- Readable colours in every theme preset, light and dark.
- The status clears on its own.

**Non-Goals:**

- Resuming stopped threads.
- Changing per-thread run error text or the per-thread status line.
- The context meter hover card's behaviour. Only its `formatDuration` helper moves, unchanged, to `apps/desktop/contracts/limit-status.ts`. `context-meter.tsx` imports it from there, so the strip and the meter use one duration format. This is a pure move.
- Keeping the status across an app restart. It lives in memory only.
- A localized (zh-CN) text. The status text is English on desktop and phone, like the phone UI.

## Decisions

### 1. The driver classifies responses and sends a `providerLimit` event

Add to `packages/session-driver/src/types.ts`:

```ts
export type ProviderLimitState = "refused" | "extraUsage" | "plan" | "served";
export interface ProviderLimitEvent extends SessionEventBase {
  readonly type: "providerLimit";
  readonly provider: string;
  readonly model: string;
  readonly state: ProviderLimitState;
  /** Refused only, when known. */
  readonly resetsAt?: Timestamp;
}
```

Add it to `SessionDriverEvent`. Add a pure `classifyProviderResponse(status, headers, nowMs): { state; resetsAt? } | undefined` to `session-usage.ts`. Header names are compared in lower case. The rules, in order:

1. `refused`: status 429, or `anthropic-ratelimit-unified-status` is `rejected` and `anthropic-ratelimit-unified-overage-status` is not `allowed` or `allowed_warning`. `resetsAt` is `anthropic-ratelimit-unified-reset` (epoch seconds), else `nowMs` plus a numeric `retry-after` in seconds, else absent.
2. `extraUsage`: `anthropic-ratelimit-unified-representative-claim` starts with `overage`, or the status is `rejected` and overage is allowed (the same rules as `readUsage` in the lifecycle plugin).
3. `plan`: any other response with an `anthropic-ratelimit-unified-` header.
4. `served`: any other response with status below 400.
5. Otherwise undefined (no event). It does not import the lifecycle plugin's `readUsage`; the plugin stays independent of the driver. `createPlanLimitsExtension` gets an `onProviderLimit(sessionRef, event)` callback and calls it for every classified response. It builds the session ref like `createTranscriptIdentityExtension` does (`workspace.workspaceId` plus `context.sessionManager.getSessionId()`). The supervisor turns it into a driver event with `queueDriverEvents`. The existing reading logic stays as it is.

Why a new event and not the usage snapshot: the snapshot is read only at turn boundaries and only for the session's current provider. A notification for extra usage must not wait for a long turn to end.

Alternative rejected: classifying in main from `runFailed` error text. The text differs per provider, and API-key 429s carry no plan headers.

### 2. Main keeps the status in `DesktopAppState.providerLimits`

New contract module `apps/desktop/contracts/limit-status.ts`:

```ts
export interface ProviderLimitStatus {
  readonly provider: string;
  readonly kind: "refused" | "extraUsage";
  readonly resetsAt?: Timestamp;
  readonly model?: string;
  readonly stoppedThreads: number;
}
export interface LimitStatusLine {
  readonly tone: "error" | "warning";
  readonly title: string;
  readonly detail: string;
}
export function limitStatusLines(
  statuses: readonly ProviderLimitStatus[],
  nowMs: number,
  locale?: string,
  timeZone?: string,
): LimitStatusLine[];
export function formatDuration(ms: number): string; // moved here from context-meter.tsx, which imports it
```

`DesktopAppState` gets `providerLimits: readonly ProviderLimitStatus[]` (default `[]`).

New main module `apps/desktop/electron/conversation/provider-limits.ts` holds a `ProviderLimitTracker` class. Per provider it keeps the status, the set of session keys that got a `refused` event in the current episode, and the set of stopped session keys. It handles `providerLimit` and `runFailed` events in `app-store.ts`'s event switch, before listeners see the event, and publishes `providerLimits`. It arms one timer per refused status with a reset time and clears the status when it fires. A run failure counts as stopped when its session is in the refused set of a provider whose refused status holds.

`isStoppedByLimit(sessionRef)` answers whether a session's failure counts; the notification manager uses it.

### 3. Texts

All texts come from `limitStatusLines`, the one formatter used by the sidebar and the phone projection:

| State                  | Title                          | Detail                                                           |
| ---------------------- | ------------------------------ | ---------------------------------------------------------------- |
| Refused, reset today   | `Claude limit reached`         | `Back at 17:00 (in 2 hr 15 min). 3 threads stopped.`             |
| Refused, later day     | `Claude limit reached`         | `Back on Wednesday at 09:00 (in 1 d 18 h). 1 thread stopped.`    |
| Refused, unknown reset | `Claude limit reached`         | `Back time unknown.`                                             |
| Extra usage            | `Claude extra usage is billed` | `Model: claude-opus-5-5. Responses cost money beyond your plan.` |

- The stopped count is left out when it is 0.
- Time: `Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone })`. Weekday: `{ weekday: "long" }`. "Today" means the same calendar date in that time zone.
- Labels: `anthropic` and `claude-bridge` -> "Claude", `openai-codex` -> "ChatGPT", `openai` -> "OpenAI", else the provider id.
- Order: refused lines first, then extra usage, each sorted by label.

### 4. Sidebar strip

In `sidebar.tsx`, directly above the `paused-threads` row:

```html
<div class="limit-status" data-testid="limit-status" role="status">
  <div class="limit-status__entry limit-status__entry--refused" data-testid="limit-status-entry">
    <span class="limit-status__title">Claude limit reached</span>
    <span class="limit-status__detail">Back at 17:00 (in 2 hr 15 min). 3 threads stopped.</span>
  </div>
</div>
```

The title is semibold. The sidebar re-renders the strip every 30 seconds while it shows, with `Date.now()` and the default locale and time zone.

### 5. Colours

| Entry       | Text            | Left border (3px) | Background                                               |
| ----------- | --------------- | ----------------- | -------------------------------------------------------- |
| Refused     | `--text-strong` | `--error-ink`     | `color-mix(in srgb, var(--error) 10%, var(--sidebar))`   |
| Extra usage | `--text-strong` | `--warning-ink`   | `color-mix(in srgb, var(--warning) 12%, var(--sidebar))` |

Red means requests are refused and threads stopped. Amber means work goes on but costs money. This matches the status language in `tokens.css` (red = failed, amber = attention).

iOS: the banner tones already exist (`bannerError`, `bannerWarning`). BannerBar's detail changes from `muted` to `mutedStrong`, because `muted` is below 4.5:1 on those banners in light mode.

### 6. Notifications

`NotificationManager` gets `notifyProviderLimit(provider, title, body, kind)`. It writes a log line `{ provider, title, body }` with no `sessionRef`, then shows a native notification unless in test mode. A click focuses the window. The tracker calls it once when a refused episode starts (gated by `backgroundFailure`) and once when an extra-usage episode starts (gated by `attentionNeeded`). The body is the line's detail at that moment. `handleEvent` skips a `runFailed` when `tracker.isStoppedByLimit(event.sessionRef)` is true.

The lifecycle plugin's `usage-warning.ts` drops both `ctx.ui.notify` calls. Its status line logic stays.

### 7. Phone

Protocol (`crates/pi-remote-protocol/src/envelope.rs`):

```rust
#[typeshare] #[serde(rename_all = "snake_case")]
pub enum LimitTone { Error, Warning }
#[typeshare]
pub struct LimitLine { pub tone: LimitTone, pub title: String, pub detail: String }
// StateSnapshot: #[serde(default, skip_serializing_if = "Vec::is_empty")] pub limits: Vec<LimitLine>
// StateChange:   #[serde(default, skip_serializing_if = "Option::is_none")] pub limits: Option<Vec<LimitLine>>
```

The version stays 3, as with the optional `model` field on `ThreadSummary`. serde ignores unknown fields, so older phones ignore `limits`.

Desktop: `PhoneProjection` gets `limits`, from `limitStatusLines(state.providerLimits, now())`. `diffProjection` sends `limits` when it changed. `PhoneView` arms a 60-second timer through its `Clock` while `limits` is not empty and calls `refresh()` when it fires.

Core: `Mirror` gets `limits: Vec<LimitLine>`, set by snapshots and changes. `banner()` gets the limits: when the connection is `Online` and not stale and limits are not empty, it returns the limit banner (`LimitTone::Error` -> `BannerTone::Error`, `Warning` -> `Warning`). No Swift change is needed for the banner content, since it already draws `core.view.banner` on both screens.

## User decisions

Made in design, on 2026-12-18:

- The lifecycle plugin drops its per-thread extra-usage notices. Its status line warning stays.
- Desktop and phone ship in one pull request.
- The refused notification follows the "Background failures" preference (`backgroundFailure`). The extra-usage notification follows the "Needs input or approval" preference (`attentionNeeded`).

## Spikes

All run on 2026-12-18 outside the worktree, in `/tmp/limit-spike`.

1. Contrast of the strip colours, computed with `themeTokensFor` and `contrastRatio` from `apps/desktop/contracts/theme.ts`, over all 8 presets in light and dark. Background = `mix(--sidebar, tone, amount)`.
   - `--error-ink` text on the refused background: min 4.47 (nord light). Fails 4.5, so not used for text.
   - `--warning-ink` text on the amber background: min 3.31 (catppuccin light). Fails.
   - `--text-strong` text: min 5.68 (refused) and 5.96 (extra usage). Passes.
   - Borders: `--error-ink` min 4.47, `--warning-ink` min 3.31. Both pass 3:1. Plain `--warning` on the amber background: min 2.57. Fails, so the `-ink` tokens are used for borders.
2. iOS banner contrast from `Theme.swift` hex values. `textStrong` on `bannerWarning`/`bannerError`: 11.97 to 13.04. `muted`: 4.21 and 4.31 in light (fails), 5.38 and 5.81 in dark. `mutedStrong`: 5.78, 5.92, 7.00, 7.56 (passes), and 5.77 on `bannerGood`, 6.21 on `surfaceMuted`.
3. `Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" })` gives "09:00"; `{ weekday: "long" }` gives "Wednesday". 2026-12-14 is a Monday.
4. Read, not run: `after_provider_response` carries `status` and `headers`. The existing e2e `a refused request shows its plan limit as reached` (`apps/desktop/tests/core/context-meter-plan-limits.spec.ts`) already proves a scripted 429 reaches this hook before the run fails, through a project extension provider with `onResponse`. The new e2e reuses that pattern.
5. Read, not run: pi-claude-bridge reports HTTP 200 with `status: rejected` for a refused plan, and fails the run with "Claude quota exceeded - rate limit". So status 429 alone would miss the bridge; the classifier also uses the `rejected` header.
6. Read, not run: `emitTestSessionEvent` in `apps/desktop/tests/helpers/electron-app.ts` passes any `SessionDriverEvent` through `store.emitTestSessionEvent`, so e2e tests can inject `providerLimit` events.

## Review bar

The checks prove:

- The classification rules for each response kind.
- The real chain from a provider's 429 to the sidebar strip, the stopped count, the single notification and the suppressed per-thread notifications.
- The texts for every state, the label map, the order, and the live update and clearing of the desktop strip.
- The strip's colour tokens and their contrast in every preset, light and dark.
- The phone projection, its 60-second refresh, the core banner and its precedence, the iOS detail colour, and the banner on a real paired simulator.
- The plugin raises no extra-usage notice.

They leave out (accepted risks):

- The visual layout of the strip (spacing, wrapping of long lines), and how the native notification looks.
- A real Anthropic or Claude Code response. The checks use scripted headers that copy the captured ones.
- iOS colours on the simulator. Only the Theme.swift values are checked.
- Behaviour across an app restart (the status is not kept).
- Time zone differences between desktop and phone. The phone shows the desktop's local time.

## Risks / Trade-offs

- A refused status without a reset time stays until the provider serves a response again. Since stopped threads are not resumed, it can stay until the user sends something. The text says "Back time unknown." so it is honest.
- A short "in 0 min" can show in the last 30 seconds before a reset, because the duration rounds. Accepted.
- The lifecycle thread loses its "WARNING: ... extra usage" transcript notice. Its status line warning stays, and the strip shows the status app-wide.
- The phone gets one extra state change a minute while a limit shows.

## Size

The change files hold 15 scenarios: 10 new ones in `provider-limit-status`, 2 unchanged ones repeated in the `desktop-notifications` delta, and 3 in the `usage-warning` delta. That delta removes the requirement "Extra usage is visible in the UI" with its 4 scenarios and adds "Extra usage shows in the status line" with 3. The old "Notice is not repeated" scenario is folded into "Warning appears without a notice", which responds twice. It stays one change and one pull request, as the user decided. Each part alone ships nothing the user asked for: the strip needs the driver event, and the phone needs the desktop status.
