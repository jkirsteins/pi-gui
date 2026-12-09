## Context

See proposal.md for why. Today the path is:

1. `designTabs()` in `plugins/lifecycle/src/ask.ts` builds the tabs as `{ label, markdown }`. The Specs tab is every spec file under a `# <capability>` heading.
2. `confirmTabs()` in `packages/pi-sdk-driver/src/confirm-tabs.ts` validates the tabs and rebuilds each one as `{ label, markdown }`. It is the only place that copies tab fields. Main and the renderer keep the request object as it is (`SessionExtensionDialogRecord` is the `HostUiRequest` itself).
3. `QuestionTabs` in `apps/desktop/src/features/extensions/question-card.tsx` renders the selected tab's markdown with `MessageMarkdown`. `MessageMarkdown` does not render raw HTML, so `<details>` in markdown is not an option.

A throwaway proof of concept built both layouts in the real Electron app. The user saw the screenshots and chose to build both, with a setting and "Folded scenarios" as the default.

## Goals / Non-Goals

**Goals:**

- The card knows nothing about OpenSpec. It renders a generic outline.
- Tabs without an outline render exactly as today.
- No main-process, IPC or persisted-state change.

**Non-Goals:**

- Keeping fold or selection state when the user switches tabs and comes back. The panel remounts on a tab switch, as today, so the state resets.
- A taller or wider card, a names-only fold, clamped text, a table.
- Translating the card's own copy. The card is not a translated surface today ("Confirm", "Cancel" are literal English). The Settings page is translated, so its copy goes through `t()`.

## Decisions

### 1. The plugin sends a structured outline; the card does not parse markdown

`HostUiTab` gets an optional `outline`. `designTabs()` fills it for the Specs tab. The tab's `markdown` stays as it is, so the existing `design-gate` scenarios and any host that ignores the outline keep working.

```ts
export interface HostUiTab {
  readonly label: string;
  readonly markdown: string;
  /** The same content as groups, items and details, for hosts that can fold it. */
  readonly outline?: HostUiOutline;
}
export interface HostUiOutline {
  /** What one detail is called, as in "3 scenarios". */
  readonly detailNoun: { readonly one: string; readonly other: string };
  readonly groups: readonly HostUiOutlineGroup[];
}
export interface HostUiOutlineGroup {
  readonly title: string;
  readonly markdown: string;
  readonly items: readonly HostUiOutlineItem[];
}
export interface HostUiOutlineItem {
  readonly title: string;
  readonly badge?: string;
  readonly markdown: string;
  readonly details: readonly HostUiOutlineDetail[];
}
export interface HostUiOutlineDetail {
  readonly title: string;
  readonly markdown: string;
}
```

Alternatives considered:

- **A small hint such as `fold: { level: 4 }`, and the card splits the markdown by heading level.** This is a smaller contract change, and the PoC did it. But the card then parses markdown headings (code fences included). It would also need OpenSpec knowledge to drop "Spec Delta" and the "ADDED Requirements" headings, and to turn MODIFIED and REMOVED into badges. The plugin already parses specs (`spec.ts`). So the plugin is the right owner of that knowledge, and structured data removes all parsing from the renderer.
- **Card detects `### Requirement:` itself.** Rejected for the same reason, and it hard-codes OpenSpec in a generic card.

### 2. A malformed outline is dropped alone

`confirmTabs()` validates the outline. A wrong outline removes only `outline` from that tab. The tab, its label and its markdown stay. This is unlike a malformed tab list, which drops every tab, because the markdown is a full fallback. When a tab has no outline, `confirmTabs()` must not add an `outline` key: the existing test compares tabs with `deepEqual`.

Shape rules: `detailNoun.one`, `detailNoun.other`, every `title` and a present `badge` are non-empty strings after trimming. Every `markdown` is a string, which may be empty. `groups` is a non-empty array. `items` and `details` are arrays, which may be empty. Anything else is malformed.

### 3. How the plugin builds the outline

A new exported function `specOutline(changeDir): HostUiOutline` in `plugins/lifecycle/src/ask.ts`. `designTabs()` sets it on the Specs tab. Rules, per spec file, in the same sorted order as the markdown:

- The group title is the capability folder name, as in the markdown's `# <capability>` heading.
- Lines are read one by one, with CommonMark code fences. A fence opens on a line with up to three spaces and then three or more backticks or tildes. It closes only on a line with up to three spaces, the same character at least as many times, and nothing else but spaces. Inside a fence, no line counts as a heading.
- Dropped lines: the first `# ` line of the file (its title), the line `## Purpose`, and lines matching `## (ADDED|MODIFIED|REMOVED) Requirements`. A `## ` line sets the current section, so later requirements know their badge.
- `### Requirement: <name>` starts an item titled `<name>`. Its badge is "Modified" under a MODIFIED section, "Removed" under a REMOVED section, and none otherwise.
- `#### Scenario: <name>` inside an item starts a detail titled `<name>`.
- Other lines go to the open detail, else to the open item's text, else to the group's text. Any other `## ` heading (for example `## RENAMED Requirements`) ends the open item and stays in the group's text, so no content is lost.
- All texts are trimmed.
- `detailNoun` is `{ one: "scenario", other: "scenarios" }`.

Spike: I scanned all 147 delta spec files under `openspec/changes/archive/` with these rules (script in `/tmp/approval-card-poc/spike/loose.mjs`). Outside requirement blocks there are only title lines (39), `## Purpose` headings (43), Purpose text (49 lines) and op headings (147 sections: 109 ADDED, 28 MODIFIED, 10 REMOVED). No other loose text exists today. So the rules drop only boilerplate. MODIFIED and REMOVED are common, which is why they keep a visible badge.

### 4. The preference lives in renderer localStorage

A new module `apps/desktop/src/features/extensions/spec-layout-preference.ts`:

- `type SpecLayout = "folded" | "outline"`, default `"folded"`.
- `SPEC_LAYOUT_STORAGE_KEY = "pi-gui:approval-spec-layout"`.
- `readSpecLayout()`: returns the stored value when it is a valid layout, else `"folded"`. It catches storage errors.
- `writeSpecLayout(layout)`: stores the value and dispatches a `window` event `pi-gui:spec-layout-change`. It catches storage errors.
- `useSpecLayout()`: `useSyncExternalStore` that subscribes to that event and to the `storage` event (other windows), with `readSpecLayout` as the snapshot.

Why not main-process state like the theme: this is a renderer-only view choice. The language setting already lives in renderer `localStorage` (`src/i18n/preference.ts`), and `tests/core/settings-language.spec.ts` proves such a value survives a restart. Main state would need a persistence field, an IPC channel, a preload method and an app-store method for no gain. It would also widen the renderer/main boundary that `AGENTS.md` asks to keep tight.

### 5. Settings: a new "Experimental" group with one page

- New entry at the end of `SETTINGS_SECTIONS` in `settings-sections.tsx`: id `"experimental"`, title key `settings.nav.experimental` ("Experimental features"), group key `settings.group.experimental` ("Experimental"), icon `SparkIcon`, keywords `["experimental", "approval", "spec", "scenarios", "layout", "two panes", "folded"]`, description key `settings.section.experimental.description` ("Try features that may change or go away."), `needsWorkspace: false`. Groups render in order of first appearance, so the nav reads App, Agent, Experimental, then Customize.
- New `settings-experimental-section.tsx` with one `SettingsGroup` and one `SettingsRow`:
  - title `settings.experimental.specLayout.title` = "Spec layout in approval cards"
  - description `settings.experimental.specLayout.description` = "How the Specs tab of a design approval shows requirements and their scenarios."
  - control `SettingsSegmented` with label `settings.experimental.specLayout.label` = "Spec layout", and options `folded` -> `settings.experimental.specLayout.folded` = "Folded scenarios", `outline` -> `settings.experimental.specLayout.outline` = "Two panes".
  - It reads `useSpecLayout()` and writes with `writeSpecLayout()`. It needs no props from `SettingsView`.
- Add `"experimental"` to the command palette's settings list in `palette-actions.tsx`, so "Settings: Experimental features" works like the other pages.
- The copy goes only into `messages/en.ts`. Other locales fall back to English, as `src/i18n/AGENTS.md` describes.

### 6. Folded layout (A)

- New component `FoldedOutline` in `apps/desktop/src/features/extensions/tab-outline.tsx`.
- A sticky bar at the top of the scroll area holds one button: "Expand all" when any item with details is closed, "Collapse all" when all are open.
- For each group: an `h3` with the title, then the group text with `MessageMarkdown` in muted, smaller text (when non-empty).
- For each item: an `h4` with the title and the badge in a `<span className="tab-outline__badge">`, then the item text with `MessageMarkdown`.
- For an item with details: a `<button type="button" aria-expanded aria-controls>` with a chevron (`ChevronRightIcon`, rotated when open) and the text `"<n> <noun>"`. The noun is `one` when n is 1, else `other`. The controlled region is always rendered, with the `hidden` attribute while closed, so `aria-controls` always points at an element. Each detail is an `h5` title and its text.
- This is the WAI-ARIA disclosure pattern. Native buttons give Enter and Space. The PoC confirmed this in Electron.

### 7. Two-pane layout (B): a list box, not a nested tablist

