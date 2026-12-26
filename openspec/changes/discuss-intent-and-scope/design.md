## Context

- The lead's Discuss instructions live in `plugins/lifecycle/prompts/lead.md`, section `## Discuss`. Line 7 says "Find out what the user wants and why. Ask one question at a time. Test assumptions instead of listing them." Lines 9 to 22 give the summary shape.
- The plugin does not parse the summary. The card, the stored `understanding`, the Intent tab and the designer's system prompt all use the text as it is (archived change `2026-12-15-discuss-understanding-confirmation`). So a new shape needs only new prompt text.
- `nameLead` in `plugins/lifecycle/extensions/lifecycle.ts` returns early when the task has no `taskName`. It runs in `before_agent_start` and after every `set_stage`. So a lead in discuss keeps its plain title until it calls `set_stage` with a `task_name`.
- The sidebar and the phone projection already parse `[Discuss] <title>`: `STAGES` in `apps/desktop/contracts/stage-title.ts` holds "Discuss", and `stage_badge` in `crates/pi-remote-core/src/mirror.rs` turns any stage into a neutral label.
- The Discuss badge has no modifier CSS. It uses the base `.session-row__stage` style, the same as Design.

Sources used for the Discuss method (cited, not copied):

- Shape Up, ch. 3 "Set Boundaries" (narrow the problem, ask why) and ch. 6 (no-gos, rabbit holes, appetite).
- Martin Fowler, "Yagni" and "the simplest thing that could possibly work".
- The superpowers brainstorming skill (echo back, look for a cheaper path, one-line notes).
- GitHub Spec Kit `/specify` and `/clarify` (a question budget, impact order scope > security > UX > technical, Assumptions, a recommended option).
- MoSCoW "Won't have this time" (the Dropped or deferred section).
- Premortem, used only for backlog suggestions.

## Spikes

1. **Placeholder name at the first run.** Code: `createSession` in `packages/pi-sdk-driver/src/session-supervisor.ts` (around line 1016) appends `record.title` as session info, and `app-store-worktree.ts` (line 168) passes "New thread" when no title is given. So `pi.getSessionName()` returns "New thread" at the lead's first `before_agent_start`.
2. **A discuss lead today.** Spike `/tmp/discuss-spike/b.test.ts` loads the plugin in a task worktree, sends a first message and runs `before_agent_start` with the session name "New thread". Result: the name stays "New thread". No tag.
3. **Parsing.** `splitStageTitle("[Discuss] New thread")` returns `{ stage: "Discuss", title: "New thread" }`. `splitStageTitle("[Discuss] TASK-3: Shape it")` returns stage Discuss, backlog task TASK-3 and title "Shape it".
4. **Tag versus auto-title, in the real app.** Spike `/tmp/discuss-spike/e2e/spike.spec.ts`, run with the built app of the primary checkout. A project extension calls `pi.setSessionName("[Discuss] " + pi.getSessionName())` in `before_agent_start`. The thread starts with deferred auto-title. Results:
   - the extension saw the name "New thread";
   - the session title became "[Discuss] New thread" and one `.session-row__stage--discuss` badge showed before the generated title landed;
   - after the generated title "Shape the intake" was resolved, the title stayed "[Discuss] New thread". `generateAndApplyAutoTitle` skips when the current title is not exactly "New thread".

   So tagging alone would cost every task thread its generated title. The app must keep the tag.

## Decisions

### The Discuss method in `lead.md`

Replace line 7 of the Discuss section with these bullets, word for word:

```
- Find the real problem first: the situation and the pain today, not only the solution the user asked for. When the reason is not plain, ask one "why". Split a request that holds several unrelated problems, and keep one problem per task.
- Read the code before you ask. Look for a simpler path first: an existing feature, a config change, no code at all, or a smaller change. Say which path you recommend and why, as your own call. Do not just agree with the user's first idea.
- Cut scope to the smallest end-to-end slice that solves the problem. For every other piece, ask "has this actually happened?". Drop anything that could become an issue but has not yet, and name the trigger that would bring it back.
- Run a short premortem: imagine the change failed. Offer at most 3 rare, impactful, non-obvious concerns as backlog suggestions, not as scope. File one only if the user agrees.
- Ask about 5 questions at most, one at a time. Ask only what changes the scope, security or the user experience, in that order, and never how to build it. Ask each with `ask_user`: 2 to 4 options, your recommended option first, and a line on why the answer matters. Never ask what the code can answer. Pick sensible defaults for the rest and list them under Assumptions.
```

