## Context

All app markdown renders through `MessageMarkdown` (`apps/desktop/src/features/conversation/message-markdown.tsx`), with react-markdown 10.1.0 and remark-gfm. It has no `img` handling. Question cards (`question-card.tsx`), tab outlines and the workflow board use it too.

The renderer page is `ELECTRON_RENDERER_URL` (http) in dev and a `file://` `index.html` in the built and packaged app (`appRendererUrl()` in `main.ts`). The app sets no Content-Security-Policy on the main window.

Tool-output images already use a privileged scheme, `pi-gui-image://` (`contracts/tool-output-images.ts`, `transcriptImageResponse` in `electron/application/app-store-utils.ts`). The full-size viewer is `ImageViewer` inside `image-attachment-thumb.tsx`. It shows one image and has no name or navigation.

## Spikes

All spikes ran outside the worktree, in `/tmp/spike-inline-img`, against the primary checkout's `node_modules` (react-markdown 10.1.0, Electron 37.10.3).

1. **react-markdown URL handling.** Rendered `![a](/tmp/x.png) ![b](file:///tmp/y%20z.png) ![c](https://example.com/q.png?d=1) ![d](rel/p.png) ![e](/tmp/with space.png) ![f](</tmp/with space.png>)`.
   - With the default `urlTransform`: `/tmp/x.png`, `https://...` and `rel/p.png` are kept. The `file:` source becomes an empty `src`. So `file://` images can never show today.
   - `![e](/tmp/with space.png)` is not an image at all; it stays literal text. `![f](</tmp/with space.png>)` becomes `src="/tmp/with%20space.png"`. Markdown percent-encodes the path, so the receiver must decode it once.
   - A custom `urlTransform(url, key, node)` is called with `key === "src"` and `node.tagName === "img"` for every image, before encoding is undone. It receives `file:///tmp/y%20z.png` and `/tmp/with%20space.png`.
2. **What Electron loads without a scheme.** A sandboxed, context-isolated window loaded a page with `<img src="/tmp/.../x.png">`, `<img src="file:///tmp/.../x.png">` and `<img src="http://127.0.0.1:<port>/remote.png?leak=1">`.
   - `file://` page (built and packaged app): all three loaded, including the bare path.
   - http page (dev): the bare path and the `file://` URL failed; the remote image loaded.
   - The local HTTP server got the `?leak=1` request in both cases. So remote markdown images load today. The brief said they do not; that premise is false. This change stops them (Decision 4).
   - Because the built app's `file://` page loads bare paths by itself, the e2e test must check that the `src` uses the new scheme. A test that only checks that the image loaded would pass without the change.
3. **Scheme URL round trip.** With a scheme registered as `{ standard: true, secure: true }`, the URL `pi-gui-image://local/${encodeURIComponent("/tmp/spike-inline-img/sp ace#1.png")}` reached `protocol.handle` as `pathname` `/%2Ftmp%2Fspike-inline-img%2Fsp%20ace%231.png`. `decodeURIComponent(pathname.slice(1))` gave back the exact path, with the space and `#`. An encoded `..` (`%2Ftmp%2F..%2Fetc%2Fx.png`) also arrives unchanged, so the handler sees the full path and Chromium does not normalise it.

## Goals / Non-Goals

**Goals:** show local images from markdown, served by main under strict rules; a fallback for images that cannot show; a viewer with the name and Previous and Next; agent guidance.

**Non-Goals:** remote images, relative paths, copying images into session storage, any new IPC or preload API.

## Decisions

### 1. A separate scheme, `pi-gui-local-image`

Add `apps/desktop/contracts/local-images.ts`:

```ts
export const LOCAL_IMAGE_SCHEME = "pi-gui-local-image";

/** The markdown image source when it names a local file: a local absolute path or a file URL. */
export function localImageSource(src: string): string | null; // rule in review fix R1.1

/** The URL main serves a local markdown image on. `source` is the src as markdown gives it. */
export function localImageUrl(source: string): string {
  return `${LOCAL_IMAGE_SCHEME}://file/${encodeURIComponent(source)}`;
}

/** The file name the viewer shows for a local markdown image source. */
export function localImageName(source: string): string;
```

`localImageSource` accepts a path that starts with one `/` (not followed by `/` or `\`), a Windows drive path (`C:/` or `C:\`), or a `file://` URL. It returns `null` for `//host`, `\\host`, `/\host` and everything else. The window never tries a network form; main refuses it too (Decision 2). Exact rule: review fix R1.1.

`localImageName` takes a `file://` URL's pathname before decoding, decodes a bare path without cutting `?` or `#`, and returns the text after the last `/` or `\`. Exact rule: review fix R1.3.

