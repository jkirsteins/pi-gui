# Design

## Context

- `cardBody` in `plugins/lifecycle/src/card-body.ts` puts the summary in the merge card's body, unchanged.
- In the desktop app, the open question in the thread draws that body as markdown. Local images show there as thumbnails, and a click opens the viewer with Previous and Next. The spec `inline-images` covers this. The small answer card at the message box shows the heading and the options only.
- `set_stage` refuses a summary over 800 characters. Today the image markup counts.
- `mergeLine` in `plugins/lifecycle/src/merge-notice.ts` puts the first line of the summary in a phone notice.
- The plugin runs in many repositories. Its instructions name no app, CI or screenshot tool.

## Decisions

### 1. An image counts for nothing, its caption included

The limit check removes each piece of image markup and the white space after it, trims the rest and counts that. The stored summary keeps the images.

```ts
const MARKDOWN_IMAGE = /!\[[^[\]\n]*\]\((?:<[^<>\n]*>|[^()<>\s]*)\)\s*/g;
const summaryLength = summary.replace(MARKDOWN_IMAGE, "").trim().length;
```

- The rule is about the markup, not about what the app draws. Image markup in code or after a backslash does not count either. To tell it from a drawn image, the check needs a markdown parser, and the plugin has none. Review fix round 1 tried it with a pattern, and that pattern refused a good summary. The cost of the simple rule is small: a recap that shows image markup as text can be longer than 800 characters by that markup.
- The caption does not count. It must hold what the image shows, the commit and the time, so a few captions would use up much of the text.
- The path may be in angle brackets, because the scratch folder's path has spaces.
- A preview link is not an image, so it counts.
- Markup the pattern does not match counts as text. Examples are a caption with square brackets, and a path with spaces but no angle brackets.
- The caption part excludes `[`. Without that, a text with many `![` takes quadratic time.
- The refusal gives the counted length and says it is without the images.
- The `summary` description of `set_stage` says that images do not count, so the lead knows it when it calls the tool. The lead's scenario checks this.

### 2. The implementer takes the screenshots

- It has the running code and knows what changed.
- It takes them after its last code commit, so the caption can name that commit. It takes them again after each later fix that changes what is visible.
- The archive commit changes only `openspec/`, so the screenshots stay current after it.
- The files go in the task's scratch folder and are never committed.
- The instruction is in `implementer.md`, so the lead need not ask. The lead's message for the archive commit stays "Ask for nothing else in that message". If screenshots are missing, the lead asks before that message.

### 3. One line for the lead, next to the summary rule

- The line comes after the summary rule in the Merge section, so it holds for the merge card and the Done card.
- The images come after the text, so the phone notice still starts with text.
- If no screenshot can be taken, the lead says so in the text. The task goes on.

The exact lines are in `tasks.md`.

## Spikes

All ran in the scratch folder, outside the worktree.

- The pattern: 800 characters of text plus two images counts as 800. 801 plus an image counts as 801. A path with spaces and round brackets inside angle brackets is removed whole.
- Speed: the first pattern allowed `[` in the caption and took 28 seconds on 100,000 characters of `![`. The pattern above took 1 ms.
- Code, backticks and escapes (review fix round 2): ten texts with fenced code, an open fence, inline code, unmatched backticks, blank lines and escapes. `marked` said which images are drawn. The simple pattern removed every drawn image in all ten.
- A copy of the plugin with this change and its tests: all 5 scenario checks pass, and all 517 plugin tests pass. With the old source files, the 3 new checks fail. So the new prompt lines break no existing rule about the prompts.

## Review bar

- The checks prove the length rule, that the merge card gets the summary unchanged, and that the instructions and the `summary` description hold the rules.
- They do not prove that a model follows the instructions, that a screenshot shows the right thing, or how the app draws the card. The spec `inline-images` has its own checks for the drawing.

## Risks / Trade-offs

- The app deletes the scratch folder with the worktree. An older card then shows the caption and the path as text. The user accepted this.
- Captions have no length limit. The user sees them, and nobody has misused them.
