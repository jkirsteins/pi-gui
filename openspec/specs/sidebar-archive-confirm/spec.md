# sidebar-archive-confirm Specification

## Purpose

TBD - created by archiving change confirm-sidebar-archive-unfinished. Update Purpose after archive.

## Requirements

### Requirement: Sidebar archive icon confirms a thread that is not done

When the user clicks the archive icon on a sidebar thread row whose title has no `Done`, `Merged` or `Closed` stage, the system SHALL show the native confirm dialog `Archive "<title>"? It is not done.`, with the title as the row shows it, and SHALL archive only on OK. A finished thread SHALL archive at once. Other archive paths SHALL NOT ask.

#### Scenario: A thread that is not done asks first, and follows the answer

- **WHEN** the sidebar shows a plain thread "Plain chat" and a thread "[Build] Ship the pill", and the user clicks the archive icon on each row, pressing Cancel on the first dialog for each and OK on the second
- **THEN** the dialog messages are `Archive "Plain chat"? It is not done.` and `Archive "Ship the pill"? It is not done.`, after Cancel the thread is still in the sidebar's active list and not archived in the desktop state, and after OK the thread is archived
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-archive-confirm.spec.ts -g "the archive icon asks before archiving a thread that is not done"`

#### Scenario: A finished thread archives in one click

- **WHEN** the sidebar shows threads "[Done] Ship it", "[Merged] Land it" and "[Closed] Drop it", and the user clicks the archive icon on each row
- **THEN** no dialog opens, and all three threads are archived
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-archive-confirm.spec.ts -g "the archive icon archives a done, merged or closed thread with no dialog"`

#### Scenario: Thread menu and shortcut do not ask

- **WHEN** the user archives one plain thread with the row's thread menu "Archive thread" item, and another plain thread by selecting it and pressing the archive keyboard shortcut
- **THEN** no dialog opens, and both threads are archived
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-archive-confirm.spec.ts -g "the thread menu and the shortcut archive a thread that is not done with no dialog"`
