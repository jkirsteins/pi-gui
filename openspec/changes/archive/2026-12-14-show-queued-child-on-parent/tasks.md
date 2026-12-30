# Tasks

## 1. Status logic

- [x] 1.1 In `apps/desktop/tests/unit/thread-groups.spec.ts`, write the test "nested turn-gate waits mark the parent" exactly as in the scenario "Nested turn-gate waits in the status logic". Use `indicatorsFor`, `session` and `link` as "status mark priority with nested threads" does. Set a wait with `turnWait: "slot"` or `turnWait: "load"` on the session, an open question with the `askingIds` argument, and the "[Ready]" case with the title "[Ready] Parent". Run it and see it fail
- [x] 1.2 In `apps/desktop/src/features/threads/thread-groups.ts`, change `threadIndicator()` as in design.md decision 1. Run the new test and every test in `thread-groups.spec.ts`, and verify they pass

## 2. Sidebar tooltip

- [x] 2.1 In `apps/desktop/tests/core/turn-gate.spec.ts`, write the test "a parent shows its queued child's mark" after "a child started over the limit waits visibly and starts when a slot frees". Copy its setup: `startRig` with `{ settings: { cap: 1 } }`; "Ask A" held on `releaseA` (a notice gets "Noted."); "Ask C" held on `releaseC`; the brief gets "Child reply". Steps: create "Thread A" and "Thread C"; `userSend` "Ask A" and poll A running; `create_child_thread` from A and expect `deliveryStatus` "waiting"; `userSend` "Ask C" and poll C running; resolve `releaseA` and poll A idle; poll the child's `turnWaitOf` to be "slot". Then check the scenario's THEN lines on `sidebarRow(rig, "Thread A")` before and after `expandChildren(rig, "Thread A")`, and the child row with `sidebarRow(rig, child.title)`. Then resolve `releaseC`, poll until the child has an assistant message, and expect the A row `not.toHaveAttribute("data-sidebar-indicator", "slot")`. Resolve both deferreds and close the rig in `finally`. Run it and see it fail
- [x] 2.2 In `apps/desktop/tests/core/turn-gate.spec.ts`, write the test "a parent shows its child's high-load pause" after "a busy machine pauses a scheduled run and a reviewer, then resumes them". Copy its setup: `startRig` with `{ settings: { loadPauseEnabled: true } }`; "Ask A" held on `releaseA` (a notice gets "Noted."); the brief `"Role: reviewer | Effort: high | Task: Check"` gets "Reviewer reply". Steps: create "Thread A"; `userSend` "Ask A" and poll A running; `feedLoad(rig, 2.5, 0)`; `create_child_thread` from A with the reviewer brief and expect `deliveryStatus` "waiting"; poll the child's `turnWaitOf` to be "load"; resolve `releaseA` and poll A idle. Then check the scenario's THEN line on `sidebarRow(rig, "Thread A")`. Then `feedLoad(rig, 1.0, 100)` and `feedLoad(rig, 1.0, 160)`, poll until the child has an assistant message containing "Reviewer reply", and expect the A row `not.toHaveAttribute("data-sidebar-indicator", "paused")`. Resolve `releaseA` and close the rig in `finally`. Run it and see it fail
- [x] 2.3 Add the two keys to `apps/desktop/src/i18n/messages/en.ts` and pick the tooltip in `apps/desktop/src/features/threads/sidebar.tsx` as in design.md decision 2. Run both new e2e tests, "a child started over the limit waits visibly and starts when a slot frees" and "a busy machine pauses a scheduled run and a reviewer, then resumes them", and verify all four pass

## 3. Checks

- [x] 3.1 Run `openspec validate show-queued-child-on-parent --strict`, `pnpm typecheck`, and eslint and prettier on the changed files, and verify they pass. `pnpm check` as a whole fails on files this change does not touch (format:check, lint in epic-workflow, lag-workload and workflow-plan specs, and the json-catalog-store baseline test)

