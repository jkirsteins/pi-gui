## Why

Some question cards are safe to answer without opening their thread. They are yes/no choices, and the thread row (title and stage badge) already gives all the context. Today the user must open the thread, find the card and click it. The user wants to answer these cards from the sidebar, where they triage parallel tasks.

## What Changes

- An extension can mark a `ctx.ui.select` card as a quick answer with an extra option: `{ quickAnswer: true }`. The driver copies the mark onto the select request (`HostUiRequest`), so it reaches the app's pending dialog record.
- The lifecycle plugin marks two cards: the merge card (`PR #N is ready. Merge it?`, options `Merge` / `Not yet`) and the archive card (`Task done. Archive this thread?`, options `Archive task` / `Keep open`).
- When a thread has exactly one pending dialog, and it is a marked select with two options, its sidebar row grows a quick-answer area: the question and one button per option.
- A button answers the same request through the same respond path as the in-thread card. One click, no confirm step. The answer closes the card in both places. The click does not open the thread.
- The quick-answer area is hidden for the thread open in the main view and for rows in a collapsed folder.
- A new switch in Settings > Experimental features turns the feature on. It is off by default.

Out of scope: `ask_user` cards, design approval cards, cards with three or more options, more than one card per row, batch actions, keyboard shortcuts, buttons on OS notifications, and counts on collapsed folders.

## Capabilities

### New Capabilities

- `sidebar-quick-answers`: answering marked two-option question cards from the thread's sidebar row, behind an experimental switch.

### Modified Capabilities

None. The merge and archive cards keep their questions, options and outcomes. Only the extra mark is new.

## Impact

- `packages/session-driver/src/types.ts`: optional `quickAnswer` field on the `select` request.
- `packages/pi-sdk-driver/src/session-supervisor.ts`: `select` copies the mark from the dialog options.
- `plugins/lifecycle/extensions/lifecycle.ts`: the merge card and the archive card pass the mark.
- `apps/desktop/contracts/question-dialogs.ts`: a pure function picks the quick-answer dialog.
- `apps/desktop/src/features/threads/`: the sidebar model, the thread row and a new preference module.
- `apps/desktop/src/features/settings/`: the new switch and its search words; i18n keys in `en.ts` and `zh-CN.ts`.
- `apps/desktop/electron/workspace/app-store-workspace.ts` and `apps/desktop/electron/application/app-store.ts`: archiving a thread while the New thread screen is shown keeps that screen (design Decision 8).
- No change to IPC or the in-thread card.
