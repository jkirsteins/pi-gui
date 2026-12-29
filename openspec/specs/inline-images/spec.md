# inline-images Specification

## Purpose

TBD - created by archiving change inline-local-images. Update Purpose after archive.

## Requirements

### Requirement: Main serves a local file as an image only when it is one

Main SHALL serve a local file for an inline image only when the source is a local absolute path, the file is a regular file, its extension is `png`, `jpg`, `jpeg`, `gif` or `webp`, and its first bytes are a PNG, JPEG, GIF or WebP signature, with the content type from the signature. Otherwise it SHALL answer 404 with no file content. It SHALL check the type and signature on one opened file, never read the whole file before that check, and not block on special files. There is no size limit.

#### Scenario: Main serves a local file only when it is an image

- **WHEN** main is asked, through the local-image URL, for: a PNG file `a.png`; a JPEG file `b.JPG`; a GIF file `c.gif`; a WebP file `d.webp`; the PNG file as a `file://` URL; a PNG file `with space.png` given in its percent-encoded form; a text file `fake.png`; a PNG file `real.txt`; a missing file `gone.png`; a folder `dir.png`; the relative path `rel/a.png`; a FIFO `pipe.png` (not on Windows); and a 3 GiB sparse file `huge.png` that starts with a PNG signature (not on Windows)
- **THEN** the first six answer 200 with the file's bytes and the content types `image/png`, `image/jpeg`, `image/gif`, `image/webp`, `image/png` and `image/png`; `fake.png`, `real.txt`, `gone.png`, `dir.png`, `rel/a.png` and `pipe.png` answer 404 with no file content; `huge.png` answers 200 with `image/png` and a body that starts with the PNG signature
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/local-images.spec.ts -g "main serves a local file only when it is an image"`

### Requirement: Only local absolute paths count as local image sources

A local absolute path SHALL be a path that starts with a single `/`, a Windows drive path such as `C:/x.png` or `C:\x.png`, or a `file://` URL with no host or the host `localhost`. A network path (`//host`, `\\host`, `\\?\` forms, or a `file://` URL with another host) SHALL be refused before any file system access. The viewer name SHALL be the file name with percent-encoding undone.

#### Scenario: Local image sources map to local paths and names

- **WHEN** the pure source, path and name rules are given POSIX paths, Windows drive paths, `file:///C:/` URLs, `file://localhost/tmp/a.png`, `file://localhost/C:/a.png`, UNC paths, `\\?\` paths, `file://host/` URLs, sources that decode to `//host`, and names with an encoded `#` or `?`
- **THEN** drive paths and `file:///C:/` URLs map to `C:\...` paths on Windows; `file://localhost/C:/a.png` maps to `C:\a.png` on Windows; POSIX paths and `file:///` URLs map to decoded POSIX paths; `file://localhost/tmp/a.png` maps to `/tmp/a.png` on POSIX; every network form maps to no path on both platforms; `file:///tmp/Mockup%20%231.png` is named `Mockup #1.png`; `/tmp/a%3Fb.png` is named `a?b.png`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/local-images.spec.ts -g "local image sources map to local paths and names"`

### Requirement: Local markdown images show inline

A markdown image whose source is a local absolute path (as defined above) SHALL show inline as an image in every markdown block the app renders, including assistant messages and a question's context in its record in the transcript. The window SHALL load it through main's local-image scheme, never as a page-relative or `file://` URL. Inside a question's record an image SHALL show at most 320px wide and 160px high, so the context stays readable; clicking it opens the full size.

#### Scenario: Local markdown images show inline in messages and question cards