## Review fix round 1

- [x] RF1.1 (finding 1, rule 1: the titled slot and paused marks never get the pointer, because `.session-row__leading` sets `pointer-events: none`, so their tooltips cannot show) In `apps/desktop/src/styles/sidebar.css`, directly after the `.session-row__status { display: block; }` rule, add:
  ```css
  .session-row__status[title] {
    pointer-events: auto;
  }
  ```
  Change nothing else in CSS or in `sidebar.tsx`. The rule covers every titled mark (waiting, slot, paused, ready), own or nested, so the own-wait and "Waiting for your answer" tooltips start to work too, at no extra cost. The untitled running mark keeps `pointer-events: none`. Row clicks and drag keep working: the mark is a descendant of the `.session-row__select` button, so `pointerdown` and `click` on the mark bubble to the button's `onClick` and drag listeners. A spike in the repository's Electron (`/tmp/pe-spike/main.js`) showed this: without the rule `elementFromPoint` at the mark's center returns the button; with it, it returns the mark, and `pointerdown` and `click` still reach the button.
- [x] RF1.2 (finding 2, rule 3: the checks count a matching `title` anywhere in the row, so a hidden span with the title passes) In `apps/desktop/tests/core/turn-gate.spec.ts`, add after `sidebarRow()`:
  ```ts
  async function titleUnderPointer(row: Locator, markClass: string): Promise<string | null> {
    return row.locator(`.session-row__leading .${markClass}`).evaluate((mark) => {
      const box = mark.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return hit === mark ? mark.getAttribute("title") : null;
    });
  }
  ```
  Change line 1 to `import { expect, test, type Locator, type Page } from "@playwright/test";`. Then:
  - In "a parent shows its queued child's mark", in `checkParent`, replace the two `toHaveCount` lines on `parentRow` with `await expect.poll(() => titleUnderPointer(parentRow, "session-row__status--slot")).toBe("A child thread is waiting for a free slot");`. Replace the child row's title check with `await expect.poll(() => titleUnderPointer(childRow, "session-row__status--slot")).toBe("Waiting for a free slot");`.
  - In "a parent shows its child's high-load pause", replace the two `toHaveCount` lines on `parentRow` with `await expect.poll(() => titleUnderPointer(parentRow, "session-row__status--paused")).toBe("A child thread is paused - high load");`.
    Prove the tests: before RF1.1, run both scenarios' Verified by commands and see both fail (the poll gets `null`). After RF1.1, see both pass. Then, in a scratch edit, move the child title in `sidebar.tsx` onto a separate `<span hidden>` next to the mark, see both fail, and revert. Also run "a child started over the limit waits visibly and starts when a slot frees" and "a busy machine pauses a scheduled run and a reviewer, then resumes them", and `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity`, and verify they pass. Commit the CSS, the test and the spec edits under `openspec/changes/show-queued-child-on-parent/` together.
- [x] RF1.3 (amendment check: the reworded scenarios must keep the approved count checks) In `apps/desktop/tests/core/turn-gate.spec.ts`, keep the `titleUnderPointer` polls from RF1.2 and add back, right before each of them on `parentRow`, the two count assertions:
  - In "a parent shows its queued child's mark", inside `checkParent`: `await expect(parentRow.locator('[title="A child thread is waiting for a free slot"]')).toHaveCount(1);` and `await expect(parentRow.locator('[title="Waiting for a free slot"]')).toHaveCount(0);`
  - In "a parent shows its child's high-load pause": `await expect(parentRow.locator('[title="A child thread is paused - high load"]')).toHaveCount(1);` and `await expect(parentRow.locator('[title="Paused - high load"]')).toHaveCount(0);`
    Leave the child row check as RF1.2 made it. Run both scenarios' Verified by commands and verify they pass. Commit the test with the spec edits under `openspec/changes/show-queued-child-on-parent/`.
