## Context

`setStage` in `plugins/lifecycle/extensions/lifecycle.ts` already shows cards on stage moves: the backlog task card when leaving discuss, the design approval card and the plan approval card when entering build. The task state lives in `.pi-gui/bundled-plugins/lifecycle/state.json`. `readState` in `src/state.ts` keeps only the fields it knows. The app reads the state with the same `readState` (for example `apps/desktop/electron/workflows/app-store-workflows.ts`). `before_agent_start` builds every thread's system prompt from the prompt files and a "Task state" section on every run.

```mermaid
sequenceDiagram
  participant L as Lead
  participant P as Lifecycle plugin
  participant U as User
  participant D as Designer
  L->>P: set_stage design + understanding
  alt no understanding, or no UI
    P-->>L: refused, stage stays discuss
  else
    opt backlog, no backlog task, not declined
      P->>U: File a backlog task?
      U-->>P: File (refused) / Continue
    end
    P->>U: Does this capture what you want? (body = understanding)
    alt Yes, that's right
      P->>P: state.stage = design, state.understanding = text
      P-->>L: Stage is now design
      L->>D: brief
      P->>D: system prompt carries the text word for word
    else No / typed reply / closed
      P-->>L: Stage stays discuss, revise and call again
    end
  end
```

## Decisions

### When the understanding is needed

The rule applies to every `set_stage` call where the current stage is discuss and the target is design. It does not apply to a closing call (`outcome`), to a call at the current stage, or to a move back to design from a later stage. The plugin does not parse the text. The shape of the summary is a rule in the lead's prompt only.

- `understanding` is read as a string and trimmed. A missing or empty value on that move is refused with the reply `Leaving discuss needs an "understanding": the summary the user confirms on a card. The task state is unchanged.` No card is shown.
- A thread with `ctx.hasUI` false is refused on that move with `Leaving discuss needs the user's confirmation of the understanding in the app, and this thread has no UI. The task state is unchanged.` No card is shown. This follows `switch_task_kind`.
- On any other call `understanding` is ignored. No length limit applies: a summary with a diagram can be longer than the 800 characters of `summary`.
- Both checks run after the existing parameter checks and the `transitionError` check, and before the `forward` branch. So no backlog card is shown for a call that is refused anyway.

### The card

- `ctx.ui.select`, not `confirm`. A closed card and a typed reply must act like "No", and only `select` gives `undefined` for a closed card (same reason as the backlog card).
- Title: `questionTitle("Does this capture what you want?", understanding)` from `src/ask.ts`. The first line is the question. The text after the blank line is the card's body. pi-gui draws the body with `MessageMarkdown`, which renders Mermaid blocks. `cardBody` in `src/card-body.ts` is not used: it is for a pull request link plus the recap.
- Options, in this order: `Yes, that's right`, `No, needs changes`.
- Options object: `{ signal }` only. It is not marked `askUser`, so in an epic workflow `answer_subtask_question` cannot answer it (it refuses every card without that mark). It is not marked `quickAnswer`, so the sidebar cannot answer it without the body being read.
- `Yes, that's right`: set `next.understanding = understanding`, push `The user confirmed the understanding.` to the report, and go on as before. The stage becomes design.
- Anything else (`No, needs changes`, a typed reply, a closed card, a stopped run): return without changing the stage. Reply: `The user did not confirm the understanding. Stage stays discuss. If a reply from them follows as a message, act on it. Revise the summary with what they said and call set_stage again with the new "understanding".`

### Order with the backlog task card

The backlog task card comes first, then the understanding card.

- "File a backlog task" refuses the call before the understanding card is shown. The lead files the task and calls again with `backlog_task`. Then only the understanding card shows. Each card is answered once.
- The other order would ask for the understanding, then refuse the call on "File a backlog task". The lead would have to call again and the user would confirm the same text twice.
- "Continue without one" followed by anything but yes on the understanding card: the plugin reads the state again and writes it back with `backlogOffer: "declined"` added, and nothing else. So the backlog card is not shown again when the lead calls with the revised summary. It writes only when the state on disk still matches `current` (the same fields the existing "task changed while this call was running" check compares) and the run was not stopped. Otherwise it writes nothing.

### Stored summary

- `TaskState.understanding?: string`. `readState` keeps it when the raw value is a string.
- It is written only on "Yes, that's right", together with the move to design.
- A later confirmed summary replaces it.
- Reopening an approved task to discuss keeps it. The next move from discuss to design needs a new `understanding` and a new confirmation, which replaces the stored one. This keeps one rule ("every move from discuss to design is confirmed") and keeps the last confirmed text visible for TASK-244.4 in the meantime.
- Reopening to design from a later stage does not go through discuss, so it asks nothing and keeps the stored text.

### Word for word to the designer

In `before_agent_start`, when the thread's role is designer and the task state holds `understanding`, the plugin adds this section after the role's prompt:

```
# The user's confirmed understanding
The user confirmed this summary on a card before design started. It is your starting point. The brief adds the decisions made in discuss.

<understanding, exactly as stored>
```