Why a new scheme and not a new host on `pi-gui-image`: tool rows only accept `pi-gui-image://` sources (`isShownToolImageUrl`). Keeping local files on their own scheme means a tool result can never reach a local file, and `transcriptImageResponse` stays unchanged.

In `main.ts`, add `{ scheme: LOCAL_IMAGE_SCHEME, privileges: { standard: true, secure: true } }` to `protocol.registerSchemesAsPrivileged`, and next to the `TOOL_IMAGE_SCHEME` handler: `protocol.handle(LOCAL_IMAGE_SCHEME, (request) => localImageResponse(request.url));`. No `supportFetchAPI` and no `corsEnabled`: the window can show the image but `fetch` cannot read it. Extension view frames cannot load it, because their CSP allows `img-src data:` and their own origin only.

### 2. The serving rules in main

Add `apps/desktop/electron/conversation/local-images.ts`:

```ts
export async function localImageResponse(requestUrl: string): Promise<Response>;
```

Steps, each failure answering `new Response("Not found", { status: 404 })`:

1. Parse the URL. Require host `file`. Take `decodeURIComponent(url.pathname.slice(1))` as the markdown source. Catch decode errors.
2. Turn the source into a path with the pure `localImagePath(source, platform)` (review fix R1.1). It accepts only local absolute paths: one leading `/`, a Windows drive path, or a `file://` URL with no host or `localhost`. It refuses any path that starts with two separators after decoding (UNC, `\\?\`, `//host`). This runs before any file system call, so main never contacts a network share.
3. Require the lower-cased `path.extname(p)` to be one of `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`.
4. Open the file once with `fs.promises.open(p, O_RDONLY | O_NONBLOCK)`, so a pipe or other special file does not block. `handle.stat()` must be `isFile()`. Every later step uses this handle, so the checked file is the read file (review fix R1.2).
5. Read only the first 12 bytes from the handle. Sniff them:
   - PNG: `89 50 4E 47 0D 0A 1A 0A` -> `image/png`
   - JPEG: `FF D8 FF` -> `image/jpeg`
   - GIF: ASCII `GIF87a` or `GIF89a` -> `image/gif`
   - WebP: ASCII `RIFF` at 0 and `WEBP` at 8 -> `image/webp`
     No match fails.
6. Answer `new Response(Readable.toWeb(handle.createReadStream({ start: 0 })), { headers: { "content-type": <sniffed type> } })`. The file is streamed and never held in memory in full. On any failure close the handle.

The type comes from the bytes, not the extension: a PNG named `.jpg` is served as `image/png`. Both checks must pass, as the brief asked ("check the content, not only the extension").

Any absolute image path on the machine can be shown. This is the trust level the brief accepted: the window is app code, the scheme serves only image formats, and it cannot be read with `fetch`. There is no size limit: streaming keeps main's memory bounded, and a limit is not in the brief.

### 3. Rendering in `MessageMarkdown`

- Pass `urlTransform={markdownUrlTransform}` to `ReactMarkdown`:
  ```ts
  function markdownUrlTransform(url: string, key: string, node: Element): string {
    return key === "src" && node.tagName === "img" ? url : defaultUrlTransform(url);
  }
  ```
  (`defaultUrlTransform` is exported by react-markdown; `Element` from `hast`.) Links keep today's behaviour. Image sources reach the `img` component unchanged, so `file://` sources survive (spike 1).
- Add an `img` entry to `markdownComponents` (both the plain and the file-link variant): `img: ({ src, alt }) => <MarkdownImage src={typeof src === "string" ? src : ""} alt={alt ?? ""} />`.
- `MarkdownImage` (new, in `message-markdown.tsx`):
  - `const source = localImageSource(src)`. Keep `failed` state, set by the image's `onError`.
  - When `source` is `null` or `failed`, render the fallback: `<span className="message__image-missing" data-testid="inline-image-missing">{alt} <code>{shownSource}</code></span>`. `shownSource` is the decoded source (`decodeURIComponent` in `try`, raw on error). For a non-local source it is the raw `src`. No `img` element is rendered, so nothing is requested (spike 2 shows a rendered `img` would load a remote URL).
  - Otherwise render `<button type="button" className="message__image" data-testid="inline-image" data-image-src={localImageUrl(source)} data-image-name={localImageName(source)} aria-label={`View ${localImageName(source)}`} onClick={...}><img alt={alt} src={localImageUrl(source)} onError={() => setFailed(true)} /></button>`.
- The `img` element is inline in a `<p>`. A `button` is valid inline content, so the markup stays valid.

### 4. Remote and relative image sources show the fallback

The brief keeps remote images out of scope "so they are not loaded, as today". Spike 2 shows they do load today. This change makes the brief's intent true: every markdown image source that is not local renders the fallback from Decision 3 and is never requested. Relative paths get the same fallback. This is the only behaviour change outside the brief's list; the lead reports it to the user.

### 5. Viewer: name, group and navigation

In `image-attachment-thumb.tsx`:

```ts
export interface ViewerImage {
  readonly src: string;
  readonly name: string;
}

export function ImageViewer(props: {
  readonly images: readonly ViewerImage[];
  readonly startIndex: number;
  readonly onClose: () => void;
}): ReactPortal;
```

- `ImageViewer` keeps `index` state, starting at `startIndex`. It shows `images[index]`.
- It renders `<div className="image-viewer__name" data-testid="image-viewer-name">{name}</div>` above or below the image, and keeps the dialog's `aria-label` equal to the current name.
- When `images.length > 1` it renders `<button aria-label="Previous image" className="image-viewer__prev" disabled={index === 0}>` and `<button aria-label="Next image" className="image-viewer__next" disabled={index === images.length - 1}>`. With one image it renders neither.
- In `handleKeyDown`, `ArrowLeft` and `ArrowRight` move the index by one within the bounds, with `preventDefault()` and `stopPropagation()`. They do nothing at the ends. Tab and Escape keep today's behaviour.
- When a move disables the focused button, focus goes to the first enabled of Next, Previous and Close, never to the dialog root, so the focus trap keeps working (review fix R1.5).
- `ImageAttachmentThumb` gets an optional `group?: readonly ViewerImage[]` prop. When it opens the viewer it passes `images = group ?? [{ src, name }]` and `startIndex = max(0, group.findIndex((image) => image.src === src))`. Callers that show several images pass the group:
  - `timeline-item.tsx`, tool row: `group = images.map((image, index) => ({ src: image.src, name: `${item.toolName} image ${index + 1}` }))`, built once per render.
  - `composer-surface.tsx`: the composer's image attachments, with the same `src` and `name` as each thumb.
  - User message attachments in `timeline-item.tsx` and `queued-composer-messages.tsx` pass no `group`. They keep a single-image viewer, which now shows the name. This keeps the change minimal; no scenario covers groups there.
    If two images in a group have the same `src`, `findIndex` picks the first. This is acceptable.
- Markdown group: `MessageMarkdown` keeps `viewer: { images: ViewerImage[]; startIndex: number } | null` state and a `ref` on its `.message__content` div. It provides an `openImage(button: HTMLElement)` callback to `MarkdownImage` through a React context created in `message-markdown.tsx`, so the module-level `PLAIN_MARKDOWN_COMPONENTS` stays constant. `openImage` reads `root.querySelectorAll<HTMLElement>("[data-testid=inline-image]")` in document order, keeps the clicked button and the buttons whose `img` has loaded (`complete && naturalWidth > 0`), maps each to `{ src: el.dataset.imageSrc, name: el.dataset.imageName }`, and opens at the index of the clicked button. Images that failed render as fallbacks, and images still loading are left out, so a later failure cannot leave a broken slide (review fix R1.4). When `viewer` is set, `MessageMarkdown` renders `<ImageViewer images={...} startIndex={...} onClose={() => { setViewer(null); focus the button that opened it }} />`.
- So the group is one `MessageMarkdown` block: one message, one question card body, or one tab.

### 6. CSS

In `apps/desktop/src/styles/main.css` next to the `.image-viewer` rules:

- `.message__image`: no border or background, padding 0, `cursor: zoom-in`, `display: inline-block`, `max-width: 100%`. Its `img`: `max-width: 100%`, `max-height: 360px`, `border-radius` like the attachment thumbs, `display: block`.
- `.question-card .message__image img`: `max-width: min(100%, 320px)`, `max-height: 160px`, `width: auto`, `height: auto`, `object-fit: contain`. This covers the card body and the card tabs. The card body is capped at `min(45vh, 480px)`, so a 360px image would fill it and hide the text and options; at 160px the text around the image stays readable. Clicking opens the full size in the viewer.
- `.message__image-missing`: muted text colour, the `code` inside wraps (`word-break: break-all`).
- `.image-viewer__name`: a caption in the viewer, light text on the dark backdrop, centred.
- `.image-viewer__prev`, `.image-viewer__next`: round buttons on the left and right edges, vertically centred, like `.image-viewer__close`; `:disabled` at reduced opacity.

### 6a. Remote images

See Decision 4. The user was asked about remote images, gave no answer and said to continue, so the draft stands: non-local markdown images are never requested.

### 7. Agent guidance

- In `plugins/lifecycle/extensions/lifecycle.ts`, `ask_user` `context` description: add one sentence after "Use headings, lists, tables and code spans where they help.":
  `"To show a screenshot or other image, embed it in this context as a markdown image with its absolute path, like ![alt](/absolute/path.png); it shows inline in the card and opens full size on click. Do not point the user to a folder, and do not refer to images earlier in the thread: the card covers the thread, so the user cannot see them while deciding. Wrap a path that has spaces in angle brackets: ![alt](</path/with space.png>)."`
- In `plugins/lifecycle/prompts/ask.md`, add one bullet after the `context` bullet with the same content:
  `- To show screenshots or other images, embed each one in the context itself as a markdown image with its absolute path, like ![alt](/absolute/path.png). It shows inline in the card and opens full size on click. Do not point the user to a folder, and do not refer to images earlier in the thread: the card covers the thread, so the user cannot see them while deciding. Wrap a path that has spaces in angle brackets: ![alt](</path/with space.png>).`
- `ask.md` is the lead's asking guidance: `lifecycle.ts` adds it to the prompt of every role that may ask the user. `lead.md` itself has no section on asking, so it is not changed.

## Risks / Trade-offs

- [Any local absolute image path is readable as an image by the window; network paths are not] -> only image signatures are served, and only as an `img` source; `fetch` cannot read the scheme. Accepted in the brief.
- [An agent writes a path with spaces without angle brackets] -> markdown does not parse it as an image, so it shows as literal text. The guidance says to use angle brackets.
- [Remote images that showed before now show the fallback] -> intended; see Decision 4.
- [The DOM query for the markdown group] -> scoped to the block's own root; the order matches the reading order.

## Test notes

- `apps/desktop/tests/unit/local-images.spec.ts`: the source, path and name rules are pure and tested per platform (review fix R1.1 and R1.3). The FIFO and 3 GiB sparse cases are in R1.2. For the serving test, call `localImageResponse(localImageUrl(source))` directly. Write the fixtures into a fresh temp folder. Build the JPEG, GIF and WebP fixtures from their signature bytes plus padding; the serving rules check only signatures. Check `status`, `content-type` and the bytes. For the 404 cases, check that the body is not the file's bytes.
- `apps/desktop/tests/core/inline-images.spec.ts`: seed the assistant messages with `appendMessagesToSessionFile` as `message-markdown.spec.ts` does, and ask questions with a `hostUiRequest` select event whose title is `<question>\n\n<context>`, as `ask_user` builds it (review fix R1.6). Write the PNGs with `writeTinyPng` into a folder from `makeWorkspace`. For `big.png`, add `writeSolidPng(filePath, width, height)` to `tests/helpers/electron-app.ts`: it writes a valid one-colour RGB PNG built with `node:zlib` `deflateSync` and a CRC32 per chunk (IHDR, IDAT, IEND). A 4x4 image cannot test the card size cap. Measure the card image with `boundingBox()` after it has loaded (`complete && naturalWidth === 1600`). Check `src` starts with `pi-gui-local-image://` (spike 2: the built app's `file://` page would load a bare path without this change). For the remote case, follow review fix R1.8: a main request recorder registered before the message is added, a final local image to wait on, and no sleep. The wide-image check is R1.7 and the loading-image group check is R1.4.
- `apps/desktop/tests/core/tool-output-images.spec.ts`: add a new test with two shown image blocks with different sizes, so the test can tell them apart (review fix R1.9).
- `apps/desktop/tests/core/composer-attachments-while-running.spec.ts`: add the sent and queued name test as a new test. Reuse the setup of "shows an image pasted while the thread is running" (the hanging OpenAI server, the two pastes and the two sends), moved into a shared local function if both tests need it. The sent image is the thumb `View sent-with-first-prompt.png` inside `.timeline-item__attachments`; the queued one is the thumb `View pasted-during-run.png` inside `.queued-composer-attachment`. Check `image-viewer-name` and that `Previous image` and `Next image` have count 0.
- `apps/desktop/tests/core/attach-image.spec.ts`: add the composer group test. Write `one.png` and `two.png` with `writeTinyPng`, call `stubNextOpenDialog(harness, [onePath, twoPath])`, then click "Attach files" once.
- `plugins/lifecycle/test/prompts.test.ts`: read `ask.md`, and get the `ask_user` tool from the extension with the fake `pi` pattern the file already uses for `set_stage`.
