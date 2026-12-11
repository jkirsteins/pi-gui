## Why

Agents take screenshots, for example of UI mockups, and want to show them to the user. A lead embedded them in its reply as markdown images such as `![Steps](/tmp/workflow-order-poc/shots/1-steps-variant.png)`. The files existed, but the user saw no image. The lead then pointed the user to the folder instead. The user wants screenshots to show inline, in transcript messages and in `ask_user` question cards.

Today a markdown image with a local path does not show in dev, because the path resolves against the dev server page. A `file://` URL never shows, because react-markdown empties it. Remote `http(s)` markdown images do load today, which lets a message leak data in a query string or track reads.

The second reason is the full-size image viewer. During the discussion the user asked: "full size images should make sure we see the filename and have next/previous image buttons too". Today the viewer shows one image, with no file name and no way to move to the next one. This request covers the viewer wherever it opens, not only for agent screenshots: inline markdown images, tool row images, the composer's image attachments, and the image attachments of sent and queued messages.

## What Changes

- Markdown images whose source is a local absolute path show inline. A local absolute path is a path that starts with one `/`, a Windows drive path such as `C:/x.png` or `C:\x.png`, or a `file://` URL with no host or the host `localhost`. They show in every place that renders message markdown: assistant messages, question card context and tabs, and the other markdown blocks.
- Main serves these images through a new scheme, `pi-gui-local-image`. It serves a file only when its extension is png, jpg, jpeg, gif or webp and its first bytes match one of those formats. Anything else gets a 404.
- Network paths (`//host`, `\\host`, `\\?\` forms, and `file://` URLs with another host) are refused before main touches the file system.
- Main opens the file once, checks that it is a regular file and checks its signature on that open file, without blocking on special files such as pipes. It reads only the first bytes before the check, then streams the file. There is no size limit.
- An image that cannot be shown shows its alt text and its source instead of a broken-image icon. This covers a missing file, a file that is not an image, a relative path, and a remote `http(s)` source.
- **Behaviour change: remote markdown images are no longer loaded.** Today a markdown image with an `http(s)` URL loads and shows; a spike confirmed this in dev and in the built app. After this change, every markdown image that is not a local file (an `http(s)` URL or a relative path) shows its alt text and source as text, and the app never requests it. Reason: an agent or a prompt injection could use image URLs to leak data in query strings or to track reads.
- Inside a question card an image shows at most 320px wide and 160px high, so the context stays readable. The user saw no images in the original case because they were in the message above the card, and the card covered it.
- Clicking an inline image opens the existing full-size image viewer.
- The viewer shows the image's name. It gets Previous and Next buttons and the Left and Right arrow keys. They move through the images of the same markdown block, the same tool row, or the composer's image attachments. With one image there are no buttons. Image attachments in sent and queued user messages keep today's single-image viewer, with the name added.
- The `ask_user` tool's `context` description and the lifecycle's asking guidance (`plugins/lifecycle/prompts/ask.md`, which the lead loads) tell agents to embed screenshots in the card context itself as `![alt](/absolute/path.png)`, not to point the user to a folder, and not to refer to images earlier in the thread.

Out of scope: loading remote images, relative image paths, and copying images into session storage. A deleted file shows the fallback.

## Capabilities

### New Capabilities

- `inline-images`: showing local images from message markdown, the rules main uses to serve them, the fallback, the image viewer's name and navigation, and the agent guidance to use them.

### Modified Capabilities

None.

## Impact

- `apps/desktop/contracts/local-images.ts` (new): scheme name and URL helpers.
- `apps/desktop/electron/conversation/local-images.ts` (new): the serving rules.
- `apps/desktop/electron/main.ts`: register and handle the scheme.
- `apps/desktop/src/features/conversation/message-markdown.tsx`: `img` rendering and URL handling.
- `apps/desktop/src/features/conversation/image-attachment-thumb.tsx`: viewer name and navigation, image groups.
- `apps/desktop/src/features/conversation/timeline-item.tsx` (tool rows) and `composer-surface.tsx`: pass image groups.
- `apps/desktop/src/styles/main.css`: CSS for inline images, the fallback and the viewer controls.
- `plugins/lifecycle/extensions/lifecycle.ts`, `plugins/lifecycle/prompts/ask.md`: agent guidance.
- `docs/architecture.md`: one paragraph on the new scheme.
