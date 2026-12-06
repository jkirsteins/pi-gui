# Proposal

## Why

The card that asks the user to approve a design shows a summary built by `designSummary` (`plugins/lifecycle/src/ask.ts`): the "What Changes" section, cut off when it is long, and a flat list of scenarios with their commands. The user never sees the rest of the proposal or design.md, and has to open `openspec/changes/<change>/` to review what they are approving. The change already consists of a few readable markdown files. The card should show those files.

## What Changes

- The design approval card shows tabs: **Proposal** (the full proposal.md, selected by default), **Specs** (every capability's delta spec, one heading per capability, with the scenario count in the tab label) and **Design** (design.md, only when the change has one).
- Each tab is rendered as formatted markdown (headings, lists, bold, code), never as raw text. Headings are sized to fit the card instead of using browser defaults.
- The tab body scrolls inside the card. Confirm, Cancel and the message box stay on screen whatever tab is open.
- Tabs are a generic feature of confirmation cards. An extension attaches them as `tabs` in the options of `ctx.ui.confirm`, and pi-gui passes them to the card. The renderer knows nothing about OpenSpec. The lifecycle plugin decides what the tabs are.
- The confirmation keeps its plain markdown message (today's summary), so hosts that cannot show tabs, such as the pi terminal UI, still show something useful.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `design-gate`: the approval request carries the change's proposal, specs and design as tabs, in addition to the summary message.
- `user-questions`: a confirmation card can show tabs of rendered markdown.

## Impact

- `plugins/lifecycle/src/ask.ts` (new `designTabs`), `plugins/lifecycle/extensions/lifecycle.ts` (passes the tabs to `ctx.ui.confirm`)
- `packages/session-driver/src/types.ts` (`tabs` on the confirm `HostUiRequest`)
- `packages/pi-sdk-driver/src/session-supervisor.ts` (reads `tabs` from the confirm options and forwards valid ones)
- `apps/desktop/src/features/extensions/question-card.tsx` and `apps/desktop/src/styles/main.css` (tab strip, card heading styles)
- Tests: `plugins/lifecycle/test/ask.test.ts`, a new `packages/pi-sdk-driver/test/confirm-tabs.test.mts`, `apps/desktop/tests/core/question-cards.spec.ts`, `apps/desktop/tests/core/long-dialogs.spec.ts`
