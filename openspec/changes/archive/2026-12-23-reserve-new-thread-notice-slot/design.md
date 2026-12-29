## Context

`NewThreadView` (`apps/desktop/src/features/threads/new-thread-view.tsx`) passes a `topNotice` to `ComposerSurface`. While `modelOnboarding.waitingForPi` is true it is a `.runtime-status` line, "Starting pi...". Otherwise it is `ModelOnboardingNoticeBanner`, which renders nothing when there is no notice. `ComposerSurface` puts `topNotice` inside `.composer__editor`, a grid with a 10 px gap. `.new-thread` uses `display: grid; align-content: center`. So every change in the line's height moves the composer by half that change.

Heights measured in the spike (window 1480 px wide):

- "Starting pi..." line: 33 px plus a 10 px margin, plus the 10 px grid gap. Button at y 597.5.
- A one-line model notice: 24 px plus the gap. Button at y 588.
- Nothing: button at y 571.
- The notice "Default model unavailable" wraps: its description is 32 px tall (two lines of 16.2 px) and the notice 57 px.

PR #212 (TASK-395) adds a wait-until-stable step to the test helper `startThreadFromSurface`. It may not be merged here. The new tests do not use that helper or any wait for a stable layout, because such a wait would hide the move.

## Goals / Non-Goals

**Goals:** the Start thread button does not move while "Starting pi..." and the model notice come and go, and a click pressed during startup is not lost.

**Non-Goals:**

- The wording of the notices.
- The open-thread view. It is not centered, so its status line moves nothing above the prompt box that matters here.
- The centered look of the New thread screen.
- Everything PR #212 fixes in tests.
- Other things above the prompt box on the New thread screen, such as the composer error banner and the refine question card. Nobody reported them moving, and they show after a user action, not during startup.

## Decisions

### 1. A fixed-height slot in `NewThreadView`

`NewThreadView` always passes this as `topNotice`:

```tsx
<div className="new-thread__notice-slot" data-testid="new-thread-notice-slot">
  {modelOnboarding.waitingForPi ? (
    <div className="runtime-status" role="status" data-testid="runtime-status">...</div>
  ) : (
    <ModelOnboardingNoticeBanner ... />
  )}
</div>
```

The inner content stays as it is today. Add to `apps/desktop/src/styles/new-thread.css`:

```css
.new-thread__notice-slot {
  height: 34px;
  display: flex;
  align-items: center;
  overflow: hidden;
}

.new-thread__notice-slot .runtime-status {
  height: 100%;
  box-sizing: border-box;
  margin: 0 auto;
}

.new-thread__notice-slot .model-onboarding-notice {
  flex: 1 1 auto;
  flex-wrap: nowrap;
  min-width: 0;
}

.new-thread__notice-slot .model-onboarding-notice__body {
  flex-wrap: nowrap;
  overflow: hidden;
}

.new-thread__notice-slot .model-onboarding-notice__description {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
```

The slot has a fixed `height`, not a `min-height`, so no content can make it grow. The status line fills the slot and loses its bottom margin, because the slot already holds its place. The rules are scoped to `.new-thread__notice-slot`, so the open-thread view does not change.

Alternatives the user rejected in discuss: move the status into the composer footer, or lay it over the composer.

### 2. A long notice keeps to one line

The slot is one line tall. A notice longer than that would either grow the slot, which moves the composer, or overflow it. The brief notice that shows during startup can be any onboarding notice, and some are long. So the notice keeps to one line: the title and the action button stay whole, and the description ends with an ellipsis.

`ModelOnboardingNoticeBanner` (`apps/desktop/src/features/settings/model-onboarding-notice.tsx`) sets `title={notice.description}` on the `.model-onboarding-notice__description` span. The full text then shows as a tooltip, so no wording is lost. The banner in the open-thread view (`composer-panel.tsx`) gets the same tooltip. Its layout does not change.

Alternative: let only a long notice grow the slot. Rejected: a long notice that shows briefly would still move the button and lose a click.

### 3. Tests sample the button box on every frame

