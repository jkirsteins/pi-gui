# Review log: PR #3 (new-thread-picker-add-folder)

Reviewed `git diff origin/jk...HEAD` at 1517e087. No blocking findings.

- [x] NOTE (-> backlog TASK-73): apps/desktop/src/features/threads/project-picker-menu.tsx:94-96 A mouse click on a non-focusable part of the open menu (the divider, or the popover's padding) closes the menu: focus moves to the body, so the root `onBlur` sees a null `relatedTarget`. Reproduced in Electron (18 projects, `separator.click({ force: true })` -> menu count 0). `ReviewMenu` has the same pattern, so this is consistent with the existing menus; scrollbar drag and wheel keep the menu open.
- [x] NOTE (-> backlog TASK-73): apps/desktop/src/features/threads/project-picker-menu.tsx:145-148 Activating "Add folder..." unmounts the focused item without moving focus, so focus falls to the document body (after both a pick and a cancel). Not required by any scenario; already known from verification.
