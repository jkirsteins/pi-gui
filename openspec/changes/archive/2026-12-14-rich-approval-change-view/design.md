## Context

The re-approval card (`set_stage` back to build after a reopen) and the Spec amendment card (`amend_contract` in review) both get their "Changes" tab from `designChanges()` in `plugins/lifecycle/src/design-changes.ts`. A changed requirement, scenario or review bar is a fenced `diff` block built by `diffBlock()`, a line LCS of the markdown source. The desktop draws the outline in `FoldedOutline` and `OutlinePanes` in `apps/desktop/src/features/extensions/tab-outline.tsx`, each text through `MessageMarkdown`. A fenced `diff` block renders as raw text in a `pre`.

The Plan amendment card calls `ctx.ui.confirm(title, "${reason}\n\n${diff}", { signal })` in `plugins/lifecycle/extensions/lifecycle.ts`, with the `git diff --no-index` output of `planDiff()` in `plugins/lifecycle/src/amend.ts`. It has no tabs.

Outlines travel from the plugin through pi untouched, then through `confirmTabs()` in `packages/pi-sdk-driver/src/confirm-tabs.ts`, which validates them and builds new objects. Main passes the request to the renderer unchanged.

## Goals / Non-Goals

**Goals:**

- The rendered view of a changed text: rendered markdown, one row per line, word-level marks, whole-row marks, no diff prefixes, wrapping inside the card.
- A toggle to the source `diff` block and back.
- The same view for the Spec cards (requirements, scenarios, review bar, capability text) and the Plan amendment card.
- Text outside requirements is listed (TASK-320).
- Two panes open on the reason (TASK-321).
- The plain-markdown message stays as it is.

**Non-Goals:**

- Word marks in the plain-markdown message.
- Rich diffs anywhere else in the app.
- Unfolding the "<n> unchanged lines" row.
- Splitting a plan into sections.

## Spikes

All spikes ran in `/tmp/rich-diff-spike`, outside the worktree, against the primary checkout's `node_modules`.

1. **No markdown convention can mark added words.** With the app's `react-markdown@10.1.0` and `remark-gfm`, `a ~~old~~ new` rendered `<p>a <del>old</del> new</p>`. But `a <ins>new</ins> b` rendered `<p>a &lt;ins&gt;new&lt;/ins&gt; b</p>`: the tag shows as text, because the app does not use `rehype-raw`. GFM has no inline syntax for an insertion. So the renderer needs structured data, not a markdown convention. A fenced `diff` block rendered `<pre><code class="language-diff">+- **AND** x</code></pre>`, which is today's problem.
2. **The driver drops unknown outline fields.** `groupOf()`, `itemOf()` and `detailOf()` in `confirm-tabs.ts` build new objects from known fields only. A `change` field never reaches the renderer without a driver change. `SessionExtensionDialogRecord` in `apps/desktop/contracts/desktop-state.ts` is `HostUiRequest` itself, and `apps/desktop/electron/` has no code that reads `tabs`. So main needs no change.
3. **One line of markdown parses into usable inline nodes.** `unified().use(remarkParse).use(remarkGfm).parse(line)` on ``- **WHEN** the user runs `pnpm test`, THEN ~~x~~ [l](u)`` gave `list > listItem > paragraph` with the children `strong(text "WHEN")`, `text`, `inlineCode "pnpm test"`, `text`, `delete`, `text`, `link`. `## Approach` gave `heading` depth 2. `3. third` gave an ordered `list` with `start: 3`. A line indented by four spaces, `    - **AND** nested`, gave a `code` node. So the leading spaces must be removed before parsing, and kept as an indent level.
4. **`diffArrays` works for rows and words.** `diffArrays` from `diff@8.0.4` (already a dependency of `@pi-gui/desktop`, with its own types) gave `[same WHEN the user][removed clicks][added presses Save]`. With `{ comparator }`, it matched by the comparator. An equal part's `value` holds the new side's elements only, so code that needs both sides must walk the parts with an index into each side. For two removed and two added blocks that never match (`comparator: () => false`), it gave one removed part with both old blocks, then one added part with both new blocks. So the removed rows of a stretch come before its added rows.
5. **The parser packages are already installed once.** `pnpm-lock.yaml` has one `unified@11.0.5` and one `remark-parse@11.0.0`, both used by `react-markdown@10.1.0`. Adding them as direct dependencies of `@pi-gui/desktop` at these versions adds no new package.
6. **The wrap check can fail.** In headless Chrome, a 220 pixel wide `div` with ordinary words and a long path in `code`: with `overflow-wrap: anywhere`, `scrollWidth` was 220 and `clientWidth` 220, and a `Range` over each word "approval" had one client rect. Without it, `scrollWidth` was 346 against a `clientWidth` of 220. So the e2e check (scenario "Long identifiers wrap inside the card") tells the two apart.
7. **A Playwright check with a wrong name fails.** `playwright test -g "no such test"` printed "Error: No tests found" and exited 1. A matching name exited 0.
8. **An existing test pins outline groups exactly.** "a reopened spec without requirement or scenario changes says so" in `plugins/lifecycle/test/design-changes.test.ts` uses `assert.deepEqual` on the groups. So no entry may get a `change` key with the value `undefined`.

