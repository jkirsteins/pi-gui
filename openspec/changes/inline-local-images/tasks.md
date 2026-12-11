# Tasks

Read `design.md` first. It names every file, function, signature and test. Write each test first and see it fail, then make it pass. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first test.

Title each test exactly as the `-g` text or the quoted name of its scenario's "Verified by" line. Run the core commands with the `env -u ...` prefix shown in the spec, because this thread runs inside a pi runtime.

## 1. Serving local images

- [ ] 1.1 Add `apps/desktop/contracts/local-images.ts` (design Decision 1).
- [ ] 1.2 Write `apps/desktop/tests/unit/local-images.spec.ts` with "main serves a local file only when it is an image" (design Test notes). Add `apps/desktop/electron/conversation/local-images.ts` with `localImageResponse` (Decision 2). Register and handle the scheme in `main.ts` (Decision 1). Verify the scenario's command passes and `pnpm --filter @pi-gui/desktop run typecheck` passes.

## 2. Inline images and fallback

- [ ] 2.1 Write `apps/desktop/tests/core/inline-images.spec.ts` with "local markdown images show inline in messages and question cards". Add `writeSolidPng` to the test helpers (design Test notes). Implement Decision 3 and the `.message__image` and `.question-card .message__image img` CSS of Decision 6. Verify the scenario's command passes.
- [ ] 2.2 Add "an image that cannot be shown leaves its alt text and source" to the same file. Implement the fallback of Decisions 3 and 4 and its CSS. Verify the scenario's command passes.

## 3. Viewer

- [ ] 3.1 Add "the image viewer steps through the images of one message" to `inline-images.spec.ts`. Implement `ImageViewer` with `images` and `startIndex`, the name, Previous, Next and arrow keys, and the markdown group (Decision 5), plus the viewer CSS (Decision 6). Verify the scenario's command passes.
- [ ] 3.2 Add "the image viewer steps through a tool row's images" to `apps/desktop/tests/core/tool-output-images.spec.ts`. Pass `group` from the tool row (Decision 5). Verify the scenario's command passes.
- [ ] 3.3 Add "the image viewer steps through the composer's image attachments" to `apps/desktop/tests/core/attach-image.spec.ts`. Pass `group` from `composer-surface.tsx` (Decision 5). Verify the scenario's command passes, and that the existing tests in `tool-output-images.spec.ts`, `attach-image.spec.ts` and `new-thread-composer.spec.ts` still pass.

- [ ] 3.4 Add "the image viewer shows the name of a sent and a queued image attachment" to `apps/desktop/tests/core/composer-attachments-while-running.spec.ts` (design Test notes). The name comes from `ImageViewer` (task 3.1); no group is passed there. Verify the scenario's command passes and the existing test in that file still passes.

## 4. Agent guidance

- [ ] 4.1 Add "ask guidance tells agents to embed screenshots as local markdown images" to `plugins/lifecycle/test/prompts.test.ts`. Change the `ask_user` `context` description and `plugins/lifecycle/prompts/ask.md` (Decision 7). Verify the scenario's command passes and `pnpm --filter pi-lifecycle test` passes.

## 5. Wrap-up

- [ ] 5.1 Add one paragraph to `docs/architecture.md`, next to the workspace icon paragraph: the window shows local markdown images only through main's `pi-gui-local-image://file/<encoded source>` scheme, which serves absolute png, jpeg, gif and webp files whose extension and signature match, answers 404 otherwise, and is not readable with `fetch`; remote and relative markdown images are never loaded.
- [ ] 5.2 Run `pnpm check` and the core files `inline-images.spec.ts`, `tool-output-images.spec.ts`, `message-markdown.spec.ts` and `question-cards.spec.ts`. Fix what fails.
