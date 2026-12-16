## 1. Core: blocks and markdown parsing

- [x] 1.1 Write `crates/pi-remote-core/tests/markdown.rs` with `markdown_blocks_cover_github_elements` (scenario "Every supported element becomes the right block") and see it fail
- [x] 1.2 Add the dependencies of design section 3 to `crates/pi-remote-core/Cargo.toml` (target split for syntect and two-face)
- [x] 1.3 Add the view types of design section 1 to `view.rs`; change `ItemView::Message` to `{ index, text }` and add `ItemView::Reply`
- [x] 1.4 Add `src/markdown.rs` with `render` and `render_count` and the parsing rules of design section 2; export it from `lib.rs`
- [x] 1.5 Run `node scripts/check-cargo-test.mjs pi-remote-core markdown markdown_blocks_cover_github_elements`, commit (with this OpenSpec change) and push; open the draft pull request against `jk`

## 2. Core: highlighting

- [x] 2.1 Write `code_blocks_arrive_as_highlighted_runs` in `tests/markdown.rs` and see it fail
- [x] 2.2 Add highlighting as in design section 3 (lazy syntax set, in-code theme, line-ending strip, run merge, plain fallback)
- [x] 2.3 Run `node scripts/check-cargo-test.mjs pi-remote-core markdown code_blocks_arrive_as_highlighted_runs`, commit and push

## 3. Core: reply items, streaming and the cache

- [x] 3.1 Update `tests/items.rs` `consecutive_tool_entries_fold_into_one_group` to the modified scenario, and write `streaming_reply_reparses_and_finished_reply_renders_once` in `tests/markdown.rs`; see them fail
- [x] 3.2 Add `Mirror::replies` and `refresh_replies`, call it in `RemoteCore::update`, and build `ItemView::Reply` / `ItemView::Message` in `items.rs` from the cache (design section 4)
- [x] 3.3 Fix other tests that read `ItemView::Message`; keep `tests/demo.rs` passing
- [x] 3.4 Run both checks, `pnpm check:rust` and `node scripts/check-remote-core-portable.mjs`, commit and push

## 4. App: drawing and demo content

- [x] 4.1 Change the demo content in `demo.rs` (design section 6)
- [x] 4.2 Write `testMarkdownReplyRenders` and change `testOpenThreadStreamsAndLoadsOlder` in `apps/ios/PiUITests/DemoTests.swift` (design section 7)
- [x] 4.3 Add `ReplyView.swift`, update `ThreadScreen.swift` and `MessageView.swift` (design section 5)
- [x] 4.4 Run `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testMarkdownReplyRenders`, `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testOpenThreadStreamsAndLoadsOlder --no-build` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testToolCallsFold --no-build`, then `pnpm check:ios`; commit and push

## 5. Cost record

- [ ] 5.1 Write `apps/ios/scripts/markdown-cost.test.mjs` (design section 8) and add it to `test:guards` in `package.json`; see it fail on the README without the section
- [ ] 5.2 Add `crates/pi-remote-core/examples/markdown_cost.rs`
- [ ] 5.3 Measure the size before (base `jk` in a temporary worktree outside this one) and after, and the first-render time; write the `## Markdown cost` section in `apps/ios/README.md`
- [ ] 5.4 Run `node --test apps/ios/scripts/markdown-cost.test.mjs`, commit and push

## 6. Close

- [ ] 6.1 Run every scenario check, `pnpm check:rust`, `pnpm check:ios`, `node scripts/check-remote-core-portable.mjs` and the full `node apps/ios/scripts/ios.mjs test`; report the commands and results
