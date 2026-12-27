## Context

The desktop pill row (`apps/desktop/src/features/conversation/task-pills.tsx`) shows a `ModelMarkBadge` after the label of every pill whose role is not "lead". The marks come from `use-task-threads.ts`: `modelMark(session.config?.provider ?? session.modelProvider)`. The map and the labels live in `apps/desktop/src/features/threads/model-mark.ts`. The glyphs live in `model-mark-glyph.tsx` and `model-mark-logos.ts`.

The desktop pill row comes from `taskThreadsOf` in `apps/desktop/contracts/task-threads.ts`. It holds only the lead, the workers and the helpers. The desktop has no "Workflow" pill and no workflow subtask-lead pills ("TASK-30.1"). Those exist only on the phone, built from `workflow_threads` and `workflow_thread`.

The phone gets pills as `TaskThread` (`crates/pi-remote-protocol/src/envelope.rs`). The core turns them into `PillView` in `pills_view` (`crates/pi-remote-core/src/mirror.rs`). The iOS row draws them in `apps/ios/Pi/Views/TaskPillRow.swift`.

## Goals / Non-Goals

**Goals:**

- A phone worker or helper pill shows the same mark the desktop shows for that thread.
- The Lead pill, the Workflow pill and subtask-lead pills show no mark.
- VoiceOver reads "Claude model", "OpenAI model" or "Model".
- An older desktop keeps working; its pills show no mark.

**Non-Goals:**

- Marks in the phone's thread list rows.
- Any desktop UI change.
- Changes to status marks, labels, selection, scrolling or taps.

## Decisions

### The protocol carries the provider, the core maps it

`TaskThread` gets `provider: Option<String>` with `#[serde(default, skip_serializing_if = "Option::is_none")]`. The provider is plain data the desktop already has. The mapping to a mark lives in one place on the phone side: the core. Swift does no mapping.

Alternative: send the mark itself. Rejected: it puts a UI concept into the protocol and the brief asks for the mapping in the core.

### The projection fills `provider` in `ownPill`

`ownPill` in `phone-projection.ts` builds the pills of `task_threads` and the "Workflow" pill. It sets `provider` to `entry.session.config?.provider ?? entry.session.modelProvider` when that is defined. Workflow subtask-lead pills are built elsewhere in `workflowFields` and get no `provider`. The core ignores `provider` on the Workflow pill anyway.

### The core decides which pills get a mark

`PillView` gets `model_mark: Option<ModelMarkView>`, where `ModelMarkView` is a new unit enum `Claude | Openai | Generic` (Facet, `#[repr(C)]`, like `ThreadIndicatorView`). In `pills_view`:

- Pills from `lead.task_threads` whose id is not `lead.id` get `model_mark(pill.provider)`.
- The lead's own pill, pills from `workflow_threads` and the "Workflow" pill get `None`.

`model_mark(provider: Option<&str>) -> Option<ModelMarkView>` maps "anthropic" and "claude-bridge" to `Claude`, "openai" and "openai-codex" to `Openai`, any other string to `Generic`, and `None` to `None`. This mirrors `modelMark` on the desktop.

Desktop subtask-lead pills: the desktop has none. A subtask-lead pill stands for a lead, and the desktop never marks a lead. So the phone shows no mark on them.

### The iOS glyphs are SVG assets

Three image sets go into `apps/ios/Pi/Assets.xcassets`, each with one SVG and `preserves-vector-representation: true`:

- `ModelMarkClaude`: `CLAUDE_LOGO_PATH` from `model-mark-logos.ts`, viewBox `0 0 24 24`, fill `#D97757`, rendering intent `original`.
- `ModelMarkOpenAI`: `OPENAI_LOGO_PATH`, viewBox `0 0 24 24`, fill `#000`, `fill-rule="evenodd"`, rendering intent `template`.
- `ModelMarkGeneric`: the two generic paths from `model-mark-glyph.tsx`, viewBox `2.5 2.5 15 15`, `fill="none"`, stroke `#000`, the same stroke widths and line join, rendering intent `template`.

