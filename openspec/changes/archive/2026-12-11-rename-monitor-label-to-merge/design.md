## Context

The stage id `monitor` and its label "Monitor" live in one place in the lifecycle plugin: the `LABELS` map in `plugins/lifecycle/src/stages.ts`. `stageLabel()` feeds three user-visible texts:

- the lead thread title, through `sessionName()` in `plugins/lifecycle/src/roles.ts` (`[Monitor] <task>`; `[Ready] <task>` when the pull request can merge);
- the composer banner `Stage: <label>` (`showStatus` in `plugins/lifecycle/extensions/lifecycle.ts`);
- the lifecycle message `... stage <label>. Instructions in force: ...` in the same file.

The desktop app does not know stage ids. It parses the lead title with `splitStageTitle()` in `apps/desktop/src/features/threads/stage-title.ts`, whose `STAGES` list holds the tag words. `StageBadge` in `apps/desktop/src/features/threads/sidebar.tsx` draws the parsed word as the badge text, as `Stage: <word>` in `title` and `aria-label`, and as the class `session-row__stage--<word lowercased>`. The sidebar, the backlog view and the task summary all use this parser and badge.

All facts above were read from `origin/jk` (the worktree is about 680 commits behind it).

## Goals / Non-Goals

**Goals:**

- The user sees "Merge" wherever the stage `monitor` is named.
- Old saved titles `[Monitor] <task>` still parse and show the same "Merge" badge.

**Non-Goals:**

- Renaming the id `monitor` in `STAGES`, task state files, the `set_stage` enum, gate code or gate messages.
- Changing "Ready", "Merged", "Done" or "Closed", or any stage behaviour.
- Renaming existing thread titles on disk.

## Decisions

### 1. Change only the label map in the plugin

Set `LABELS.monitor` to `"Merge"` in `stages.ts`. The title, the banner and the lifecycle message all follow. No other plugin code changes. `sessionName()` already special-cases `[Ready]`, so the sequence the user sees becomes `[Merge]` -> `[Ready]` -> `[Merged]`.

### 2. The desktop parser maps the old `[Monitor]` tag to `Merge`

In `stage-title.ts`, replace `"Monitor"` with `"Merge"` in `STAGES`, so `ThreadStage` no longer has `"Monitor"`. Keep a separate accepted old tag: the regex accepts `Monitor` as well, and `splitStageTitle()` returns `stage: "Merge"` for it. Suggested shape: a `LEGACY: Record<string, ThreadStage> = { Monitor: "Merge" }` map, with the regex built from `[...STAGES, ...Object.keys(LEGACY)]`.

Why: the badge, its class and its label come straight from the parsed word. Mapping in the parser makes every consumer (sidebar, backlog view, task summary) show "Merge" with no change of its own. Keeping "Monitor" as its own badge would show two names for one stage.

The class becomes `session-row__stage--merge`. No CSS rule exists for `--monitor` on `origin/jk`, so the badge keeps the neutral colors of other non-finished stages. `thread-groups.ts` only compares `Done`, `Merged`, `Closed` and `Ready`, so its status logic does not change. The existing `[Monitor]` titles in `apps/desktop/tests/unit/thread-groups.spec.ts` stay valid inputs.

### 3. Prompts: rename the section, keep the id

The lead's prompt has a `## Monitor` section. After this change the lead sees `Stage: Merge` and `[Merge]` but would read instructions for "Monitor". To keep one name:

- Rename `## Monitor` to `## Merge` in `plugins/lifecycle/prompts/lead.md`.
- Add one line at the top of that section: `- In the app this stage is called Merge. Its \`set_stage\` id stays \`monitor\`.`
- In `plugins/lifecycle/prompts/workflow-lead.md`, change "the Monitor section" and "the Monitor section's steps" to "the Merge section" and "the Merge section's steps".
- Leave every lowercase `monitor` that is a stage id (`stage: "monitor"`, "the monitor gate", "at monitor", `always.md`'s stage list) unchanged. These name the tool argument, and changing them would make the model pass a wrong id.

`plugins/lifecycle/test/prompts.test.ts` looks up `section(read("lead.md"), "Monitor")` in three tests. Those lookups change to `"Merge"`. The three role-instructions requirements that say "Monitor section" or "Monitor instructions" are updated as deltas.

### 4. Gate messages keep the id

`gates.ts` says, for example, "so monitor cannot start". These messages go to the lead and name the id it passes to `set_stage`. They stay as they are.

## Risks / Trade-offs

- [Old titles] Threads saved as `[Monitor] ...` keep that text on disk until the plugin renames them on the next stage change or settle. -> The parser maps them, so the user sees "Merge" either way.
- [Mixed words for the model] The lead prompt says "Merge" in prose and `monitor` in tool calls. -> The new line in the Merge section states the mapping once.
- [Base drift] The worktree is far behind `origin/jk`. The deltas copy requirement text from `origin/jk`. -> The implementer merges `origin/jk` first (tasks.md 1.1).

## Spikes

- `git show origin/jk:plugins/lifecycle/src/stages.ts`: `stageLabel()` is the only source of "Monitor" in the plugin's code. `git grep -n "Monitor" origin/jk -- plugins/lifecycle/src plugins/lifecycle/extensions` finds only `stages.ts:10` and a code comment in `gates.ts`.
- `git grep -n "\[Monitor\]\|\"Monitor\"" origin/jk -- apps/desktop/src`: only `stage-title.ts:8`. No CSS rule targets `session-row__stage--monitor`.
- `git show origin/jk:apps/desktop/src/features/threads/sidebar.tsx`: `StageBadge` renders the parsed word as text, label and class, so mapping in the parser is enough.
- `git grep -n "Monitor" origin/jk -- plugins/lifecycle/prompts`: only `lead.md:77` (`## Monitor`) and `workflow-lead.md:8` ("Monitor section", twice).
