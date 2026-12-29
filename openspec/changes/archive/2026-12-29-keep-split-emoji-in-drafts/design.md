## Context

`WindowCore.draftEdit(text)` in `apps/desktop/contracts/client-core.ts` passes the composer text to the WebAssembly core. The binding encodes it as UTF-8, so a lone half of an emoji becomes U+FFFD. The core returns that text as `show`, and `applyComposerDraftResult` in `use-composer-draft-sync.ts` puts it into the text box.

## Decisions

### `draftEdit` always returns the typed text as `show`

```ts
return { ...parse<CoreResult>(this.core.draftEdit(text)), show: text };
```

`DraftSync::edit` in `crates/pi-client-core/src/drafts.rs` returns either the text it was given or no `show` when the text did not change. So for text with no split emoji, this line shows the same text as today. For half an emoji, the text box keeps the half. The next edit then sends the whole emoji to the core.

Alternatives:

- `result.show === text.toWellFormed() ? text : result.show`. Rejected. `toWellFormed` does not compile with the ES2022 lib setting. The condition also raises the decision count of `client-core.ts`, and the ratchet in `scripts/check-client-core-owner.mjs` must not grow. The condition is not needed.
- UTF-16 text through the core. The user rejected it.

### Other writers of the text box

- Typing does not use the updater form of `setComposerDraft`. `composer-surface.tsx` passes `event.target.value`. The only updater call is in `use-tree-fork-modals.tsx`, after a tree action.
- A save answer does not write the text box: `draftSaveDone` returns nothing.
- A host snapshot that comes from a save does not replace text while an edit is not saved yet. The first save starts 350 ms after the first half. So a snapshot can replace the half with U+FFFD only when the second half comes later than that. A typing program sends the halves much closer together. Even with a gap of 1500 ms the emoji stayed whole in the spike. No extra fix is needed.
- An extension that sets the editor text, or a change of a queued message edit, replaces the composer text between the halves. It replaces any typed text today, so this does not change.

## Spikes

All spikes ran in the real Electron app, built from a clone of this branch in the scratch folder, on macOS. Each run put `hi ` in the composer and then called `document.execCommand("insertText", false, half)` once per half.

| Gap between halves | Composer without the fix | Composer with the fix | Draft in the app state with the fix |
| --- | --- | --- | --- |
| 0 ms | `hi ` + U+FFFD U+FFFD | `hi ` + whole emoji | `hi ` + whole emoji |
| 200 ms | `hi ` + U+FFFD U+FFFD | `hi ` + whole emoji | `hi ` + whole emoji |
| 1500 ms | `hi ` + U+FFFD U+FFFD | `hi ` + whole emoji | `hi ` + whole emoji |

With the fix, `node scripts/check-client-core-owner.mjs` passes with no change to the ratchet file, and the desktop `typecheck` passes.

The existing draft specs with the fix: 19 of 23 tests pass. The other 4 also fail without the fix on this machine:

- `composer-draft-flush.spec.ts`: "keeps a draft when an extension card button opens another thread straight after typing"
- `composer-draft-sync.spec.ts`: "a slow send that fails keeps its text and its error"
- `composer-draft-sync.spec.ts`: "a failed send keeps its text when its earlier draft save is still on the way"
- `model-change-keeps-draft.spec.ts`: "changing model or thinking from the composer footer keeps the typed prompt and attachments"

In the last one, the app reports that the model selected for the thread is not available. The cause of the 4 failures was not found. It is not part of this change.

## Risks / Trade-offs

- A half that never gets its partner is still saved as U+FFFD. Until that save, the text box holds the half and the core holds U+FFFD. Accepted by the user.

## Review bar

The scenario check proves, in the real Electron app on macOS or Linux, that an emoji inserted as two halves shows whole in the thread composer and is whole in the draft that the app's main process holds.

The check leaves out:

- Windows and real typing programs. The check inserts the halves with `document.execCommand`.
- A half that never gets its partner.
- A long gap between the halves, and a host change that arrives between them.
- The new-thread prompt, which does not go through the core, and the phone.
- How the emoji is drawn.

The existing draft tests cover text with no split emoji. No new check covers it.
