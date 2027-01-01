## Context

The Discuss section of `plugins/lifecycle/prompts/lead.md` holds the summary template in a block of four backticks. The lead copies its shape. No code reads the section titles. Only the template, the `role-instructions` spec and `plugins/lifecycle/test/prompts.test.ts` name them.

## Goals / Non-Goals

**Goals:** the card states the solution in one place, after the requirements and before the alternatives. Each title stands on its own line.

**Non-Goals:** the app does not check or refuse a summary by its sections. The card's look, title, options and timing do not change. The design approval card does not change. Cards that exist do not change.

## Decisions

### 1. The new template

Replace the whole content of the four-backtick block with this text, word for word:

````
**Here's my understanding of what you want:**

**Problem**

For <who it is for>. <The need: the situation and the pain today, in one or two sentences. Not "there is no <the solution>".>

**Requirements**

- <What must be true after the change, as an observable result: 2 to 5 bullets. Name no solution: each one must still hold if a different solution were picked.>

**Proposed solution**

<The smallest solution that meets the requirements: say what will be done, in one to three direct sentences in plain words. Add short bullets when they help. Anything beyond the smallest solution goes under "Left out and why".>

<A Mermaid diagram in a ```mermaid block, only when it helps>

**Alternatives considered**

- <Only when the user did not make this choice: "I chose <this> over <that>. You can still pick <that>.">
- <Each other solution, also the one the user named if it lost: compare the code to write, the setup and admin work, and who can use it>. Pro: <its main pro>. Con: <its main con>. It lost because <why, judged against the problem and the requirements, not against the features of the named solution>.
- <Only when there is no real alternative: say so, in place of the lines above>

**Left out and why**

- <What is left out>: <why the problem is solved without it>. Back when <the trigger that would bring it back>.

Not changing: <one sentence naming what stays as it is>.

**Assumptions**

- <A default you picked instead of asking: one line each>

**Validation**

- <2 to 4 high-level checks in plain words, with no commands, file paths or scenario syntax>

**Backlog suggestions**

- <A rare, impactful, non-obvious concern, at most 3, filed only if the user agrees>
````

Notes:

- "Not changing:" has a blank line before it. Without one, markdown puts it inside the last bullet.
- The comparison points stay: code to write, setup and admin work, and who can use it.

### 2. The line above the template

Replace the line that starts with "- The summary is concise" with this line, word for word:

```
- The summary is concise, high level and user-facing: no file paths or commands. Keep each section to a few lines; the designer turns the summary into the proposal, so it is not a second spec. Put each title on its own line, with a blank line after it. Leave out Assumptions, Validation and Backlog suggestions when they have nothing. Use this shape (the Mermaid diagram shows the proposed solution, such as a user flow, a lifecycle or state change, or an architecture or data flow; leave it out when it does not help):
```

It drops the "None." rule, and the rule to write a line when no diagram helps.

### 3. The side-remark line

In the line that starts with "- A side remark from the user", change "under MVP scope" to "under Proposed solution". Change nothing else in it.

### 4. What stays as it is

- The other Discuss lines stay. They tell the lead how to compare solutions and cut scope, and they name no old section.
- No other prompt names an old section.
- `plugins/lifecycle/test/live/put-to-user.live.mjs` has an old-style summary as sample input. No other test outside `prompts.test.ts` names an old section. None needs a change.

## Spikes

The spikes ran outside the worktree.

### Trial summary

This summary was written from the new template, for the task about finished tasks that wait on a pull request conflict:

````
**Here's my understanding of what you want:**

**Problem**

For anyone who waits for a finished task to merge. When its pull request conflicts with the base branch, the task waits for an approval that pi-gui never asks for. On 31 December four pull requests were stuck this way, some for most of a day, and nobody was told.

**Requirements**

- A finished task never waits for you without telling you.
- You can tell why a finished task is not merged yet.
- A conflict needs no manual work from you.
- Nothing is merged before its required checks pass on the final code.

**Proposed solution**

Show the merge card also when the pull request conflicts with its base, and say so on the card. After you approve, the merge queue has the conflict fixed, waits for the required checks and then merges.

```mermaid
flowchart LR
  A[Task finished] --> B[Merge card, names the conflict]
  B -->|You approve| C[Merge queue]
  C --> D[Conflict fixed]
  D --> E[Required checks pass]
  E --> F[Merged]
```

**Alternatives considered**

- I chose the card with a conflict over fixing the conflict first. You can still pick fixing it first.
- Fix the conflict first, then show the card. Pro: you approve the final code. Con: the base can move again while the card waits, and then the task has a conflict again. It lost because the task can then again wait with nobody told.
- Only send a notification about the conflict. Pro: the least code. Con: you must start the fix yourself. It lost because a conflict still needs manual work from you.

**Left out and why**

- A list of the conflicting files on the card: you decide on the merge, not on the fix. Back when you decline a merge because you cannot see what conflicts.

Not changing: the card's options, the order of the merge queue and the required checks.

**Assumptions**

- Your approval also covers the conflict fix.

**Validation**

- A finished task with a conflict shows the merge card, and the card names the conflict.
- After approval, the task merges only when the required checks pass on the fixed code.
````

Result: the solution comes before the alternatives. Each requirement was tested against the three solutions: the card with a conflict, fixing the conflict first, and only a notification.

| Requirement | Names a solution? | Can judge all three? |
| --- | --- | --- |
| A finished task never waits for you without telling you. | No | Yes. Fixing first fails it when the base moves again. |
| You can tell why a finished task is not merged yet. | No | Yes |
| A conflict needs no manual work from you. | No | Yes. Only a notification fails it. |
| Nothing is merged before its required checks pass on the final code. | No | Yes |

The first draft had "You know about the conflict before you decide on the merge". It failed the test: it assumes the card shows while the conflict is there. It was rewritten. So the test in the template catches a real mistake.

### Rendering

The trial summary and an old-style summary were rendered with `react-markdown`, `remark-gfm` and the app's own `remarkMermaidFences`, as `message-markdown.tsx` does.

- Old shape: `<p><strong>Problem</strong> For anyone ...</p>`. The title and the sentence are one paragraph. "Not changing:" is inside the last bullet.
- New shape: `<p><strong>Problem</strong></p><p>For anyone ...</p>`. Each title is its own paragraph. "Not changing:" is its own paragraph.

## Review bar

The checks prove that the instructions hold the exact template, its order, its blank lines, the rule for requirements and the side-remark line, and that the old titles are gone.

They leave out these points, which are accepted risks:

- Whether a real lead follows the template, and whether its text is clear. One trial summary was written by hand.
- How the card looks in the app. The rendering spike covers the paragraphs once; no check repeats it.

## Risks / Trade-offs

- A lead can still write a requirement that names the solution. The template states the test for it. The user sees the requirements on the card and can answer "No, needs changes".
- The exact text is pinned, so each later wording change also changes the spec. The spec already works this way for these lines.
