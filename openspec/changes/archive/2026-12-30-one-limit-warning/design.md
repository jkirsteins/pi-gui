## Context

Three texts come from pi-claude-bridge through `ctx.ui.notify(..., "warning")`: limit use, limit reached (two forms), and a request billed to Extra Usage. `ThreadNotifier` turns every warning notice into a Mac notification and a phone push.

The same responses also reach the app as headers. `createPlanLimitsExtension` (`packages/pi-sdk-driver/src/session-usage.ts`) classifies them into `providerLimit` events and parses the plan windows. `ProviderLimitTracker` (`apps/desktop/electron/conversation/provider-limits.ts`) keeps one status per provider for the whole app. `limitStatusLines` feeds the sidebar strip, the notification and the phone banner. The plan windows never leave the runtime process as an app-wide event.

## Goals / Non-Goals

**Goals:** one notification per limit event for the whole app, on both devices, and a visible line while a plan window is at least 80% used.

**Non-Goals:** see "Out of scope" in `proposal.md`.

## Tested assumptions

| Assumption | How | Result |
| --- | --- | --- |
| Both bridge versions send the same texts | Read the notify calls in `src/index.ts` of 0.13.2 (user's install) and 0.13.4 (bundled) | The four templates are identical. Only the rules for when to repeat differ. `src/rate-limit.ts` is identical. |
| The phone app can take a push without a real thread | Ran a spike test on a copy of `pi-remote-core`: `NotificationOpened` with an unknown id, cold and with a thread open | Both times the thread list shows, with no open thread and no error. No iOS change is needed. |
| The relay and the iOS notice code accept such a push | Read `validThread` in the relay's push code and `NoticeOpener.swift` | Any text of 1 to 200 characters is valid. iOS needs a `thread` string and uses it only to open the seal and to route the tap. |
| The desktop accepts a phone that subscribes to an unknown thread | Read `PhoneView.receive` | It sets no open thread and sends the snapshot. |
| The reset time of one period varies | Read 46 real Codex readings in `~/.codex/sessions` | One period had resets 1797654496 and 1797654497, one second apart. The next period's reset was 2.8 days later, although the window is 7 days. So "half a window" is too wide a tolerance. |
| Real Anthropic resets vary in the same way | Searched `~/.pi/agent/sessions` (about 1,500 recent files) and the bridge's log | No real header values are stored. Not proven. The 5-minute tolerance covers a small variation. |
| A rejected reply that is billed to Extra Usage always has `overage-status` | Read the event code in the Claude Code binary that both bridge versions bundle (0.13.2 bundles 2.1.321) | Yes. Claude Code sets `isUsingOverage` only when the status is `rejected` and the overage status is `allowed` or `allowed_warning`, and it copies both fields into the event. |
| The headers carry everything the notices say | Compared `rateLimitResponse` with the notify calls | No, in two cases. See decision 4. |

## Decisions

### 1. The limit event carries the plan windows

Add `readonly limits?: readonly SessionPlanLimit[]` to `ProviderLimitEvent` and `ProviderLimitReport`. In `createPlanLimitsExtension`, call `parsePlanLimitHeaders` before `onProviderLimit` and add `limits` when the list is not empty. A claim for one model or for included extra use (`seven_day_opus`, `seven_day_overage_included`) is not the plan's weekly window, so the event leaves it out. The context meter keeps showing it as before. One event keeps the state and the windows of a response together, so the app never sees "100% used" apart from "refused".

### 2. The tracker works per account

The key is `claude-bridge` for `anthropic`, unless its event has billing `apiKey`. Every other provider, also `claude-bridge`, has its own id as key, so no provider id can collide with an internal name. A published status keeps the provider id of the event that started it. `runFailed` has no billing, so `limitProvider` `anthropic` looks for a refused `claude-bridge` entry first, then a refused `anthropic` entry.

This assumes that both sign-ins are the same Anthropic account. With two accounts, the app would follow the one whose window resets later.

### 3. Window rules

For each account and `windowMinutes` the tracker keeps `{ usedPercent, resetsAt, notified }`, also below 80%. `RESET_TOLERANCE_MS` is 5 minutes. For a new reading:

1. No reset time: when the window is known, it belongs to the current period. Otherwise ignore it.
2. A reset time that has passed: ignore it.
3. Within the tolerance of the kept reset: the same period. Keep the higher percentage and the first reset time. Usage does not go down inside a period, so a lower reading is old.
4. Later than that: a new period. Replace the entry, with `notified` false.
5. Earlier than that: an old reading. Ignore it.

At its reset a timer marks the window `expired`, with the logic that `armTimer` has now. An expired window shows no line and takes no reading of its own period. It stays until a new period replaces it, so a late reading with a reset a little after the first one does not warn again.

An event is handled in this order: windows, then the state, then approaching. A window is published as `kind: "approaching"` when it is at least 80% used and is not hidden. It is hidden while its account is refused with a reset within the tolerance of the window's reset, or while its account has a refused or extra-usage status and the window is at 100% or more. A window at 80% or more is marked `notified` when it is first published or hidden. Only a published one calls `started`. So a window that goes straight to reached never sends "approaching" later.

`started` for the other two kinds:

- Refused with a reset: the account keeps the resets it has notified. A reset within the tolerance of one of them calls no `started`. A reset is dropped when it is past by more than the tolerance. While the account is refused, a refusal with a later reset takes over the line and notifies. One with an earlier reset changes nothing. A refusal whose reset has passed is ignored.
- Extra usage: when it notifies, the account keeps the earliest reset of its known windows that has not passed. Until then, a new start calls no `started`.
- With no known reset, each start notifies, as today.

`ProviderLimitStatus` gets the kind `approaching` and the optional fields `windowMinutes` and `usedPercent`.

### 4. The app takes over the notices by text

A new Electron-free file `apps/desktop/electron/conversation/bridge-limit-notice.ts` exports `parseBridgeLimitNotice(message): "limit" | "extraUsage" | undefined`. It matches the start of the text:

- `Claude rate limit warning: <digits>% used (`: limit
- `Claude subscription rate limit reached (`: limit
- `Claude Code request billed to Extra Usage: `: extraUsage

`applyHostUiRequest` in `app-store.ts` calls it for warning notices after the MCP checks, and returns true for a match. The existing code then skips the thread's listeners, so `ThreadNotifier` never sees it. Matching the text works for any installed bridge version. A changed text would show as a normal warning again. Changing the bridge patch was rejected, because the user's own install replaces the bundled copy.

`extraUsage` also starts the extra-usage status for `claude-bridge` with billing `plan` and no model name. The bridge sends this notice when a request is billed although no limit was reached. Its headers then read as `plan`, so without this the user would not hear about the cost. The next `plan` response clears the line, as for all extra usage.

What the user no longer sees: a warning that only one model's weekly limit (for example `seven_day_opus`) or the Extra Usage budget is close, when the headers have no 5-hour or 7-day value for it. Reaching such a limit still shows and notifies. The guess in the billed notice that Anthropic read the system prompt as a third-party app is also gone.

### 5. Limit notifications go through ThreadNotifier

`ThreadNotifier` already has both sinks and no Electron import. It gets `notifyProviderLimit(status, state)`, which applies the settings, makes the line with `limitStatusLines`, and calls a new option `showLimitOnDesktop({ provider, title, body })` and `pushToPhone({ thread: "limits", title, body })`. `NotificationManager` keeps the log line, the notification and the click, as `showLimitNotification`, and loses its settings check and its subscription. `main.ts` connects `subscribeToProviderLimitStarts` to `ThreadNotifier`; its listener also gets the app state.

Settings: approaching follows "Needs input or approval". Extra usage uses that switch, and today's bridge warnings do too. Reached stays on "Background failures".

A thread key always contains `:`, so `limits` matches no thread.

The bridge process drops a push while its relay connection is not ready, and a limit warns only once. So `RemoteBridgeOwner` holds a `limits` push until the bridge reports `connected` or `outdated`, for at most 5 minutes. An older one is dropped, because it may no longer be true. Held pushes are also dropped when a phone is confirmed and when phone access goes off, so they reach only the phone they were meant for. Pushes for threads are sent as before.

### 6. No phone change

The phone gets `{ tone, title, detail }` lines and shows them in its banner. The approaching line is one more line. In the sidebar strip it uses the extra-usage entry's warning style, so the contrast rule and its check already cover it. While the desktop shows a line, the phone view already refreshes it every 60 seconds.

## Risks / Trade-offs

- [Two threads can swap the extra-usage line on and off when only one is billed] -> This is today's behaviour. The notification no longer repeats.
- [After an app restart a window that is still at 80% notifies once more] -> Accepted by the user as out of scope.
- [An Anthropic warning with no reset time and no earlier reading is ignored] -> The next response with a reset shows the line.

## Review bar

The checks prove: the texts and their order; the window, account and notify-once rules of the tracker; that notices from real separate runtime processes give one line and one logged notification in the running Electron app; that all bridge texts are taken over; that the desktop sends the approaching line to the phone, updates it and clears it at the reset; that the desktop and phone sinks get the same limit notification under each setting; and that the phone core opens the thread list on such a tap.

That the phone's banner shows any limit line it gets is already proven by the existing scenario "The core banner shows limit lines while online". This change relies on it and adds no second check.

They leave out: a real macOS notification and a real Apple push, the look of the strip and the banner on a device, real Anthropic responses, and two different Anthropic accounts at once.