The bullet that starts "When the requirements are clear" stays as it is.

### The summary shape in `lead.md`

Replace the sentence that introduces the shape and the fenced template (lines 9 to 22) with the text inside the five-backtick block below, word for word. The template's own fence is four backticks, as today.

`````
- The summary is concise, high level and user-facing: no file paths or commands. Keep each section to a few lines; the designer turns the summary into the proposal, so it is not a second spec. Write "None." under a section that has nothing. Use this shape (the Mermaid diagram shows what you understood, such as a user flow, a lifecycle or state change, or an architecture or data flow, or one line says no diagram would help):

````
**Here's my understanding of what you want:**

**Problem**
For <who it is for>. <The situation and the pain today, in one or two sentences.>

**Requirements**
- <What must be true after the change, as observable behaviour: 2 to 5 bullets>

**Simpler options considered**
- <An existing feature, a config change, no code or a smaller change, and why it is or is not enough: one line each>

**MVP scope**
- <The smallest end-to-end slice that solves the problem: 1 to 5 bullets>
Not changing: <one sentence naming what stays as it is>.
<A Mermaid diagram in a ```mermaid block, or one line saying no diagram would help>

**Dropped or deferred**
- <What is left out> - back when <the trigger that would bring it back>

**Assumptions**
- <A default you picked instead of asking: one line each>

**Backlog suggestions**
- <A rare, impactful, non-obvious concern, at most 3, filed only if the user agrees>