## Review bar

The checks prove:

- The plugin's outline data: which entries get a `change`, its `before`, `after` and `note`, the listing of text outside requirements in the message, the tab and the amendment check's text, and the Plan card's tab. The message keeps its `diff` blocks.
- The driver passes a well-formed `change`, also with an empty `before`, and drops a malformed one alone.
- The row model: one row per line, the pairing of changed rows, word parts, whole rows for code blocks and tables, and the folding of far unchanged rows with the texts of the folded rows.
- On the real Electron app, in the folded layout: an item's note before its rows, the rows of one changed scenario, the `del` and `ins` elements with their line-through, underline and a set background tint that differs between the two, bold keywords and inline code, no raw markers or prefixes, the "Source diff" toggle both ways for two entries and its absence on a tab without a change, and wrapping without sideways scroll and without split words at 640 pixels.
- On the real Electron app, in two panes: the first entry selected, and a changed row with `del` and `ins` in the pane beside the list.

They leave out, as accepted risks:

- Visual quality: the exact colors, the row borders, spacing, contrast, and light and dark themes.
- Where on the card the "Source diff" button sits.
- A folded row on the real app. The row model's test checks its text.
- The Plan card on the real app. Only its data and the row model are checked.
- How headings, quotes, tables and code blocks look as rows.
- What a screen reader announces for `del` and `ins`.

## Decisions

### 1. The protocol: a text change on an outline entry

In `packages/session-driver/src/types.ts`:

```ts
/** The old and new text of an outline entry, for hosts that draw the change themselves. */
export interface HostUiTextChange {
  /** Shown before the change, such as "Moved from ADDED to MODIFIED." */
  readonly note?: string;
  readonly before: string;
  readonly after: string;
}
```

`HostUiOutlineGroup`, `HostUiOutlineItem` and `HostUiOutlineDetail` each get `readonly change?: HostUiTextChange`, with the doc comment "Drawn in place of markdown by hosts that can; markdown stays the full text." Export `HostUiTextChange` from `packages/session-driver/src/index.ts`.

The entry's `markdown` keeps the source view: today's note and `diff` block. A host without support shows it as today.

In `plugins/lifecycle/src/ask.ts`, `DesignOutline` gets the same optional field on groups, items and details: `change?: TextChange`, with `export interface TextChange { note?: string; before: string; after: string }`.

### 2. The plugin: changed entries carry their texts

In `plugins/lifecycle/src/design-changes.ts`, `toGroups()`:

- A detail of kind "Changed" gets `change: { before: s.oldText ?? "", after: s.newText ?? "" }`.
- An item of kind "Changed" whose texts differ (`!same(oldText, newText)`) gets `change: { ...(r.note ? { note: r.note } : {}), before: r.oldText ?? "", after: r.newText ?? "" }`. An item of kind "Changed" whose texts are the same gets no `change`. Its `markdown` stays the note alone, as today.
- Added and Removed items and details get no `change`.
- Never add a key with the value `undefined`. Spread the key in only when it has a value.

In `designChanges()`, the "Review bar" group gets `change: { before, after }` (the two review bar texts) next to its `markdown: bar`.

`toMarkdown()`, the message and `tab.markdown` do not change, apart from decision 3.

### 3. Text outside requirements (TASK-320)

- `Compared` becomes `{ title: string; text?: { before: string; after: string }; items: Change[] }[]`.
- In `compare()`, for each current group, read the old group's `markdown` (or `""` when the group is new). When `!same(old, current)`, set `text: { before: old, after: current }`. Emit the group when it has items or a `text`. For each gone group, compare its `markdown` with `""` the same way.
- `toGroups()`: a group with `text` gets `markdown: diffBlock(text.before, text.after)` and `change: { before: text.before, after: text.after }`. Other groups keep `markdown: ""`.
- `toMarkdown()`: right after the `**<title>**` line, a group with `text` adds the line `- Changed text outside requirements` and then `diffBlock(text.before, text.after, "  ")`.
- `NOTHING` is used only when `compared` is empty, as today. A group with only a text change makes it non-empty.
- In `plugins/lifecycle/src/amend.ts`, `amendmentChanges()` adds, right after `**<group title>**`, the line `- Changed text outside requirements` and the group's `markdown` when the group's `markdown` is not empty. So the independent amendment check sees the edit too.

### 4. The Plan amendment card

- New function in `plugins/lifecycle/src/amend.ts`:

  ```ts
  export function planChangesTab(
    reason: string,
    before: string,
    after: string,
    diff: string,
  ): DesignTab;
  ```

  It returns `{ label: "Changes", markdown: \`${reason}\n\n${diff}\`, outline: { detailNoun: { one: "change", other: "changes" }, groups: [{ title: "Why it changes", markdown: reason, items: [] }, { title: "Plan", markdown: diff, change: { before, after }, items: [] }] } }`.

- In `lifecycle.ts`, the Plan branch of `amend_contract` builds the message as today, `${reason}\n\n${diff}`, and calls `ctx.ui.confirm(title, message, { signal, tabs: [planChangesTab(reason, before, after, diff)] })`, typed like the Spec branch (`ExtensionUIDialogOptions & { tabs: unknown }`). `before` and `after` are the texts already passed to `planDiff()`, without fix rounds.

### 5. The driver

In `confirm-tabs.ts`, add:

```ts
function changeOf(value: unknown): HostUiTextChange | undefined;
```

It returns `{ before, after }`, plus `note` when present, only when `value` is an object, `before` and `after` are strings (empty allowed), and `note` is absent or a non-empty text (`isText`). Otherwise it returns `undefined`. `groupOf()`, `itemOf()` and `detailOf()` each add `change` only when `changeOf(value.change)` returns one. A malformed `change` never makes the outline malformed.

### 6. The row model

New file `apps/desktop/src/features/extensions/text-change.ts`, pure, no React. It exports:

```ts
export interface Atom {
  readonly text: string;
  /** Whitespace came before it in the source. */
  readonly space: boolean;
  readonly strong?: true;
  readonly emphasis?: true;
  readonly strike?: true;
  readonly code?: true;
}
export interface Part {
  readonly op: "same" | "removed" | "added";
  readonly atoms: readonly Atom[];
}
export interface Shape {
  readonly indent: number;
  readonly list?: "bullet" | number;
  readonly heading?: number;
  readonly quote?: true;
}
export type TextChangeRow =
  | {
      readonly kind: "same" | "removed" | "added" | "changed";
      readonly shape: Shape;
      readonly parts: readonly Part[];
    }
  | { readonly kind: "same" | "removed" | "added"; readonly block: string }
  | { readonly kind: "folded"; readonly text: string };

export function textChangeRows(before: string, after: string): TextChangeRow[];
```