Template images take the pill's foreground colour, like `currentColor` on the desktop. The mark is 12 by 12 points, like the desktop.

### The mark is an overlay, not part of the button label

The pill's `Button` has an explicit accessibility label (the pill label). SwiftUI merges a button's children into that one element, so a mark inside the label would not be its own element. The existing tests also read `pill.label` as "Designer", so the label cannot change.

So `pillButton` puts a clear 12 by 12 placeholder after the label text, inside the button label. The glyph is an `.overlay(alignment: .trailing)` on the button, padded by `Theme.Space.md` to sit on the placeholder. The overlay has `.allowsHitTesting(false)`, so a tap on it reaches the button. It has its own accessibility label and the identifier `pill-<id>-model-mark`.

### Demo providers

In `crates/pi-remote-core/src/demo.rs`, the `demo-5` "Lead" and `demo-6` "Designer" pills get the provider "claude-bridge". The `demo-7` "Implementer" pill gets "openai-codex", and the `demo-10` helper pill gets "openrouter". Every other pill has no provider. The Lead pill has a provider on purpose, to show that the lead stays unmarked.

## Spikes

- `xcrun actool --compile` on a catalog with one SVG image set (`preserves-vector-representation: true`, `template-rendering-intent: template`, viewBox `2.5 2.5 15 15`), platform iphonesimulator, minimum target 17.0: it compiled to `Assets.car` with no warnings. The app targets iOS 18.0, so SVG image sets work.
- Read `taskThreadsOf` and `task-pills.tsx`: the desktop row has only lead, workers and helpers, and marks every non-lead pill. No Workflow or subtask-lead pill exists on the desktop.
- Overlay spike: a minimal SwiftUI app with an XCUITest in `/tmp/pill-overlay-spike` (iOS 27.0 simulator, Xcode 27). It has a plain-style `Button` with `.accessibilityLabel("Designer")`, `.accessibilityValue("running")` and the identifier `pill-d`. Its label holds a status dot, the text and a clear 12 by 12 placeholder. The button has an `.overlay(alignment: .trailing)` image, padded 12 on the trailing side, with `.allowsHitTesting(false)`, `.accessibilityLabel("Claude model")` and the identifier `pill-d-model-mark`. The test passed:
  - The mark is its own element: an image (`elementType` 43) with the label "Claude model".
  - The button keeps its label "Designer" and its value "running" (`elementType` 9, button).
  - The mark's frame (237, 460, 12 by 12) lies inside the pill's frame (140.5, 451.8, 121.3 by 29.3), right of its centre.
  - `mark.tap()` triggered the button's action, and so did a tap on the pill.

## Risks / Trade-offs

- A worker whose thread has no provider at all shows the generic mark on the desktop (`modelMark(undefined)`) and no mark on the phone. The projection cannot tell "unknown" apart from "older desktop" without a second field. This is rare: it needs a session with neither live config nor a saved provider. Accepted.
- The Claude orange is drawn from the SVG fill. No check reads colours.

## Review bar

The checks prove:

- The protocol round-trips `provider` and leaves it out when absent.
- The projection fills `provider` from `config.provider`, then `modelProvider`, on task pills.
- The core maps every provider in the desktop map, an unknown provider and a missing one, and gives no mark to the lead's own pill, the Workflow pill and subtask-lead pills.
- The iOS pill shows the mark as its own element with the right accessibility label, inside the pill and right of its centre, keeps its label, and a tap on the mark opens the thread. The Lead and Workflow pills show no mark element. The demo shows a generic mark.

The checks leave out (accepted risk):

- The look of the glyphs: shape, colour, size and exact position. No check compares pixels or reads the Claude orange.
- VoiceOver speech itself; the checks read the accessibility label only.
