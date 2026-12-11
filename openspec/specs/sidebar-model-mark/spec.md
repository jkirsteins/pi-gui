# sidebar-model-mark Specification

## Purpose

Shows on each child thread row in the sidebar which vendor's model the thread runs on, so the user can tell Claude workers from OpenAI workers at a glance.

## Requirements

### Requirement: Providers map to a vendor mark

The system SHALL show the Claude mark for a thread whose model provider is `anthropic` or `claude-bridge`, the OpenAI mark for provider `openai` or `openai-codex`, and the generic mark for any other provider and when the provider is not known.

#### Scenario: Provider to mark

- **WHEN** the mark is looked up for providers `anthropic`, `claude-bridge`, `openai`, `openai-codex`, `kimi-coding`, `openrouter` and no provider
- **THEN** the results are Claude, Claude, OpenAI, OpenAI, generic, generic and generic
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/model-mark.spec.ts --grep "providers map to the Claude mark, the OpenAI mark or the generic mark"`

### Requirement: Child thread rows show the mark

The system SHALL draw the mark on the sidebar row of every child thread, labelled "Claude model", "OpenAI model" or "Model" for assistive technology, and SHALL draw no mark on top-level thread rows. A child thread whose saved session has not recorded a model provider SHALL show the generic mark. The mark SHALL follow the thread's current model, and SHALL be known at launch from the thread's saved session without the thread being opened.

#### Scenario: Marks at launch

- **WHEN** the app launches with a parent thread whose saved session selected `claude-bridge/claude-opus-5-5`, and six child threads under it whose saved sessions last selected `claude-bridge/claude-sonnet-5-5`, `anthropic/claude-sonnet-5-5`, `openai-codex/gpt-6.2-sol`, `openai/gpt-5`, `kimi-coding/kimi-k2`, and no model at all, and the parent is expanded without opening any child
- **THEN** the two Claude-provider children each show one mark labelled "Claude model", the two OpenAI-provider children each show one mark labelled "OpenAI model", the `kimi-coding` child and the child with no model each show one mark labelled "Model", and the parent's row shows no mark
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "child threads show the mark of their saved model at launch"`

#### Scenario: Mark follows a model change

- **WHEN** the app is open, a child thread shows the Claude mark, and that thread's model is switched to a model of provider `openai` through the composer's model picker
- **THEN** the child's row shows the mark labelled "OpenAI model" and no longer the Claude mark
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "a child thread's mark follows a model change"`

### Requirement: Marks are the real vendor logos

The Claude mark SHALL be the Claude spark logo and the OpenAI mark SHALL be the OpenAI blossom logo, both drawn from path data vendored unchanged from `@lobehub/icons-static-svg` 1.107.0 (`icons/claude-color.svg` and `icons/openai.svg`, MIT license). The logos SHALL be bundled with the app and SHALL NOT be fetched over the network.

#### Scenario: Vendored logo paths are the upstream logos

- **WHEN** the vendored Claude and OpenAI path data is hashed with SHA-256
- **THEN** the Claude hash is `7c9c195500ec3caed3a183d8f8758a2252955ee76af691b3fc5c20b3cd8caa58` and the OpenAI hash is `417519aa39cd4e2360a6c20e5ba802c1e3ee6a38eb8220b02ae8523e1897b21f`, the hashes of the `d` attribute in the upstream files
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/model-mark.spec.ts --grep "vendored logo paths are the upstream logos"`

#### Scenario: Rows draw the vendored logos

- **WHEN** the app launches with the six child threads of "Marks at launch" and the parent is expanded
- **THEN** every "Claude model" mark contains exactly one path whose `d` attribute equals the vendored Claude path, and every "OpenAI model" mark contains exactly one path whose `d` attribute equals the vendored OpenAI path
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "child rows draw the vendored logos"`

### Requirement: Mark colors

The Claude logo SHALL be filled with `#D97757` in every theme. The OpenAI logo SHALL be filled with the theme's strong text color, so it is dark on the light theme and light on the dark theme. The generic mark SHALL use the theme's muted soft color (`--muted-soft`), like the row's timestamp.

#### Scenario: Claude logo uses its brand color

- **WHEN** the app shows the launch fixture's two Claude-provider children, first in the light theme and then in the dark theme
- **THEN** in both themes the computed fill of each Claude logo path is `rgb(217, 119, 87)`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "mark colors follow the brand and the theme"`

#### Scenario: OpenAI logo follows the theme

- **WHEN** the app shows the launch fixture's two OpenAI-provider children, first in the light theme and then in the dark theme
- **THEN** the computed fill of each OpenAI logo path has a WCAG relative luminance below 0.2 in the light theme and above 0.6 in the dark theme
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "mark colors follow the brand and the theme"`

#### Scenario: Generic mark is muted

- **WHEN** the app shows the launch fixture's `kimi-coding` child and its child with no model, first in the light theme and then in the dark theme
- **THEN** in both themes the computed stroke of each generic mark path equals the computed color of an element styled `color: var(--muted-soft)`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "mark colors follow the brand and the theme"`

### Requirement: Mark sits beside the trailing icons

The system SHALL draw the mark on the right side of its row, after the title and before the row's trailing icons. The mark SHALL sit just left of the worktree arrow when the row has one, and just left of the time otherwise. The mark's vertical center SHALL match the vertical center of the worktree arrow and of the time, on one-line rows and on rows with a second line. The mark's center and the icons' centers are the middles of their element boxes.

#### Scenario: Mark is centered with the trailing icons

- **WHEN** the app shows the six child threads of "Marks at launch" (one-line rows without a worktree), plus a child titled `TASK-147: Task worker` in the parent's folder and a child titled `TASK-148: Worktree worker` in a git worktree of that folder, both showing their task ID on a second line
- **THEN** on every child row the mark's vertical center is within 1px of the time's vertical center, and on the worktree child also within 1px of the worktree arrow's vertical center; the gap from the mark's right edge to the worktree arrow's left edge (on the worktree child) or to the time's left edge (on the other children) is between 0px and 8px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "the mark is centered with the trailing icons"`

### Requirement: Mark stays visible without overlapping

The mark SHALL stay visible when the row is hovered and when the row has keyboard focus. In both states the mark SHALL NOT overlap the worktree arrow, the time, or a visible pin or archive button. A title too long for the row SHALL end with an ellipsis before the mark.

#### Scenario: Mark on hover and focus

- **WHEN** the app shows a child thread in a git worktree whose title is too long for the sidebar, and its row is first hovered, and then given keyboard focus on its select button with the pointer moved away
- **THEN** in both states the mark has a non-zero box, computed `visibility: visible` and computed `opacity: 1`; its right edge is at or left of the left edges of the worktree arrow and of every pin or archive button with computed `visibility: visible`; and the title's text is cut (`scrollWidth > clientWidth`, `text-overflow: ellipsis`) with the title's right edge at or left of the mark's left edge
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "the mark stays visible on hover and focus"`
