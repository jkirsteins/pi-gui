# Tasks

Read `design.md` first. It names every file, function, signature and test. Write each test first and see it fail, then make it pass. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first test.

Title each test exactly as the `-g` text or the quoted name of its scenario's "Verified by" line. Run the core commands with the `env -u ...` prefix shown in the spec, because this thread runs inside a pi runtime.

## 1. Serving local images

- [x] 1.1 Add `apps/desktop/contracts/local-images.ts` (design Decision 1).
- [x] 1.2 Write `apps/desktop/tests/unit/local-images.spec.ts` with "main serves a local file only when it is an image" (design Test notes). Add `apps/desktop/electron/conversation/local-images.ts` with `localImageResponse` (Decision 2). Register and handle the scheme in `main.ts` (Decision 1). Verify the scenario's command passes and `pnpm --filter @pi-gui/desktop run typecheck` passes.

## 2. Inline images and fallback

- [x] 2.1 Write `apps/desktop/tests/core/inline-images.spec.ts` with "local markdown images show inline in messages and question cards". Add `writeSolidPng` to the test helpers (design Test notes). Implement Decision 3 and the `.message__image` and `.question-card .message__image img` CSS of Decision 6. Verify the scenario's command passes.
- [x] 2.2 Add "an image that cannot be shown leaves its alt text and source" to the same file. Implement the fallback of Decisions 3 and 4 and its CSS. Verify the scenario's command passes.

## 3. Viewer

- [x] 3.1 Add "the image viewer steps through the images of one message" to `inline-images.spec.ts`. Implement `ImageViewer` with `images` and `startIndex`, the name, Previous, Next and arrow keys, and the markdown group (Decision 5), plus the viewer CSS (Decision 6). Verify the scenario's command passes.
- [x] 3.2 Add "the image viewer steps through a tool row's images" to `apps/desktop/tests/core/tool-output-images.spec.ts`. Pass `group` from the tool row (Decision 5). Verify the scenario's command passes.
- [x] 3.3 Add "the image viewer steps through the composer's image attachments" to `apps/desktop/tests/core/attach-image.spec.ts`. Pass `group` from `composer-surface.tsx` (Decision 5). Verify the scenario's command passes, and that the existing tests in `tool-output-images.spec.ts`, `attach-image.spec.ts` and `new-thread-composer.spec.ts` still pass.

- [x] 3.4 Add "the image viewer shows the name of a sent and a queued image attachment" to `apps/desktop/tests/core/composer-attachments-while-running.spec.ts` (design Test notes). The name comes from `ImageViewer` (task 3.1); no group is passed there. Verify the scenario's command passes and the existing test in that file still passes.

## 4. Agent guidance

- [x] 4.1 Add "ask guidance tells agents to embed screenshots as local markdown images" to `plugins/lifecycle/test/prompts.test.ts`. Change the `ask_user` `context` description and `plugins/lifecycle/prompts/ask.md` (Decision 7). Verify the scenario's command passes and `pnpm --filter pi-lifecycle test` passes.

## 5. Wrap-up

- [x] 5.1 Add one paragraph to `docs/architecture.md`, next to the workspace icon paragraph: the window shows local markdown images only through main's `pi-gui-local-image://file/<encoded source>` scheme, which serves absolute png, jpeg, gif and webp files whose extension and signature match, answers 404 otherwise, and is not readable with `fetch`; remote and relative markdown images are never loaded.
- [x] 5.2 Run `pnpm check` and the core files `inline-images.spec.ts`, `tool-output-images.spec.ts`, `message-markdown.spec.ts` and `question-cards.spec.ts`. Fix what fails.

## Review fix round 1

Review of PR #91 (head bf6edc95). All 12 findings are accepted. Findings 1, 2, 3, 4, 5, 6, 7, 8, 9 and 10 change scenario wording; the new wording is in the lead's report and must be approved before these tasks start. Write each test change first and see it fail on bf6edc95, then fix. Spikes for this round are at the end of this section.

