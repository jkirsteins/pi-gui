## Context

Plan limits flow like this today:

1. `createPlanLimitsExtension` (`packages/pi-sdk-driver/src/session-usage.ts`) listens to pi's `after_provider_response`. It returns early unless the HTTP status is 2xx. It calls `parsePlanLimitHeaders` and hands the result to the supervisor.
2. The supervisor (`session-supervisor.ts`) keeps the latest reading per provider in `planLimitsByProvider`. `refreshUsage` copies it into each session's usage snapshot at `turn_end`, `agent_settled` and other boundaries.
3. The hover card (`apps/desktop/src/features/conversation/context-meter.tsx`) shows one row per limit and one estimate line from `estimatePlanLimit` (`plan-limit-estimate.ts`), which uses the average pace since the window started.

## What we verified about the headers

No paid or rate-limited API call was made. Sources:

- **Real captured responses.** `plugins/lifecycle/test/usage.test.ts` holds headers captured from real responses on 2026-12-05, from both pi-claude-bridge and the native `anthropic` provider: `anthropic-ratelimit-unified-status: allowed`, `-representative-claim: seven_day`, `-overage-status`, `-7d-utilization: 0.07` (a 0-1 fraction), and on the native provider also `-7d-status` and `-overage-disabled-reason`. This confirms the status and claim header names, and that utilization is a fraction.
- **Claude Code itself** (`@anthropic-ai/claude-agent-sdk-darwin-arm64` 0.3.321, the `claude` binary, read with `strings`). It reads `anthropic-ratelimit-unified-status` (`allowed`, `allowed_warning`, `rejected`), `-reset` (epoch seconds), `-representative-claim`, `-overage-status`, `-overage-reset`, `-fallback`, and per window `-<w>-utilization`, `-<w>-reset`, `-<w>-surpassed-threshold`, `-<w>-status`. Its window table is `five_hour -> 5h`, `seven_day -> 7d`, `seven_day_overage_included -> 7d_oi`, `overage -> overage`. The claim can also be `seven_day_opus` or `seven_day_sonnet` (SDK type `SDKRateLimitInfo.rateLimitType`), but Claude Code reads no per-window headers for those. Its own limit simulator sets, for a reached limit, `-status: rejected`, `-representative-claim` to the exceeded window and `-reset` to that window's reset. Claude Code treats a 429 as a plan-limit refusal when it carries `-representative-claim` or `-overage-status`.
- **pi-claude-bridge 0.13.2** (`src/rate-limit.ts`). Claude Code reports usage to the bridge as `rate_limit_event` messages, not HTTP headers. The bridge rebuilds the unified headers from them and always reports HTTP 200; a refusal shows only in `-status: rejected`.
- **pi-ai 1.8.0** (`dist/utils/provider-retry.js`, `dist/api/anthropic-messages.js`). The native Anthropic provider passes failed responses, with their status and headers, to `onResponse` through `onErrorResponse`. pi fires `after_provider_response` for them too.

Not confirmed: the exact header set of a live native 429 for a reached plan limit. The user's own failures on 2026-12-10 came from the native `anthropic` provider, model `claude-opus-5-5`. They are recorded in the pi session transcripts under `~/.pi/agent/sessions`, from 17:42 to 17:43 UTC, as `429 rate_limit_error` "This request would exceed your account's rate limit". pi stores the error body but not the response headers, and no local log kept them. So we cannot tell whether those 429s carried unified headers. The design reads whatever plan-limit headers a 429 carries, so a 429 with no such headers changes nothing.

## Spikes

All spikes ran in `/tmp/plan-limit-spike`, outside the worktree.