- New component `OutlinePanes` in the same file.
- Left: `role="listbox"` with `aria-label="Requirements"`. Each group is a `role="group"` with `aria-labelledby` pointing at its visible title. Each item is a `role="option"` with `aria-selected`, its title, its badge and its detail count. The count shows for every item, also "0 scenarios". A group without items (for example a capability with only a RENAMED section) has no `role="group"` wrapper. It is one `role="option"` directly in the list box, showing the group title, so its text can be selected and read. The first option that is an item is selected when the tab opens, or the first option when no group has items. Focus is a roving `tabIndex` (0 on the selected option, -1 on the others). ArrowUp, ArrowDown, Home and End move the selection and the focus, and do not wrap. Selection follows focus. Click selects.
- Right: a `role="region"` that is focusable (`tabIndex={0}`) and scrolls on its own. It is labelled by the selected item's `h4`. It shows the group title as a small label, the group text (muted), the `h4` title with badge, the item text, a small label `"<n> <noun>"`, and each detail as an `h5` and its text in a tinted box. For a selected group without items, it shows the group title as the `h4` and the group text, without the small label. The region is keyed by the selected index, so it remounts and starts at the top on every new selection.
- The card body gets a fixed height of `min(45vh, 480px)` in this layout (today's max height), so both panes scroll inside it. The PoC showed that a taller card pushes the message box off screen.

Why a list box: the PoC used a vertical tablist. A tablist may only own `tab` elements, so its capability labels were invalid ARIA. It would also nest a tablist inside the card's Proposal/Specs/Design tabpanel, which screen readers announce confusingly. A list box supports labelled `group` children, which matches requirements grouped by capability.

### 8. Narrow fallback by the body's own width

`OutlinePanes` is shown only when the card body is at least 640 pixels wide. A `ResizeObserver` on the body element measures it. Below that, `FoldedOutline` is shown. The window width is the wrong signal. The spike measured the body width at a window height of 800:

| window width | 640 | 700 | 760 | 820 | 900 | 980 | 1100 | 1280 | 1480 |
| ------------ | --- | --- | --- | --- | --- | --- | ---- | ---- | ---- |
| body width   | 570 | 630 | 690 | 530 | 610 | 690 | 798  | 886  | 886  |

The sidebar becomes a drawer below about 800 pixels, so an 820-wide window has a narrower card than a 760-wide one. At 640 pixels the list gets about 200 pixels and the detail pane about 440, which the PoC showed is still readable. The narrow-window test uses a 640-wide window (body 570), well under the limit.

### 9. Where the code goes

- `QuestionTabs` picks the renderer: a tab with `outline` renders `OutlinedTab`, which reads `useSpecLayout()` and the body width and renders `FoldedOutline` or `OutlinePanes`. Any other tab renders `MessageMarkdown` as today.
- Styles go in `main.css` next to `.question-card__*`, under a `.tab-outline` prefix, with the tokens from `tokens.css` (`--overlay-*`, `--border-*`, `--focus-ring`, `--text-*`, `--muted`). The PoC styles in `/tmp/approval-card-poc/poc-edits.diff` are a starting point.

## Risks / Trade-offs

- [Fold and selection state reset on a tab switch] -> Accepted. It matches how panels behave today. It can be added later by keeping state in `QuestionTabs`.
- [Find in page does not see folded details] -> Accepted. "Expand all" shows everything.
- [The Specs tab is now sent twice, as markdown and as outline] -> Specs are a few tens of kilobytes at most. The request is sent once per approval.
- [Linux CI may lay out a few pixels differently] -> The tests use widths far from the 640-pixel limit (body 886 and 570).
- [The e2e runner and the driver test fail inside a pi thread] -> Inherited `PI_GUI_PROCESS_ROLE=runtime` makes the catalog refuse writes. tasks.md tells the implementer which variables to unset. CI does not set them.

## Spikes run

- Both layouts were built in a throwaway copy (`/tmp/approval-card-poc/repo`) and rendered in Electron with the `pi-runtime-process` spec (27 requirements, 74 scenarios) and the `offer-merge-when-ready` spec (3 requirements, 6 scenarios). Screenshots are in `/tmp/approval-card-poc/screenshots/`. Both fit the card at 1480x980 and 1280x800.
- A Playwright check in the copy confirmed Enter and Space on the fold buttons and arrow, Home and End keys in the list.
- Card body width at nine window widths (table above).
- The archive scan for text outside requirement blocks (decision 3).
- `node plugins/lifecycle/bin/check.mjs <file> "<name>"` works for `packages/pi-sdk-driver/test/confirm-tabs.test.mts` after `pnpm --filter "@pi-gui/pi-sdk-driver..." run build`, and exits 1 for an unknown test name.