The system prompt is built on every run, so a designer started before the confirmation, or reused after a reopen, always sees the latest confirmed text. No other role gets the section. The section says nothing about how scenarios relate to the Validation bullets (user decision: Validation belongs to this task's conversation, specs are persistent).

### Epic workflow

A workflow subtask lead runs with a UI. Every card of a workflow lead other than an `ask_user` question shows in the workflow thread, and the user's answer there answers the lead's card (existing requirement "The workflow thread shows its leads' cards to the user" in `epic-workflow`). The understanding card is a `select` without the `askUser` mark, so it goes to the user in the workflow thread, and the board shows the subtask as "Needs you". The workflow thread's model cannot answer it with `answer_subtask_question`. `workflow-lead.md` names this card next to the design and plan approval cards.

### Prompts

- `lead.md`, Discuss: the summary's shape (below), the `understanding` parameter, the card and its two options, the order with the backlog card, and "revise and call `set_stage` again" after a no, a typed reply or a closed card. It applies to Spec and Plan tasks. The card shows the summary, so the lead need not also post it in its reply.
- `lead.md`, Design: the plugin gives the designer the confirmed understanding word for word, so the brief need not repeat it.
- `workflow-lead.md`: the understanding card ("Does this capture what you want?") also goes to the user in the workflow thread.

The summary's shape, written into `lead.md` as a template:

````
**Here's my understanding of what you want:**
For <who it is for>.
<The goal in one sentence.>
- <Observable behaviour after the change, 3 to 5 bullets>
Not changing: <one sentence naming what stays as it is>.
Why: <one line>.
<A Mermaid diagram of what is understood (user flow, lifecycle or state change, architecture or data flow, whichever fits), in a ```mermaid block, or one line saying no diagram would help>

**Validation**
- <2 to 4 high-level checks in plain words, no commands, file paths or scenario syntax>
````

Concise, high level, user-facing, no file paths or commands.

## Spikes

All spikes ran on a copy of `plugins/` in `/tmp/spike-understanding`, outside the worktree.

- Baseline: `node --test "test/**/*.test.ts"` in the worktree and in the copy. Same result in both: 3 files fail before any change (`bundle.test.ts`, `lifecycle-setup.test.ts`, `prompts.test.ts`) because `marked` and other packages are not installed in this worktree. The implementer runs `pnpm install` first.
- Minimal implementation in the copy (state field, the two refusals, the card after the backlog card, the decline write, the designer section), plus a test with `test/support/harness.ts`:
  - No `understanding`: refused, no card. With `understanding`: one `select` whose title is `Does this capture what you want?\n\n<text>`, options `["Yes, that's right", "No, needs changes"]`, options object `{ signal }` with no `askUser`. Default answer (first option): reply `The user confirmed the understanding.\nStage is now design.`, and `readState` gives the text back. A Mermaid fence in the text came through unchanged.
  - With a backlog in the primary checkout and the answers "Continue without one" then "No, needs changes": cards in the order `File a backlog task for "T"?`, `Does this capture what you want?`; stage stays discuss, no `understanding`, `backlogOffer: "declined"` stored.
  - `hasUI: false`: refused, no card, stage discuss.
  - `beforeAgentStart` for a designer whose state holds the text: the system prompt contains the text exactly.
- Full suite on the copy with the change: 9 existing tests fail, all because they move from discuss to design without `understanding`: 7 in `backlog-offer.test.ts`, "a recorded backlog task stays when later set_stage calls omit it" in `backlog-task.test.ts`, and "set_stage ignores a kind parameter" in `lifecycle-switch-task-kind.test.ts`. The harness's `select` picks the first option by default, so passing an `understanding` is enough there. No desktop end-to-end test moves a task from discuss to design (searched `apps/desktop/tests` for `set_stage`).
- Typed reply: `openspec/specs/user-questions/spec.md`, requirement "A typed reply answers a question": a message sent while a question is open closes it unanswered, so `select` gives `undefined` and the message reaches the running turn.
- Workflow cards: `openspec/specs/epic-workflow/spec.md`, requirements "The workflow thread shows its leads' cards to the user" (every non-`ask_user` card, including pick cards) and `answer_subtask_question` (refuses every card without the `askUser` mark).
- Card body rendering: `apps/desktop/src/features/extensions/question-card.tsx` draws the body with `MessageMarkdown`, which imports `MermaidBlock`.

## Review bar

The checks prove the plugin's logic and state: which calls are refused, which card is shown with which title, body and options, in which order, what each answer does to the stage and the stored state, and that the designer's system prompt carries the stored text exactly. They also prove that the lead and workflow lead prompt files contain the required rules.

They leave out, as accepted risks:

- How the card looks in pi-gui and in the terminal, including Mermaid rendering in the card body.
- Whether a model following `lead.md` writes a good summary of the right shape. The plugin does not check the summary's structure.
- The path through the real app: the workflow thread showing the card, and a typed reply closing it. Existing tests cover those mechanisms.

## Risks

- Every move from discuss to design now needs one more answer from the user. That is the point of the change.
- A headless lead can no longer leave discuss. Leads run in pi-gui, which has a UI, and the design approval card has the same need.