1. **Native 429 reaches `onResponse`.** A local HTTP stub answered every request with 429, a `rate_limit_error` body and unified headers (`status: rejected`, claim `seven_day`, `reset`, `7d-utilization: 0.99`). pi-ai's `anthropic-messages` `stream()` with `maxRetries: 0` called `onResponse` once with `status: 429` and all six headers, then ended with an error event. Result: confirmed. Today's 2xx check is what drops these readings.
2. **Bridge rebuild of a refusal.** We ran the bridge's own `rateLimitResponse` (copied from `node_modules/pi-claude-bridge/src/rate-limit.ts`). `{ status: "rejected", rateLimitType: "seven_day", resetsAt, utilization: 0.99 }` gives HTTP 200 with `-status: rejected`, `-reset`, `-representative-claim: seven_day`, `-7d-utilization: 0.99` and `-7d-reset`. `{ status: "rejected", rateLimitType: "five_hour", resetsAt }` with no utilization gives only `-status`, `-reset` and `-representative-claim`. Today the parser finds no window in that second response and drops it. Result: the claimed window must be added when it is missing.
3. **Claude Code against a local stub (bridge path).** We ran the real `claude` binary from `@anthropic-ai/claude-agent-sdk-darwin-arm64` (Claude Code 2.1.321) with `-p --input-format stream-json --output-format stream-json`. `ANTHROPIC_BASE_URL` pointed it at a local stub. A fake `CLAUDE_CODE_OAUTH_TOKEN` made it act as a claude.ai subscriber. It ran with an empty `CLAUDE_CONFIG_DIR` and `HOME`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` and `CLAUDE_CODE_MAX_RETRIES=0`. The stub received only `POST /v1/messages`, so no model request left the machine. We fed each `rate_limit_event` to the bridge's own `rateLimitResponse` to get the headers our extension would see. Scripts and output: `/tmp/plan-limit-spike/scripts` and `/tmp/plan-limit-spike/run-*`.

   | Stub answers                                                                                                          | `rate_limit_event` from Claude Code                                                                               | Headers the bridge reports (HTTP 200)                                                                | Claude Code's error text                                         |
   | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
   | 429, no unified headers                                                                                               | `{ status: "rejected", isUsingOverage: false }`                                                                   | only `-status: rejected`                                                                             | "Server is temporarily limiting requests (not your usage limit)" |
   | 200 with `allowed`, claim `seven_day`, `7d-utilization: 0.97`, then a 429 with no unified headers in the same process | the full allowed event, then `{ status: "rejected", isUsingOverage: false }`                                      | the full set, then only `-status: rejected`                                                          | same as above                                                    |
   | 429 with `rejected`, claim `seven_day`, `reset`, `7d-utilization: 1.0`                                                | `{ status: "rejected", resetsAt, rateLimitType: "seven_day", unifiedWindows: { seven_day: { utilization: 1 } } }` | `-status: rejected`, `-reset`, `-representative-claim: seven_day`, `-7d-utilization: 1`, `-7d-reset` | "You've hit your limit - resets 2:52am"                          |

   Result: our earlier reading of the minified code was wrong. After a 429 with no unified headers, Claude Code keeps neither the last claim nor a reset, even when an earlier response named one. Claude Code itself says such a 429 is not the usage limit. A 429 with unified headers reaches our extension with the claim, the reset and the window, as the design expects.

4. **Extension providers get `onResponse`.** The bridge stores `options.onResponse` from its `streamSimple` call (`src/index.ts` line 1053). So a scripted provider in a core test can report a 429 the same way.

## Goals / Non-Goals

**Goals:**

- A refused request shows "Limit reached" with the reset time, on both the native provider (HTTP 429) and pi-claude-bridge (HTTP 200 with `rejected`).
- The run-out estimate reacts to a heavy recent burn.
- Missing or unknown headers change nothing that works today.

**Non-Goals:**

- Persisting readings across app restarts.
- New UI, or new text in the card.
- Reading `7d_oi`, `overage-*`, per-window `-<w>-status` or `surpassed-threshold`.
- Telling a plan-limit 429 apart from other 429s when the response carries no plan-limit headers.

## Decisions

### Read every response

`createPlanLimitsExtension` drops its status check and parses the headers of every `after_provider_response`. When the parse finds no limit, nothing changes, as today. Codex parsing is unchanged.

### Rejected status

`parsePlanLimitHeaders` reads `anthropic-ratelimit-unified-status` after it has collected the 5-hour and weekly windows. When the status is `rejected`:

- The claim maps to a window: `five_hour` -> 300 minutes; any claim starting with `seven_day` (`seven_day`, `seven_day_opus`, `seven_day_sonnet`, `seven_day_overage_included`) -> 10080 minutes. A per-model weekly limit has no window of its own in the card, so the weekly row stands for it.
- That window's `usedPercent` becomes `max(read value, 100)`. Its `resetsAt` becomes `anthropic-ratelimit-unified-reset` when present, else the window's own reset. The unified reset is the reset of the claim that refused the request.
- When the response has no reading for that window, a new one is added with 100%. The result keeps the order 5-hour, then weekly.
- A missing claim, or a claim such as `overage`, leaves the windows as read. So a response whose only plan header is `-status: rejected` gives no limits, and the previous reading stays. This is what the bridge reports for a 429 with no unified headers (spike 4). Claude Code calls that 429 "not your usage limit", so "Limit reached" would be false there.

`allowed` and `allowed_warning` change nothing. The existing estimate already returns "reached" at 100%, and the card already shows "Limit reached" for that, so the card needs no change.

Alternative rejected: a separate `reached` flag on the limit or the reading. It would need a second display path in the card. Forcing 100% reuses the existing one.

### Readings of the last hour

A new pure function in `session-usage.ts`:

```ts
export function recordPlanReading(
  history: readonly SessionPlanLimits[],
  reading: SessionPlanLimits,
): { history: SessionPlanLimits[]; latest: SessionPlanLimits };
```

- `history` holds earlier raw readings of one provider, oldest first.
- The new `history` is the old one plus `reading`, minus readings taken more than 60 minutes before `reading.reportedAt`.
- `latest` is `reading`. Each of its limits gets `earlier: { usedPercent, reportedAt }` from the oldest kept reading that was taken before `reading.reportedAt` and has a limit with the same `windowMinutes`. A limit with no match gets no `earlier`.
- It uses only the readings' own `reportedAt`, never the clock, so tests pass fixed times.

`SessionPlanLimit` (`packages/session-driver/src/usage.ts`) gains:

```ts
/** The oldest reading of the same window from the last hour, for the recent pace. */
readonly earlier?: { readonly usedPercent: number; readonly reportedAt: Timestamp };
```

The supervisor adds `planReadingsByProvider: Map<string, SessionPlanLimits[]>`. Its `onPlanLimits` callback calls `recordPlanReading` with that provider's history, stores the new history, and stores `latest` in `planLimitsByProvider`.

Readings live in memory. After a restart the recent pace is missing for up to an hour, and the estimate falls back to the average pace. A reading counts only when pi-gui makes a request, but every runtime sees the whole account's usage, so a slope between two readings also includes other apps' use.

Alternative rejected: persisting readings. It adds storage and migration for a value that is useful only for an hour.

### Recent pace in the estimate

In `estimatePlanLimit`, after the existing guards:

```
average = usedPercent / (reportedAt - windowStart)
recent  = earlier && earlier.reportedAt < reportedAt
          ? (usedPercent - earlier.usedPercent - 1) / (reportedAt - earlier.reportedAt)
          : 0