The tests live in `apps/desktop/tests/core/new-thread-notice-slot.spec.ts`. They find the button with the selector `.new-thread .composer__actions .button--primary`, because its label changes while a thread starts.

- `startSampling(window)` runs `window.evaluate`. It starts a `requestAnimationFrame` loop that pushes the button's `getBoundingClientRect()` (`x`, `y`, `width`, `height`) into `globalThis.__boxes` while `globalThis.__sampling` is true.
- `stopSampling(window)` sets `__sampling` to false and returns `__boxes`.
- The test asserts more than 5 samples and that every sample equals the first one.

The start gate is a file named by `PI_APP_TEST_RUNTIME_START_GATE` (passed in `envOverrides`). While it exists no runtime reports ready. The test creates it before launch and removes it with `rm` to let pi start.

Fixtures:

- Scenarios 1 and 3: `seedScriptedModelAgentDir(userDataDir, server.baseUrl)` from `tests/helpers/scripted-model.ts`, with `startScriptedOpenAiServer` from `tests/helpers/scripted-openai-server.ts`, and `scrubProviderEnv: true`. The model label is `scripted-test:scripted`.
- Scenario 2: `seedAgentDir(agentDir, { withDefaultModel: false })`. The test opens `.new-thread__hint .model-selector__badge`, then clicks the button `/GPT-4o/` in `.new-thread__hint .model-selector__dropdown`, as `new-thread-composer.spec.ts` does.
- Scenario 3: after `window.mouse.down()` on the button's center, the test removes the gate, waits until `runtime-status` has count 0 and `scripted-test:scripted` shows, then calls `window.mouse.up()`. It then expects `.timeline-item--user` to contain "Say hi" and the first `.timeline-item--assistant` to contain the scripted reply. Do not use `getByText` for the reply: it matches 3 elements.
- Scenario 4: `seedAgentDir(agentDir, { withDefaultModel: false })`, then overwrite `settings.json` with `{ defaultProvider: "openai", defaultModel: "gpt-missing", enabledModels: ["openai/gpt-5", "openai/gpt-4o"] }`. The test waits until `.model-onboarding-notice__description` contains "no longer available". Then it asserts that the element's height is less than 1.5 times its computed `line-height`, and that its `title` attribute equals its `textContent`.

## Spikes

Scratch clone: `/tmp/rnts-spike`, a clone of commit `faf980f13` with `pnpm install`. Test file: `/tmp/rnts-spike-test.spec.ts`. Fix diff: `/tmp/rnts-fix.diff`.

- **Current code, all 4 tests fail.** Scenario 1: samples at y 597.5, 588 and 571, so the brief notice really shows during startup. Scenario 2: samples at y 597.5 and 588. Scenario 3: no thread starts and the prompt is still in the composer (screenshot checked). The pointer down hit the button and the release landed below it. Scenario 4: the description is 32.4 px tall with a 16.2 px line height, and it has no `title`.
- **With the fix, all 4 tests pass**, 12 of 12 with `--repeat-each=3 --workers=3`. The button stays at y 593 in every sample of scenarios 1 and 2. The long description is 16.2 px tall and the notice 24 px.
- **No regression nearby.** With the fix, `new-thread-composer.spec.ts` and `composer-responsive-actions.spec.ts` pass, 20 of 20.
- With the fix, the button sits at y 593 at all times, between the old 597.5 and 571. The screen stays centered.

## Review bar

The checks prove, in the real Electron window:

- the Start thread button's box does not change on any animation frame from "Starting pi..." until pi is ready, and while the "No default model set" notice appears and goes away;
- a press during startup and a release after pi is ready start the thread;
- a long notice description is one line tall and carries its full text as `title`.

They leave out, as an accepted risk:

- how the slot looks (spacing, color, the ellipsis itself), in light and dark mode;
- other window widths and font sizes than the test default;
- whether the tooltip shows on hover;
- notices other than "No default model set" and "Default model unavailable".

## Risks / Trade-offs

- An empty slot adds 34 px above the prompt box when nothing shows. That is the cost of a still composer. The user chose it.
- A long notice hides the end of its description behind an ellipsis. The title and the action button stay visible, and the tooltip has the full text.