**Validation**
- <2 to 4 high-level checks in plain words, with no commands, file paths or scenario syntax>
````
`````

- The "Why:" line goes. The Problem section carries the why.
- The rest of the Discuss section (card, backlog task card, `backlog_task`) stays as it is.
- `workflow-lead.md` names only the card. It needs no change.

### The Discuss tag on a lead without a task name

In `nameLead`, when the task has no `taskName`:

- if the stage is not discuss, return (no change from today);
- read `const current = pi.getSessionName()?.trim()`; if it is empty or undefined, return;
- if `current` starts with `[Discuss] `, return;
- otherwise call `pi.setSessionName(`[Discuss] ${current}`)`.

Why it works with the rest:

- `before_agent_start` runs `nameLead` on every run. So the tag appears at the first run, and a user's rename during discuss is tagged again at the next run.
- The supervisor adopts an extension's rename at `agent_start` (`adoptSessionNameAndConfig`), so the sidebar shows the badge at once (spike 4).
- When the lead calls `set_stage` with a `task_name`, the existing branch builds `[Discuss] <task>` or `[Design] <task>` from `sessionName`, as today. Nothing else changes there.
- A thread started with a title (for example by `start_thread`) has no pending auto-title. It becomes `[Discuss] <that title>`.

### The generated title keeps a stage tag

Add to `apps/desktop/electron/conversation/thread-title-constants.ts`:

```ts
/** "" for the placeholder, "[Stage] " for "[Stage] <placeholder>", undefined for any other title. */
export function placeholderStageTag(title: string | undefined): string | undefined
```

- `title === NEW_THREAD_PLACEHOLDER_TITLE` -> `""`.
- Otherwise, when `splitStageTitle(title)` from `../../contracts/stage-title` has a `stage`, no `backlogTask`, and `title` equal to the placeholder -> `title.slice(0, title.length - NEW_THREAD_PLACEHOLDER_TITLE.length)`.
- Anything else -> `undefined`.

`placeholderStageTag` is used by the stale-snapshot guard below. The generated title does not use it (review fix round 1): the desktop state can lag the runtime, so the title must be checked where the session lives.

The supervisor applies the generated title over the live session name:

- `SessionDriver.renameSession` in `packages/session-driver/src/types.ts` gets an optional third parameter `options?: { readonly overPlaceholders?: readonly string[] }`: the exact live names the title may replace. Each ends with "New thread". `PiSdkDriver.renameSession`, `RuntimeDriver.renameSession` (`apps/desktop/electron/runtime/runtime-driver.ts`) and `SessionSupervisor.renameSession` pass it on.
- In `SessionSupervisor.renameSession`, when `options?.overPlaceholders` is set, read `const live = record.session?.sessionManager.getSessionName()?.trim() ?? record.title`. When `live` is not in the list, return without writing. Otherwise the new title is `` `${live.slice(0, live.length - NEW_THREAD_PLACEHOLDER_TITLE.length)}${nextTitle}` ``. The supervisor has no tag rule of its own (review fix round 2). Without the option, nothing changes.
- The list comes from the desktop's one stage-tag source. `apps/desktop/contracts/stage-title.ts` exports `STAGE_TAG_NAMES = [...STAGES, ...Object.keys(LEGACY), "CI"]`, and `TAGGED` is built from it. `thread-title-constants.ts` exports `PLACEHOLDER_TITLES = [NEW_THREAD_PLACEHOLDER_TITLE, ...STAGE_TAG_NAMES.map((name) => `[${name}] ${NEW_THREAD_PLACEHOLDER_TITLE}`)]`. So the supervisor and `placeholderStageTag` accept the same titles.
- In `generateAndApplyAutoTitle` (`apps/desktop/electron/workspace/app-store-worktree.ts`), remove the `currentSession?.title` condition and the `placeholderStageTag` call. Keep the pending-token check. Call `store.driver.renameSession(sessionRef, generatedTitle, { overPlaceholders: PLACEHOLDER_TITLES })`.

### A stale tagged placeholder does not replace a resolved title

`updateSessionRecord` in `apps/desktop/electron/conversation/app-store-session-state.ts` keeps the current title when a queued session snapshot carries the placeholder and the current title is resolved. It now uses `placeholderStageTag` on both sides: the current title is kept when `placeholderStageTag(snapshotTitle) !== undefined` and `placeholderStageTag(session.title) === undefined`.

Evidence: while looping the end-to-end test of scenario 4, the implementer saw a stale snapshot with "[Discuss] New thread" overwrite the generated title "[Discuss] Shape the intake" in `updateSessionRecord`. About half the runs failed. With the guard change (commit 859ad4acb), the test passed 16 runs in a row. The plugin's rename at `agent_start` and the auto-title rename both emit session updates, so an older event can arrive after the newer title. The plain guard covered only "New thread", not the tagged form.

Because the race shows only in about half of the end-to-end runs, the guard has its own unit test, `apps/desktop/tests/unit/session-title-guard.spec.ts`, which calls `updateSessionRecord` directly. Spike `/tmp/discuss-spike/unit/g.spec.ts` (run with the worktree's Playwright) gave, on the current code: "[Discuss] New thread" over "[Discuss] Shape the intake" -> "[Discuss] Shape the intake"; "New thread" over it -> "[Discuss] Shape the intake"; "[Discuss] New thread" over "New thread" -> "[Discuss] New thread"; "Renamed" over "[Discuss] Shape the intake" -> "Renamed". On the code before commit 859ad4acb, the first case gives "[Discuss] New thread", because the old condition compared the snapshot with "New thread" exactly. So the test fails on the old code.

A manual rename still wins: it clears the pending auto-title and sets a title that is not a placeholder. The existing test "manual rename beats a delayed auto-title result" keeps covering that.

### Tests

- `prompts.test.ts`: the test "the lead writes an understanding summary and the user confirms it on a card" drops "Why:" and "3 to 5" and checks the new section headings. A new test checks the Discuss method phrases. Both read only the Discuss section.
- `discuss-title.test.ts` (new): uses `harness()` from `test/support/harness.ts` with `role: "lead"` and `state: { stage: "discuss" }`. The harness gets an option `sessionName?: string` that seeds the name, a `setSessionName` that records it, and an accessor `name()`. Default behaviour without the option stays as today.
- `new-thread-auto-title.spec.ts`: a new test with a project extension, as in spike 4 (`writeProjectExtension`). It stands in for the lifecycle plugin, so the test does not need a lifecycle worktree.
- `sidebar-stage-badge.spec.ts`: `launchWithBadges` seeds one more thread "[Discuss] Shape the intake", and a new test "discuss badge text is legible" checks it in light and dark, like the closed and merged badge tests.

## Review bar

The checks prove:

- the Discuss section of `lead.md` holds the method phrases and the new summary headings, and still names the card and its options;
- the plugin tags a discuss lead without a task name once, keeps the tag across runs, leaves a nameless session alone, and still names the lead by task after `set_stage` with a `task_name`;
- in the real Electron app, a stage tag put in front of the placeholder shows a Discuss badge before the generated title lands, and the generated title then lands behind the tag and stays;
- the generated title is applied over the session's live name, so a tag the desktop has not seen yet is kept, and a non-placeholder live name is left alone (unit test of `SessionSupervisor.renameSession`);
- a late session update with a plain or tagged placeholder title keeps a resolved title, and any other title still applies (unit test of `updateSessionRecord`);
- the Discuss badge text has at least 4.5:1 contrast in every theme preset, light and dark, selected or not.

Accepted risks, not verified:

- whether a real model follows the new Discuss method (asks fewer questions, cuts scope, writes the new shape). Prompt text is checked, not model behaviour;
- the phone app's Discuss badge (it uses the existing generic stage label code);
- a stale catalog title "[Discuss] New thread" after a crash between the auto-title and the catalog write (see Left out).

## Left out

- Plugin-side checks that the summary has the new sections: the brief rules it out, and the plugin does not parse the summary today.
- Extending the catalog heal in `resolvedCatalogSessionTitle` (`packages/pi-sdk-driver`) to tagged placeholders: not seen with a tag. Back when a reopened thread shows "[Discuss] New thread" although a title was generated.
- Phone app changes: not needed, it already labels any stage.
- A separate unit test of `placeholderStageTag`: the end-to-end test covers it.
- Changing the `understanding` parameter description in `lifecycle.ts`: `lead.md` already gives the shape, and the description needs no change for the lead to follow it.

## Review fix round 1

The plans are in `tasks.md`, section `## Review fix round 1`. Summary:

1. Accepted (rule 1). The reviewer's repro `/tmp/pi-review-262-kq7pkx/tag-delivery.spec.ts` fails again on the current code. The session file holds `New thread`, then `[Discuss] New thread`, then `Shape the intake`, and the final title is `Shape the intake`. Cause: `generateAndApplyAutoTitle` reads the tag from desktop state, which lags the runtime. Fix: the supervisor reads the live session name (see "The generated title keeps a stage tag"). Contract: one new scenario in `thread-auto-title`.
2. Accepted (rule 3). With the reviewer's mutant (`setSessionName` called with the unchanged name), the scenario check still passes. Run: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/discuss-title.test.ts ...` in `/tmp/pi-review-262-kq7pkx`, exit 0. The review bar says "tags ... once". Fix: assert `nameSets()`. Contract: the `task-stages` scenario adds "and the name was set only once".
3. Refuted. Rule 5 names line 18 of `apps/desktop/tests/AGENTS.md`: "Do not add IPC/state shortcuts for visible behavior unless the product surface does not exist yet". The test adds no shortcut. It uses the existing shared helper `startThreadViaIpc`, as all 7 other tests in `new-thread-auto-title.spec.ts` do. Starting the thread is setup. The behaviour under test is the title and the badge, and the test checks them on the visible sidebar.

## Review fix round 2

Plan in `tasks.md`, section `## Review fix round 2`.

1. Accepted (rule 1). `env -u PI_GUI_PROCESS_ROLE node --test /tmp/pi-review-262-kq7pkx/non-stage-title.test.mts` fails on the current code: the name "[Project] New thread" was renamed to "[Project] Shape the intake". `placeholderTagOf` in `session-supervisor.ts` accepts any `[Letters] ` tag, while the desktop's `splitStageTitle` accepts only lifecycle stage tags. Fix: the desktop passes the exact placeholder titles, built from the one stage-tag list in `stage-title.ts`, and the supervisor's own regexp goes. Contract: the scenario "The tag the session holds counts, not the title the desktop last saw" gets one more AND line for "[Project] New thread". Its check command is unchanged.