pace    = max(average, recent)
```

- **Why minus 1.** Readings come in whole percent (Anthropic sends fractions with two decimals, Codex sends whole numbers). Two rounded readings can differ by 1 point when the true rise is almost 0. Taking 1 point off gives a lower bound on the true rise. Without it, one tick of the weekly window within an hour reads as a pace of about 1% per hour and raises a false alarm early in the week.
- **Why the faster pace.** The estimate must never be more optimistic than today's. A recent pace that is slower than average (a quiet hour) does not hide a heavy week.
- **No window-start check on `earlier`.** A reading from the previous window either has a higher percent, which gives a negative recent pace, or a lower one, which gives a recent pace below the average pace. In both cases `max` keeps the average pace.
- The 8% elapsed guard, the reached check and the other guards stay as they are.

For the reported case (99% at 3 hr 16 min before reset, 96% an hour earlier) the average pace gives "out in 1 hr 40 min"; the recent pace gives "out in 30 min".

## Risks / Trade-offs

- [A 429 without plan-limit headers does not change the card, on either provider] -> Spike 4 shows that Claude Code itself treats such a 429 as "not your usage limit". The bridge passes on only `-status: rejected`, with no claim. We cannot tell which window it would be, so the card keeps the last reading. If the user's native 429s on 2026-12-10 had no unified headers, this change gives them the faster recent-pace estimate, but not "Limit reached".
- [A per-model weekly claim (`seven_day_opus`) shows the all-models weekly row as 100%] -> Accepted: requests on that model are refused until the shown reset, which is what the user needs to know.
- [A bridge refusal without window readings replaces the whole reading, so the 5-hour row disappears until the next allowed response] -> Accepted: the card shows less, but nothing false.
- [The recent pace needs at least two readings within an hour] -> Falls back to the average pace, as today.
- [With fewer than 2 points of rise in the hour, the recent pace is 0] -> The average pace is used. The recent pace only ever makes the estimate earlier.

## TASK-188

This change covers none of the TASK-188 edge-case items. They stay in the backlog.
