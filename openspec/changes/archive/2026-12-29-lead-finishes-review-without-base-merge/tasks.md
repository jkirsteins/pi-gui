# Lead finishes review without a base merge - tasks

## 1. Measure

- [x] 1.1 Live check `review-finish.live.mjs` with five scenes, run on the lead's model and on Opus 5.5 with the old instructions.
- [x] 1.2 Replay of the real thread at the point of the lapse, with the old instructions, on both models.

## 2. Change

- [x] 2.1 `lead.md`, Review section: ask only for the archive and ready.
- [x] 2.2 `always.md`, rule 7: the base is merged in only when the merge queue asks, once the pull request is open.
- [x] 2.3 `prompts.test.ts`: "the lead asks only for the archive and ready when the review is over".

## 3. Measure again

- [x] 3.1 The same replay with the new instructions, on both models.
- [x] 3.2 The live check and the plugin's tests with the new instructions.