Steps:

1. **Units.** Split each text on `\r?\n`. Skip blank lines. A line that starts, after at most three spaces, with three or more backticks or tildes opens a fence. The fence and every line up to and including the closing fence (same character, at least as long, nothing else on the line) form one block unit. An unclosed fence runs to the end of the text. A run of lines whose trimmed form starts with `|` forms one block unit (a table), whose source is those lines joined with `\n`. Every other line is one line unit. Each unit keeps its source and its line count.
2. **Line units to atoms.** Remove the leading whitespace and keep `indent = Math.floor(spaces / 2)`, where a tab counts as two spaces. Parse the rest with `unified().use(remarkParse).use(remarkGfm).parse(text)` (one shared processor). Take the first child of the root:
   - `list`: `shape.list` is `"bullet"`, or the list's `start` when it is ordered. Use the first paragraph of its first `listItem`.
   - `heading`: `shape.heading` is its `depth`. Use its children.
   - `blockquote`: `shape.quote` is `true`. Use its first paragraph.
   - `paragraph`: use its children.
   - Anything else, or nothing to use: the unit becomes a block unit.

   Walk the phrasing nodes with inherited marks: `strong` sets `strong`, `emphasis` sets `emphasis`, `delete` sets `strike`, `link` passes its children through with no mark. `Atom` has no field for a URL, so no link target can reach the view, and links show as plain text. A `text` node splits on `/\s+/` into words; a word gets `space: true` when whitespace came before it, also from an earlier node. `inlineCode` is one atom with `code: true`. `break` counts as whitespace. Any other node (`image`, `html`, ...) is one atom whose `text` is its source slice, from `node.position` offsets into the parsed text.

3. **Equality.** Two units are equal when both are line units with equal shapes and equal atoms, or both are block units whose sources are equal after `s.replace(/\s+/g, " ").trim()`. Two atoms are equal when `text`, `strong`, `emphasis`, `strike` and `code` are equal. `space` does not count.
4. **Row diff.** `diffArrays(oldUnits, newUnits, { comparator: equalUnits })`. Equal parts become `same` rows (from the new side). Between two equal parts, gather every removed unit and every added unit of the stretch, each in its order.
5. **Pairing in a stretch.** `diffArrays(removed, added, { comparator: similar })`, where `similar(a, b)` is true only for two line units whose common atoms (the `same` atoms of `diffArrays(a.atoms, b.atoms, { comparator: equalAtoms })`) number at least half of the larger atom count. A matched pair becomes a `changed` row with the new unit's shape. Its parts come from that atom diff: `same`, `removed` and `added`, in diff order. An unmatched removed unit becomes a `removed` row, and an unmatched added unit an `added` row, in the order of the parts. A `same`, `removed` or `added` line row has one part with the matching `op`.
6. **Block rows.** A block unit becomes `{ kind, block: source }`. A changed block is never paired, so it shows as a removed row and an added row (step 5 never matches it).
7. **Folding.** Keep every non-`same` row and every `same` row at most three rows away from one. Replace each run of other `same` rows by one `{ kind: "folded", text }` row. Let n be the sum of the line counts of its units; blank lines are not counted. `text` is `"1 unchanged line"` when n is 1, else `"${n} unchanged lines"`.

### 7. The view

New file `apps/desktop/src/features/extensions/text-change-view.tsx` exports `TextChangeView({ change }: { readonly change: HostUiTextChange })`. It memoizes `textChangeRows(change.before, change.after)` and renders:

```html
<div class="text-change">
  <p class="text-change__note">{note}</p>
  <!-- only with a note -->
  <div class="text-change__row text-change__row--{kind}" data-row="{kind}">...</div>
</div>
```

