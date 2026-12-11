## ADDED Requirements

### Requirement: Main serves a local file as an image only when it is one

The app SHALL serve a local file for an inline image only through main. Main SHALL serve the file only when the source is an absolute path or a `file://` URL, the file is a regular file, its extension is `png`, `jpg`, `jpeg`, `gif` or `webp` (any case), and its first bytes are a PNG, JPEG, GIF or WebP signature. The response content type SHALL come from the signature. In every other case main SHALL answer 404 and send no file content.

#### Scenario: Main serves a local file only when it is an image

- **WHEN** main is asked, through the local-image URL, for: a PNG file `a.png`; a JPEG file `b.JPG`; a GIF file `c.gif`; a WebP file `d.webp`; the PNG file as a `file://` URL; a PNG file `with space.png` given in its percent-encoded form; a text file `fake.png`; a PNG file `real.txt`; a missing file `gone.png`; a folder `dir.png`; and the relative path `rel/a.png`
- **THEN** the first six answer 200 with the file's bytes and the content types `image/png`, `image/jpeg`, `image/gif`, `image/webp`, `image/png` and `image/png`; the last five answer 404 with no file content
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/local-images.spec.ts -g "main serves a local file only when it is an image"`

### Requirement: Local markdown images show inline

A markdown image whose source is an absolute path or a `file://` URL SHALL show inline as an image in every markdown block the app renders, including assistant messages and question card context. The window SHALL load it through main's local-image scheme, never as a page-relative or `file://` URL. Inside a question card an image SHALL show at most 320px wide and 160px high, so the context stays readable; clicking it opens the full size.

#### Scenario: Local markdown images show inline in messages and question cards

- **WHEN** a thread has an assistant message with `![Steps](<dir>/steps.png)`, `![Board](file://<dir>/board.png)` and `![Spaced](<<dir>/with space.png>)`, where `<dir>` is an absolute folder holding those three PNG files, and then the thread's agent asks a question whose context holds `![Card](<dir>/big.png)` followed by the paragraph `Pick one.`, where `big.png` is a 1600x1000 PNG
- **THEN** the message shows three loaded images with the alt texts `Steps`, `Board` and `Spaced`, each with a natural width above 0 and a source that starts with `pi-gui-local-image://`; the question card body shows one loaded image with the alt text `Card`, such a source and a natural width of 1600, whose rendered box is at most 320px wide and at most 160px high; the card body also shows `Pick one.`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/inline-images.spec.ts -g "local markdown images show inline in messages and question cards"`

### Requirement: An image that cannot be shown leaves its alt text and source

A markdown image that the app does not show SHALL be replaced by text that holds its alt text and its source, and no broken-image icon SHALL show. This SHALL hold for a missing file, a file main refuses, a relative path and a remote `http` or `https` source. The window SHALL NOT request a remote image source.

#### Scenario: An image that cannot be shown leaves its alt text and source

- **WHEN** a thread has an assistant message with `![Gone](<dir>/gone.png)` (no such file), `![Fake](<dir>/fake.png)` (a text file), `![Rel](rel/x.png)` and `![Remote](http://127.0.0.1:<port>/x.png?leak=1)`, where `<port>` belongs to a local HTTP server that answers with a PNG
- **THEN** the message shows no `img` element for these four; it shows four fallbacks whose texts hold `Gone` and `<dir>/gone.png`, `Fake` and `<dir>/fake.png`, `Rel` and `rel/x.png`, and `Remote` and `http://127.0.0.1:<port>/x.png?leak=1`; the HTTP server received no request
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/inline-images.spec.ts -g "an image that cannot be shown leaves its alt text and source"`

### Requirement: The image viewer shows the name and steps through the image group

Clicking an inline image SHALL open the full-size image viewer. The viewer SHALL show the image's name. In a group of more than one image, Previous and Next buttons and the Left and Right arrow keys SHALL move through the group, without wrapping. A group is the shown images of one markdown block, one tool row, or the composer's image attachments. With one image there SHALL be no Previous or Next button.

#### Scenario: The image viewer steps through the images of one message

- **WHEN** a thread has an assistant message with `![Steps](<dir>/steps.png)` and `![Board](<dir>/board.png)`, and the user clicks the Steps image, clicks Next, presses ArrowLeft, presses ArrowLeft again and presses Escape; and then the thread's agent asks a question whose context holds only `![Card](<dir>/steps.png)` and the user clicks that image
- **THEN** the viewer opens showing the name `steps.png` with Previous disabled and Next enabled; after Next it shows `board.png` with Next disabled; after the first ArrowLeft it shows `steps.png`, and the second ArrowLeft leaves it on `steps.png`; Escape closes it; the card's image opens the viewer with the name `steps.png` and no Previous or Next button
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/inline-images.spec.ts -g "the image viewer steps through the images of one message"`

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
