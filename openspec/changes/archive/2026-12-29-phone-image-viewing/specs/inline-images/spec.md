## ADDED Requirements

### Requirement: One rule says which paths in text name an image

The desktop and the phone SHALL use one rule in the shared core. A path names an image when it is a local absolute path as defined above and ends in `png`, `jpg`, `jpeg`, `gif` or `webp`, in any case. In plain text it SHALL start at the start of the text or after white space, a quote or an opening bracket, and end at white space, without closing punctuation. Inline code SHALL also match as a whole, so that a path there may hold spaces.

#### Scenario: Paths in text are found by one rule

- **WHEN** the rule gets the plain texts `See /tmp/a.png.`, `(/tmp/b.JPG), "/tmp/c.webp"`, `file:///tmp/d%20e.gif`, `C:\shots\f.png`, `/tmp/g.png:12`, `~/h.png src/i.png j.png`, `https://x.test/k.png //host/l.png file://host/m.png`, `/tmp/n.txt` and `/tmp/my shot.png`, and the inline codes `/tmp/my shot.png` and `open /tmp/o.png`
- **THEN** it finds, in order, `/tmp/a.png`; `/tmp/b.JPG` and `/tmp/c.webp`; `file:///tmp/d%20e.gif`; `C:\shots\f.png`; nothing for the next five; and `/tmp/my shot.png` and `/tmp/o.png` for the inline codes
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-core image_paths paths_in_text_are_found_by_one_rule`

### Requirement: The window shows the image a message names by its path

In an assistant message, a user message and a question's context, the window SHALL show the image of each image path in plain text, inline code or a link target directly below the paragraph, heading, list item text or table that names it. The text SHALL stay as it is. Paths in fenced code SHALL NOT count. An image SHALL show once per message, and an embedded image SHALL win over its path. A path whose image cannot be shown SHALL add nothing. The image SHALL be in the message's viewer group.

#### Scenario: An image path in a message shows the image once below its text

- **WHEN** a thread has an assistant message with the paragraph `Saved to <dir>/steps.png.`, a list whose first item is `` `<dir>/with space.png` `` and whose second item is `[the board](<dir>/board.png)`, the paragraph `Gone: <dir>/gone.png`, a fenced code block with `<dir>/wide.png`, and the paragraph `Again <dir>/steps.png` followed by `![Big](<dir>/big.png)` and `` `<dir>/big.png` ``; and a user message and a question's context each name `<dir>/card.png`
- **THEN** the assistant message shows exactly four loaded images: `steps.png` directly after the first paragraph, `with space.png` inside the first list item, `board.png` inside the second, and `big.png` where it is embedded; its text, with all paths, is unchanged; it shows no fallback and no broken image; and the user message and the question's record each show `card.png`
- **AND** a click on `steps.png` opens the viewer, and Next shows `with space.png`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/inline-images.spec.ts -g "an image path in a message shows the image once below its text"`
