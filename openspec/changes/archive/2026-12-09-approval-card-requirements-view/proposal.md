## Why

The Specs tab of the design approval card shows the raw spec markdown. Every requirement is followed by all of its scenarios, with long WHEN/THEN lines and long "Verified by" commands. In a large change the user scrolls past dozens of scenarios to find the next requirement. The user wants to read the requirements without the scenarios in the way.

## What Changes

- **Folded scenarios (new default).** In the Specs tab, each requirement shows its name and its text. Under it, a row such as "> 3 scenarios" opens that requirement's scenarios in place and closes them again. All scenarios are closed when the tab opens. One "Expand all" button at the top opens every requirement's scenarios. It then reads "Collapse all".
- **Two panes (optional).** On the left, a list of every requirement, grouped by capability, with its scenario count. On the right, the selected requirement's text and all its scenarios. The first requirement is selected when the tab opens. The arrow keys move through the list. When the card is narrower than 640px, the card shows folded scenarios instead.
- **A setting chooses the layout.** Settings gets a new "Experimental" group with one page, "Experimental features". Its row "Spec layout in approval cards" offers "Folded scenarios" (the default) and "Two panes". The choice is kept across app restarts. It applies to every approval card's Specs tab.
- **Less spec boilerplate.** In both layouts, the Specs tab no longer shows these heading lines: the file's title line (usually "Spec Delta"), the "Purpose" heading, and the "ADDED / MODIFIED / REMOVED Requirements" headings. What stays visible:
  - The capability name, as a heading above its requirements (folded) or as a group label in the list and a small label above the selected requirement (two panes).
  - The capability's Purpose text, as muted text under the capability name (folded) or above the selected requirement (two panes).
  - Whether a requirement is changed or removed, as a small badge "Modified" or "Removed" next to its name. New requirements, the usual case, get no badge.
  - Any other text in a spec file outside a requirement, such as a "RENAMED Requirements" section, stays with its heading in the capability's text.
- **"Requirement:" and "Scenario:" prefixes are dropped** from the names in both layouts. The layout already makes clear what each name is.
- The tab label stays "Specs (N scenarios)". The Proposal and Design tabs do not change.
- Under the hood, the lifecycle plugin sends the Specs tab with a structured outline next to its markdown. The outline is a new optional, generic field on a confirmation tab. A host that does not know it still shows the markdown, as today.

Out of scope: a taller or wider card, a fold that shows only requirement names, clamped requirement text, and a table layout.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: a confirmation tab can carry an outline. The card shows an outlined tab as folded scenarios or as two panes. A new Experimental setting chooses the layout.
- `design-gate`: the approval request's Specs tab carries an outline of the change's requirements and scenarios, without the spec boilerplate headings.

## Impact

- `packages/session-driver/src/types.ts`: new optional `outline` on `HostUiTab`.
- `packages/pi-sdk-driver/src/confirm-tabs.ts`: validates and passes the outline. A malformed outline is dropped and the tab keeps its markdown.
- `plugins/lifecycle/src/ask.ts`: `designTabs()` builds the outline for the Specs tab.
- `apps/desktop/src/features/extensions/`: the card renders the two layouts. A small renderer-only preference holds the chosen layout.
- `apps/desktop/src/features/settings/`: the new Experimental settings page and its English copy in `apps/desktop/src/i18n/messages/en.ts`.
- `apps/desktop/src/styles/main.css`: styles for both layouts.
- No main-process, IPC or persisted-state change. The preference lives in the renderer's `localStorage`, like the language choice.