- [x] R1.1 Findings 1 and 4 (UNC paths on Windows; Windows drive paths). One pure rule decides what is a local path, on both layers.
  - `apps/desktop/contracts/local-images.ts`, `localImageSource(src)`: return `src` when it matches `/^\/(?![\/\\])/` (one slash, not followed by `/` or `\`), `/^[A-Za-z]:[\/\\]/` (drive path), or starts with `file://` (any case). Return `null` for everything else, including `//x`, `\\x` and `/\x`.
  - `apps/desktop/electron/conversation/local-images.ts`: replace `sourceToPath` with an exported pure function `localImagePath(source: string, platform: "posix" | "win32" = process.platform === "win32" ? "win32" : "posix"): string | null`. Steps, inside one `try` that returns `null` on any throw:
    1. If `source` starts with `file://` (any case): `const url = new URL(source)`. Return `null` unless `url.hostname` is `""` or `"localhost"`. Then `p = fileURLToPath(url, { windows: platform === "win32" })`.
    2. Else if `localImageSource(source)` is not `null`: `p = decodeURIComponent(source)`.
    3. Else return `null`.
    4. Return `null` when `/^[\/\\]{2}/.test(p)` (UNC, `\\?\` and `\\.\` forms, and `//host` after decoding, on both platforms).
    5. Return `null` unless `path[platform].isAbsolute(p)`, and on `win32` also unless `/^[A-Za-z]:[\/\\]/.test(p)` (a drive-relative `\x.png` is refused there). Return `path[platform].normalize(p)`.
  - `localImageResponse` calls `localImagePath(source)` and checks nothing else about the path form. No filesystem call happens before it returns a path.
  - Test: new test "local image sources map to local paths and names" in `apps/desktop/tests/unit/local-images.spec.ts`, calling the pure functions only (runs on any OS):
    - `localImageSource` returns the input for `/a.png`, `file:///a.png`, `C:/a.png`, `C:\a.png`; `null` for `//srv/a.png`, `\\srv\a.png`, `/\srv\a.png`, `http://h/a.png`, `rel/a.png`.
    - `localImagePath(x, "win32")`: `C:/Users/a.png` -> `C:\Users\a.png`; `file:///C:/Users/a.png` -> `C:\Users\a.png`; `file://localhost/C:/a.png` -> `C:\a.png`; `null` for `file://srv/share/a.png`, `/%2Fsrv/a.png`, `/\srv\a.png`, `\\?\C:\a.png`, `/a.png`.
    - `localImagePath(x, "posix")`: `/tmp/a%20b.png` -> `/tmp/a b.png`; `file:///tmp/a%20b.png` -> `/tmp/a b.png`; `file://localhost/tmp/a.png` -> `/tmp/a.png`; `null` for `file://srv/a.png` and `/%2Fsrv/a.png`.
    - The name cases of R1.3.
    It fails on bf6edc95 because `C:/a.png` returns `null` and `localImagePath` does not exist.

- [x] R1.2 Findings 2 and 3 (check and read the same handle; bounded memory). In `localImageResponse`, after the path and extension checks:
  1. `const handle = await fs.open(p, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0))`. Call it as `fs.open` on the `promises` object imported as today, so a test can patch `fs.promises.open`.
  2. `(await handle.stat()).isFile()` or close and 404.
  3. `const head = Buffer.alloc(12); const { bytesRead } = await handle.read(head, 0, 12, 0)`; sniff `head.subarray(0, bytesRead)`. No match: close and 404.
  4. Answer `new Response(Readable.toWeb(handle.createReadStream({ start: 0 })) as ReadableStream, { headers: { "content-type": type } })`. `createReadStream` closes the handle at the end (`autoClose` default).
  5. Any throw: close the handle if open, 404. Remove `fs.stat` and `fs.readFile`.
  - No size limit. The file is never buffered in full.
  - Tests, added to "main serves a local file only when it is an image" (scenario 1, new wording):
    - `pipe.png`: a FIFO made with `execFileSync("mkfifo", [p])`. It answers 404 within the test timeout. Skip this case on `win32`. It fails on bf6edc95 only by race, so the main proof is the next case.
    - `huge.png`: an 8-byte PNG signature, then the file is extended to 3 GiB with `FileHandle.truncate` (sparse; spike below). It answers 200 with `image/png`; read only the first chunk of `response.body` with a reader, check it starts with the PNG signature, then `reader.cancel()`. Skip on `win32`. It fails on bf6edc95: `readFile` throws `ERR_FS_FILE_TOO_LARGE`, so the answer is 404.

- [x] R1.3 Finding 5 (`#` and `?` in names). `localImageName(source)`: for a `file://` source, `name = decodeOrRaw(new URL(source).pathname)` (inside `try`; on throw use the raw source); otherwise `name = decodeOrRaw(source)` with no query or hash stripping. Return the text after the last `/` or `\`. Test cases in R1.1's test: `file:///tmp/Mockup%20%231.png` -> `Mockup #1.png`; `/tmp/a%3Fb.png` -> `a?b.png`; `/tmp/a#b.png` -> `a#b.png`; `C:\shots\one.png` -> `one.png`. Main must agree for bare paths: R1.1 step 2 does not strip `?` or `#` (already true).

- [x] R1.4 Finding 6 (a pending image that then fails stays in the group). In `message-markdown.tsx` `openImage(button)`: keep a button in the group only when it is the clicked button or its `img` is `complete && naturalWidth > 0`. `startIndex` is the clicked button's index in the filtered list.
  - Test: new test "an image that is still loading when the viewer opens is not in its group" in `apps/desktop/tests/core/inline-images.spec.ts`. Write `first.png` and `last.png` with `writeSolidPng`. Before asking, patch main with `harness.electronApp.evaluate`: replace `process.getBuiltinModule("fs").promises.open` with a wrapper that awaits a promise released by `globalThis.releaseHeldImage()` when its path argument ends with `missing.png`, and sets `globalThis.sawHeldImage = true`. Ask a select question (R1.6 helper) whose context is `![First](<dir>/first.png)`, `![Missing](<dir>/missing.png)`, `![Last](<dir>/last.png)`. Poll until `sawHeldImage` is true and the First image's `naturalWidth` is above 0, and Last's too. Click `View first.png`, release, wait for the Missing fallback, click Next. Expect the name `last.png` and Next disabled. Release in `finally`. It fails on bf6edc95: Next shows `missing.png` (the reviewer's scratch run).

- [x] R1.5 Finding 7 (focus lost when a nav button disables). In `ImageViewer`, replace the `[index]` effect body: when `document.activeElement` is not an enabled element inside the dialog, focus the first enabled of `.image-viewer__next`, `.image-viewer__prev`, `.image-viewer__close`, in that order. Never focus the dialog root.
  - Test: extend "the image viewer steps through the images of one message": after clicking Next (Next now disabled), expect `Previous image` to be focused; press Shift+Tab and expect focus still inside `[data-testid=image-viewer]` (`viewer.evaluate(el => el.contains(document.activeElement))`); press ArrowLeft and expect `steps.png`. It fails on bf6edc95: focus is on the dialog root, and Shift+Tab moves to the composer.

- [x] R1.6 Finding 8 (tests use `confirm`, but `ask_user` uses `select` with context in the title). In `inline-images.spec.ts`, replace `askConfirm` with `askSelect(harness, sessionRef, context)` that emits `{ kind: "select", requestId: "image-card", title: \`Which mockup?\n\n${context}\`, options: ["A", "B"] }` (the shape `questionTitle` builds). Use it in every card test. Scope card locators to `[data-testid=question-card-body]`. Fails on bf6edc95 only if select context is dropped; no product change.

- [x] R1.7 Finding 9 (width cap untested). In scenario 2's test, add `wide.png` (`writeSolidPng`, 2000x500) to the card context after `big.png`: `![Wide](<dir>/wide.png)`. After it loads (`naturalWidth === 2000`), expect its box width between 319 and 321 and height at most 160. It fails when the 320px rule is removed (the reviewer measured 640x160).

- [x] R1.8 Finding 10 (sleep before the no-request check). In "an image that cannot be shown leaves its alt text and source":
  - Do not seed the message in the session file. Launch, create the thread, then register a recorder in main: `harness.electronApp.evaluate(({ session }, origin) => { globalThis.remoteHits = []; session.defaultSession.webRequest.onBeforeRequest({ urls: [\`${origin}/*\`] }, (details, callback) => { globalThis.remoteHits.push(details.url); callback({ cancel: true }); }); }, origin)`. Then add the message with `seedTranscriptMessages(harness, window, { count: 1, textFactory: () => text })`.
  - Append a sentinel `![Ok](<dir>/steps.png)` as the last image of the message. Wait until the four fallbacks show and the sentinel's `naturalWidth` is above 0.
  - Expect `document.querySelectorAll(\`[src^="${origin}"], [href^="${origin}"]\`).length` to be 0 in the window, then `remoteHits` to equal `[]` and the server's request list to equal `[]`. Remove `waitForTimeout`.
  - The scenario's expected fallbacks are unchanged; the message also holds the sentinel image.

- [x] R1.9 Finding 11 (tool row images are identical). In "the image viewer steps through a tool row's images", use two different images: the existing 4x4 PNG and an 8x8 PNG. Export `solidPng(width, height, rgb?)` returning the `Buffer` from `apps/desktop/tests/helpers/electron-app.ts`, have `writeSolidPng` call it, and use `solidPng(8, 8, [40, 80, 200]).toString("base64")` as the second block. After ArrowRight, expect the viewer `img` `src` to equal the second thumb's `img` `src`, and its `naturalWidth` to be 8. It fails if the viewer keeps the first image's source.

- [x] R1.10 Finding 12 (guidance check accepts any "angle brackets"). In `plugins/lifecycle/test/prompts.test.ts`, for both texts replace `/angle brackets/` with `/[Ww]rap a path that has spaces in angle brackets/` and `text.includes("![alt](</path/with space.png>)")`. The current guidance already passes; it fails on `Do not use angle brackets.`

- [x] R1.11 Run every scenario command of the spec, `pnpm --filter pi-lifecycle test` and `pnpm check`. Push.

### Spikes for this round (in /tmp/spike-inline-img)

- Node `fileURLToPath(u, { windows: true })`: `file://server/share/x.png` -> `\\server\share\x.png` (finding 1 is real); `file:///C:/Users/x.png` -> `C:\Users\x.png`; `file://localhost/C:/x.png` -> `C:\x.png`. `path.win32.isAbsolute` is true for `//server/x.png`, `\\server\x.png`, `\\?\C:\x.png`, `C:/x.png` and `/x.png`.
- `fs.promises.open(fifo, O_RDONLY | O_NONBLOCK)` returned in 1 ms on macOS; `handle.stat().isFile()` is false.
- A 3 GiB sparse PNG: reading 12 bytes from the handle gave the signature; `Response(Readable.toWeb(handle.createReadStream()))` gave a 64 KiB first chunk with RSS at 20 MB; `fs.readFile` threw `ERR_FS_FILE_TOO_LARGE`. The file used 4 KiB on disk.
- Electron 37: `protocol.handle` answering with `Readable.toWeb(handle.createReadStream())` loaded the image in an `img` (`naturalWidth` 4).

## Review fix round 2

Review of PR #91 at 64640e9a. All 4 findings are accepted. No scenario or requirement text changes; the fixes are code and test changes only. Write each test change first and see it fail on 64640e9a.

- [x] R2.1 Finding 1 (the stream restarts at byte 0, so bytes rewritten after the check are served). In `localImageResponse` in `apps/desktop/electron/conversation/local-images.ts`, replace the body with one that sends the checked prefix, then the rest of the same handle from `bytesRead`:
  ```ts
  const prefix = Buffer.from(head.subarray(0, bytesRead));
  const opened = handle;
  async function* chunks() {
    try {
      yield prefix;
      yield* opened.createReadStream({ start: bytesRead, autoClose: false });
    } finally {
      await opened.close().catch(() => undefined);
    }
  }
  const body = Readable.toWeb(Readable.from(chunks())) as WebReadableStream;
  ```
  The `finally` closes the handle when the stream ends, fails or is cancelled. Nothing else changes.
  - Test: new regression test "a file rewritten after its signature check is served with the checked prefix" in `apps/desktop/tests/unit/local-images.spec.ts` (a regression test, not a scenario). Write `swap.png` = PNG signature + 16 bytes. Patch `fs.promises.open` (from `node:fs`, the object the handler uses) with a wrapper. For a path that ends with `swap.png`, it returns the real handle with `read` wrapped: after the real `read` resolves, it calls `writeFileSync(path, "REPLACED-TEXT-REPLACED-TEXT")`. Restore `open` in `finally`. Read the whole response body. Expect status 200 and the first 8 body bytes to equal the PNG signature. It fails on 64640e9a: the body is the replacement text.

- [x] R2.2 Finding 2 (lexical `normalize` folds `..` after a symlink). In `localImagePath`, return `p` unchanged on `posix`; keep `paths.normalize(p)` on `win32` only (Windows resolves `..` lexically itself, and the scenario expects `C:/x` -> `C:\x`).
  - Test: in "local image sources map to local paths and names", add `localImagePath("/tmp/alias/../a.png", "posix")` -> `"/tmp/alias/../a.png"`. It fails on 64640e9a (returns `/tmp/a.png`). The scenario text ("POSIX paths map to decoded POSIX paths") already covers this.

- [x] R2.3 Finding 3 (backslash cuts POSIX names). In `localImageName` in `apps/desktop/contracts/local-images.ts`, split on `\` only when `name` matches `/^[A-Za-z]:[\\/]/` (a Windows drive path). Otherwise split on `/` only. A `file://` pathname is split on `/` only.
  - Test: in "local image sources map to local paths and names", add `localImageName("/tmp/a%5Cb.png")` -> `a\b.png`, and keep `C:\shots\one.png` -> `one.png`. It fails on 64640e9a (returns `b.png`).

- [x] R2.4 Finding 4 (the viewer test clicks before Board has decoded). In "the image viewer steps through the images of one message" in `apps/desktop/tests/core/inline-images.spec.ts`, before clicking `View steps.png`, poll until every `[data-testid=inline-image] img` in that message has `complete && naturalWidth > 0` (expect the count to be 2 first). Do the same in any other test in this file that opens the viewer on a message or card with more than one image and expects Next, except "an image that is still loading when the viewer opens is not in its group", which already waits on its own conditions. No product change.

- [x] R2.5 Run every scenario command of the spec, the new regression test, `pnpm --filter pi-lifecycle test` and `pnpm check`. Push.
