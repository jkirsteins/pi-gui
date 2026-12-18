## Why

A user who runs several threads on a plan hits provider limits often. Today the limit is hard to see:

- When the provider refuses requests (a rate limit or a plan limit), each running thread fails on its own. The desktop sends one notification per failed thread. The cause shows only inside each thread's transcript.
- When responses are billed as extra usage, the warning shows only in each lifecycle thread's status line, and each lead thread raises its own notice and notification.
- The phone shows nothing about limits.

## What Changes

- The SDK driver classifies every provider response as refused, extra usage, counted against the plan, or served, and reports it to the desktop as a new `providerLimit` driver event.
- The desktop keeps one app-wide limit status per provider. It shows the status as a strip in the sidebar, directly above the "N paused threads" row. Each limited provider gets one entry. A refused entry says when the limit resets, as a local time and as a relative time that updates, and how many threads it stopped.
- The strip uses theme colours that keep readable contrast in light and dark themes: red tone (`--error-ink`) for a refused provider, amber tone (`--warning-ink`) for extra usage.
- One limit episode raises at most one desktop notification. A run failure caused by a refusal no longer raises its own notification. Extra usage raises one notification when it starts.
- The lifecycle plugin stops raising its own extra-usage notices. Its status line warning stays.
- The status clears on its own when the reset time passes, or when the provider serves a response again (refused) or counts a response against the plan again (extra usage).
- The desktop sends the formatted status lines to a paired phone in an optional `limits` field of the state snapshot and change messages. The protocol version does not change. The phone core shows them in the top banner, on the thread list and in a thread. The banner detail colour on iOS gets more contrast.

Not changing: per-thread run error text, the per-thread status line, the behaviour of the context meter card, and stopped threads are not resumed. The context meter's duration formatter (`formatDuration`) moves unchanged to `apps/desktop/contracts/limit-status.ts`, so the strip and the meter share it.

## Capabilities

### New Capabilities

- `provider-limit-status`: The app-wide limit status: response classification, the sidebar strip and its texts and colours, the single notification per episode, clearing, and the phone banner.

### Modified Capabilities

- `desktop-notifications`: A run failure caused by a provider refusal raises no notification of its own.
- `usage-warning`: The requirement "Extra usage is visible in the UI" is replaced by "Extra usage shows in the status line". The lifecycle plugin raises no extra-usage notices; the status line warning stays.

## Impact

- `packages/session-driver` (new driver event type), `packages/pi-sdk-driver/src/session-usage.ts` and `session-supervisor.ts`.
- `apps/desktop`: contracts (state field, text formatter), main (limit owner, notification manager, phone projection and phone view), renderer (sidebar strip, styles).
- `plugins/lifecycle/extensions/usage-warning.ts`.
- `crates/pi-remote-protocol` (optional `limits` field), `crates/pi-remote-core` (mirror and banner), `apps/ios/Pi/Views/BannerBar.swift` (detail colour).