- **WHEN** a thread has an assistant message with `![Steps](<dir>/steps.png)`, `![Board](file://<dir>/board.png)` and `![Spaced](<<dir>/with space.png>)`, where `<dir>` is an absolute folder holding those three PNG files, and then the thread's agent asks an `ask_user`-style select question whose context (below the title's first line) holds `![Card](<dir>/big.png)`, `![Wide](<dir>/wide.png)` and the paragraph `Pick one.`, where `big.png` is a 1600x1000 PNG and `wide.png` is a 2000x500 PNG
- **THEN** the message shows three loaded images with the alt texts `Steps`, `Board` and `Spaced`, each with a natural width above 0 and a source that starts with `pi-gui-local-image://`; the question's record in the transcript shows one loaded image with the alt text `Card`, such a source and a natural width of 1600, whose rendered box is at most 320px wide and at most 160px high; `Wide` loads with a natural width of 2000 and renders about 320px wide (319 to 321) and at most 160px high; the record also shows `Pick one.`, and the card shows no image
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/inline-images.spec.ts -g "local markdown images show inline in messages and question records"`

### Requirement: An image that cannot be shown leaves its alt text and source

A markdown image that the app does not show SHALL be replaced by text that holds its alt text and its source, and no broken-image icon SHALL show. This SHALL hold for a missing file, a file main refuses, a relative path and a remote `http` or `https` source. The window SHALL NOT request a remote image source.

#### Scenario: An image that cannot be shown leaves its alt text and source

- **WHEN** a thread has an assistant message with `![Gone](<dir>/gone.png)` (no such file), `![Fake](<dir>/fake.png)` (a text file), `![Rel](rel/x.png)`, `![Remote](http://127.0.0.1:<port>/x.png?leak=1)` and a final local image `![Ok](<dir>/steps.png)`, where `<port>` belongs to a local HTTP server that answers with a PNG
- **THEN** the message shows no `img` element for these four; it shows four fallbacks whose texts hold `Gone` and `<dir>/gone.png`, `Fake` and `<dir>/fake.png`, `Rel` and `rel/x.png`, and `Remote` and `http://127.0.0.1:<port>/x.png?leak=1`; after `Ok` has loaded, no element in the window references the server, the window started no request to it, and the server received none
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/inline-images.spec.ts -g "an image that cannot be shown leaves its alt text and source"`

### Requirement: The image viewer shows the name and steps through the image group

Clicking an inline image SHALL open the full-size image viewer. The viewer SHALL show the image's name. In a group of more than one image, Previous and Next buttons and the Left and Right arrow keys SHALL move through the group, without wrapping. A group is the shown images of one markdown block, one tool row, or the composer's image attachments. With one image there SHALL be no Previous or Next button.

#### Scenario: The image viewer steps through the images of one message

- **WHEN** a thread has an assistant message with `![Steps](<dir>/steps.png)` and `![Board](<dir>/board.png)`, and the user clicks the Steps image, clicks Next, presses ArrowLeft, presses ArrowLeft again and presses Escape; and then the thread's agent asks an `ask_user`-style select question whose context (below the title's first line) holds only `![Card](<dir>/steps.png)` and the user clicks that image
- **THEN** the viewer opens showing the name `steps.png` with Previous disabled and Next enabled; after Next it shows `board.png` with Next disabled, focus is on Previous, and Shift+Tab keeps focus inside the viewer; after the first ArrowLeft it shows `steps.png`, and the second ArrowLeft leaves it on `steps.png`; Escape closes it; the image in the question's record opens the viewer with the name `steps.png` and no Previous or Next button
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/inline-images.spec.ts -g "the image viewer steps through the images of one message"`

#### Scenario: An image that is still loading when the viewer opens is not in its group

- **WHEN** a question's context, shown in its record in the transcript, has `![First](<dir>/first.png)`, `![Missing](<dir>/missing.png)` and `![Last](<dir>/last.png)`, main holds the file check of `missing.png`, the user opens First in the viewer, then the check is released, Missing shows its fallback, and the user clicks Next
- **THEN** the viewer shows `last.png` with Next disabled
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/inline-images.spec.ts -g "an image that is still loading when the viewer opens is not in its group"`

#### Scenario: The image viewer steps through a tool row's images

- **WHEN** a tool row's result holds two shown image blocks, and the user clicks the first image's thumbnail and presses ArrowRight
- **THEN** the viewer opens showing the name `read image 1`, and after ArrowRight it shows `read image 2` and the second image
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/tool-output-images.spec.ts -g "the image viewer steps through a tool row's images"`

#### Scenario: The image viewer steps through the composer's image attachments

- **WHEN** the user attaches `one.png` and `two.png` to the composer in one pick from the attach-files picker, clicks the `one.png` thumbnail and clicks Next
- **THEN** the viewer opens showing the name `one.png` with Previous disabled and Next enabled, and after Next it shows the name `two.png` with Next disabled
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/attach-image.spec.ts -g "the image viewer steps through the composer's image attachments"`

#### Scenario: The image viewer shows the name of a sent and a queued image attachment

- **WHEN** the user sends a message with the pasted image `sent-with-first-prompt.png` while the provider never answers, then queues a second message with the pasted image `pasted-during-run.png`, clicks the image of the sent user message in the timeline, presses Escape, and clicks the image of the queued message
- **THEN** the first viewer shows the name `sent-with-first-prompt.png` and no Previous or Next button; the second viewer shows the name `pasted-during-run.png` and no Previous or Next button
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-attachments-while-running.spec.ts -g "the image viewer shows the name of a sent and a queued image attachment"`

### Requirement: Agents are told to embed screenshots inline

The `ask_user` tool's `context` parameter description and the lifecycle's asking guidance SHALL tell agents to embed screenshots and other images in the card context itself, as markdown images with an absolute path such as `![alt](/absolute/path.png)`. They SHALL say not to point the user to a folder and not to refer to images earlier in the thread, because the card covers the thread. Both SHALL say to wrap a path that has spaces in angle brackets.

#### Scenario: Ask guidance tells agents to embed screenshots as local markdown images

- **WHEN** the `ask_user` tool's `context` description and `plugins/lifecycle/prompts/ask.md` are read
- **THEN** both contain `![alt](/absolute/path.png)`, both say to put the images in the context itself, both say not to point the user to a folder or to images earlier in the thread, and both mention angle brackets for paths with spaces
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "ask guidance tells agents to embed screenshots as local markdown images"`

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
