
## Review fix round 1

All three findings are accepted under rule 3: each is a failure the review bar covers ("inside the window", "scroll inside the card", "still answers the question"), and the reviewer ran the current check against it and the check passed. The contract does not change: the scenario text and its Verified by command stay the same, and the test keeps its name "a design approval card keeps Confirm, Send, Cancel and the message box on screen". All edits are in `apps/desktop/tests/core/long-dialogs.spec.ts`. The CSS rule does not change.

- [x] RF1.1 (rule 3, horizontal bounds) In `expectInsideWindow`, after the two `box.y` checks, read `const innerWidth = await window.evaluate(() => globalThis.window.innerWidth);` and add `expect(box.x).toBeGreaterThanOrEqual(0);` and `expect(box.x + box.width).toBeLessThanOrEqual(innerWidth);`. Every caller in the file gets the check. Before the fix it misses the failure: the reviewer's probe `horizontal.spec.ts` stretched the message box 35px past the right edge and the test passed.
- [x] RF1.2 (rule 3, user scrolling) Add a helper below `expectInsideWindow`:
  ```ts
  async function wheelToEnd(window: Page, scroller: ReturnType<Page["locator"]>) {
    await scroller.hover();
    await expect
      .poll(
        async () => {
          await window.mouse.wheel(0, 2000);
          return scroller.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1);
        },
        { timeout: 15_000 },
      )
      .toBe(true);
  }
  ```
  In the test, replace both `body.evaluate((el) => { el.scrollTop = el.scrollHeight; })` calls (after "Expand all" and after opening Design) with `await wheelToEnd(window, body);`. Keep the `toBeInViewport` checks that follow. Do not change the other tests in the file. Before the fix the test sets `scrollTop` itself, which works even with `overflow-y: hidden`, so a body the user cannot scroll passed (reviewer probe `wheel.spec.ts`).
- [x] RF1.3 (rule 3, affirmative answer) Ask the question through a real project extension, so the test can read the answer the asker got. This is the pattern the text prompt tests in the same file already use.
  - Add `function approvalExtensionSource(): string`. It returns extension source text that registers the command `approve-design`. The handler runs `const confirmed = await ctx.ui.confirm("Approve design: long approval", "Summary", { tabs: TABS });` and then `ctx.ui.notify("Approval answered " + confirmed, "info");`. Build `TABS` as `${JSON.stringify(tabs)}` inside the returned template string, where `tabs` is the same array the test passes today: `{ label: "Proposal", markdown: "Short proposal" }`, `{ label: "Specs (20 scenarios)", markdown: "Specs markdown", outline: approvalOutline() }`, `{ label: "Design", markdown: design }`. Move the `design` constant to module level so the source function can use it.
  - In the test: create the workspace with `makeWorkspace("long-dialogs-approval")`, call `await writeProjectExtension(workspacePath, "approve-design.ts", approvalExtensionSource())`, then launch with `initialWorkspaces: [workspacePath]`. Keep `createNamedThread`, the localStorage line and `setWindowSize` in their current order. Remove the `emitTestSessionEvent` call. In its place, fill the composer with `"/approve-design "`, press Enter, and `await expect(card).toBeVisible()`.
  - After `answerCard(window, "Confirm", undefined, card)` keep the two existing checks and add `await expect(window.getByTestId("extension-notices")).toContainText("Approval answered true");`. Cancel resolves the confirm with `false`, so this check fails when Send cancels. Before the fix the test checked only that the card and the pending request were gone, which Cancel also does (reviewer probe `cancel.spec.ts`).
  - Remove imports that become unused.
- [x] RF1.4 Prove each new check fails. Make three scratch copies of the fixed `long-dialogs.spec.ts` in `/tmp/task103-review.i011xq/tests/` named `horizontal-rf1.spec.ts`, `wheel-rf1.spec.ts` and `cancel-rf1.spec.ts`. Rewrite their `../helpers/...` imports to the absolute worktree paths, as the reviewer's probes do. Insert into the design approval test the same snippet the reviewer's probe of that name inserted (`horizontal.spec.ts`: the `addStyleTag` and `scaleX` stretch of `question-card-text`, right after `const card = ...`; `wheel.spec.ts`: the `overflow-y: hidden !important` style tag, at the same place; `cancel.spec.ts`: the Send-to-Cancel redirect, right before `answerCard`). Run each with `pnpm exec playwright test -c /tmp/task103-review.i011xq/playwright.config.ts <file> -g 'a design approval card'`. Each must exit non-zero, on the new x check, the `wheelToEnd` poll, and the "Approval answered true" check. Put the three commands and their failure lines in the commit message. The scratch copies stay outside the worktree.
- [x] RF1.5 Run the scenario's Verified by command, then the whole file `apps/desktop/tests/core/long-dialogs.spec.ts` with the same env prefix. Both must pass. If another test in the file fails on the new x check, stop and report it to the lead with the failing element and its box. Do not loosen the check.

Refuted: none.