- A row with parts: a heading row gets the class `text-change__row--heading`, a list row `text-change__row--list` (a bullet row draws a bullet with CSS `::before`; an ordered row starts with the text `{start}.`), a quote row `text-change__row--quote`. `shape.indent` sets the inline style `paddingLeft: indent * 16` (pixels).
- Parts: a `same` part renders its atoms bare. A `removed` part renders them inside one `<del>`, an `added` part inside one `<ins>`. Atoms: `code` -> `<code>`; inside that, or around the text: `strike` -> `<s>`, `emphasis` -> `<em>`, `strong` -> `<strong>`. A space goes before an atom with `space: true`, except the first atom of the row.
- A block row renders `<MessageMarkdown text={block} />`, inside `<del>` for `removed` and `<ins>` for `added`, with `display: block`.
- A folded row renders its `text` with the muted text color.
- CSS in `apps/desktop/src/styles/main.css`, next to the `tab-outline` rules:
  - `.text-change { display: grid; gap: 2px; overflow-wrap: anywhere; }` and `.text-change code { white-space: normal; }`.
  - `.text-change del { text-decoration: line-through; background: color-mix(in srgb, var(--error) 14%, transparent); }`.
  - `.text-change ins { text-decoration: underline; background: color-mix(in srgb, var(--success) 14%, transparent); }`.
  - `.text-change__row--removed` and `--added` get a 2 pixel left border in `var(--error)` and `var(--success)`. `--changed` gets one in `var(--warning)`.

### 8. Where the view is used, and the toggle

- `tab-outline.tsx` gets one helper component `EntryText({ entry, source })` for a group, item or detail. When `entry.change` is set and `source` is false, it renders `<TextChangeView change={entry.change} />`. Otherwise it renders `<MessageMarkdown text={entry.markdown} />`, or nothing when the markdown is empty. Every place in `FoldedOutline` and `OutlinePanes` that renders a group's, item's or detail's `markdown` uses it. Both components get a prop `source: boolean`.
- `tab-outline.tsx` exports `hasTextChange(outline: HostUiOutline): boolean`, true when any group, item or detail has a `change`.
- `QuestionTabs` in `question-card.tsx` keeps `const [source, setSource] = useState(false)`. It wraps the tab list in a row `<div className="question-card__tab-row">`. After the tab list, inside that row and outside the `tablist`, it renders, only when `outline && hasTextChange(outline)`: `<button type="button" className="question-card__source-toggle" aria-pressed={source} onClick={() => setSource(!source)}>Source diff</button>`. It passes `source` to both outline components.

### 9. Two panes open on the first entry (TASK-321)

In `OutlinePanes`, the initial selection becomes `useState(0)`. The first entry is the first item, or the first group when that group has no items. On a "Changes" tab that is "Why it changes".

### 10. Dependencies

Run `pnpm add --filter @pi-gui/desktop unified@11.0.5 remark-parse@11.0.0` in the worktree. Only `apps/desktop/package.json` and the importer section of `pnpm-lock.yaml` change. `diff` and `remark-gfm` are already direct dependencies. Import `diffArrays` from `"diff"`.

## Risks / Trade-offs

- **A long identifier breaks inside itself.** A path longer than the row's width cannot fit on one line, so `overflow-wrap: anywhere` breaks it where it must. Ordinary words never break, and nothing scrolls sideways. This is the closest measurable reading of "without breaking words in the middle".
- **Hard-wrapped paragraphs become several rows.** A paragraph written over several source lines shows one row per line. Spec and plan files in this repository write one paragraph per line, so this is rare.
- **The pairing threshold is a heuristic.** A line that changed more than half of its words shows as a removed row and an added row instead of a changed row. Both are correct, and the second is easier to read for big rewrites.
- **The plain message keeps the raw `diff` block.** A client without rich rendering shows the same `diff` block as today. That reads correctly as markdown, as a code block.
