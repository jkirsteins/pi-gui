## MODIFIED Requirements

### Requirement: Local markdown images show inline

A markdown image whose source is a local absolute path (as defined above) SHALL show inline as an image in every markdown block the app renders, including assistant messages and a question's context in its record in the transcript. The window SHALL load it through main's local-image scheme, never as a page-relative or `file://` URL. Inside a question's record an image SHALL show at most 320px wide and 160px high, so the context stays readable; clicking it opens the full size.

#### Scenario: Local markdown images show inline in messages and question cards

- **WHEN** a thread has an assistant message with `![Steps](<dir>/steps.png)`, `![Board](file://<dir>/board.png)` and `![Spaced](<<dir>/with space.png>)`, where `<dir>` is an absolute folder holding those three PNG files, and then the thread's agent asks an `ask_user`-style select question whose context (below the title's first line) holds `![Card](<dir>/big.png)`, `![Wide](<dir>/wide.png)` and the paragraph `Pick one.`, where `big.png` is a 1600x1000 PNG and `wide.png` is a 2000x500 PNG
- **THEN** the message shows three loaded images with the alt texts `Steps`, `Board` and `Spaced`, each with a natural width above 0 and a source that starts with `pi-gui-local-image://`; the question's record in the transcript shows one loaded image with the alt text `Card`, such a source and a natural width of 1600, whose rendered box is at most 320px wide and at most 160px high; `Wide` loads with a natural width of 2000 and renders about 320px wide (319 to 321) and at most 160px high; the record also shows `Pick one.`, and the card shows no image
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/inline-images.spec.ts -g "local markdown images show inline in messages and question records"`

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
