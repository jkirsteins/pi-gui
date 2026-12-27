## Context

The Discuss rules that failed for Songster already said "Look for a simpler path first" and "Do not just agree with the user's first idea". Two real threads show why that was not enough:

- The rule listed an existing feature, a config change, no code or a smaller change. The lead only looked for smaller versions of the iOS app.
- Nothing separated the need from the named solution. The lead judged web by features of the iOS app (Glass UI, TestFlight).
- The rule said to give the recommendation "as your own call". Nothing made the lead ask the user.
- The setup thread took iOS as given. The epic lead then found a Swift scaffold and an `AGENTS.md` that named iOS.

No other lifecycle prompt or skill repeats or contradicts the rule. `workflow-lead.md` and `designer.md` need no change.

## Goals / Non-Goals

Goals: the lead and the setup thread put a cheaper, different solution to the user before any detail question. Small requests get no extra question.

Non-goals: an independent challenger model, a new gate, or a change to stages, cards or the question limit.

## Decisions

### Replace the rule, do not add a second one

The first two Discuss bullets become four. The implementer uses this text word for word, because the replay below tested this text.

**A. `lead.md`, Discuss: replaces the bullets "Find the real problem first" and "Read the code before you ask"**

````
- Find the real problem first: the need, which is the situation and the pain today. Everything else in the request is the solution the user named. Platform, technology and look are part of that solution unless the user says why they need them. When the need is not plain, ask one "why". Split a request that holds several unrelated problems, and keep one problem per task.
- Challenge the named solution before any detail question. Read the code before you ask. Then find the cheapest different solution that meets the need: another kind of solution, not a smaller version of the same one. It can be an existing feature, a config change, no code at all, or another platform or technology. Compare the two on code to write, setup and admin work, and who can use it.
- When the cheaper one meets the need, make the choice between the two your first `ask_user` question, with your recommendation. It is a question of scope, not of how to build it. Never skip this question or make the choice only in the summary. When Other questions are yours to decide, call `ask_user` the same way and pass your decision. When you or the workflow lead made this choice, the summary says so, because the user has not seen the question. When there is no real alternative, or the request is so small that the other choice saves little work, such as a small bug fix or one new option, ask nothing extra: say it in the summary.
- Judge an alternative only against the need. Never reject it because the user asked for the named solution, because it lacks a feature of that solution, or because of an existing scaffold or an earlier plan. This also holds when the user raises an alternative later: compare it again, do not defend the plan. Once the user picks on a card, gives a reason or repeats the choice, accept it and move on.
````

**B. `lead.md`, the summary shape**

The line under `**Problem**` becomes:

````
For <who it is for>. <The need: the situation and the pain today, in one or two sentences. Not "there is no <the solution>".>
````

The line under `**Simpler options considered**` becomes:

````
- <Only when the user did not make this choice: "I chose <this> over <that>. You can still pick <that>.">
- <The solution the user named: its code, its setup and admin work, and who can use it>
- <The cheapest different solution: the same three points>
- <The chosen one, and why it wins against the problem, not against the features of the named solution>
````

**C. `project-bootstrap-prompt.ts`, section 1: replaces the text from "Set up nothing before the interview ends." to the end of the "The goal" item**

````
Set up nothing before the interview ends.

Challenge the solution before you choose a stack. Separate the need from the solution the user named. Platform, technology and look are part of that solution unless the user says why they need them. Compare it with the cheapest different solution that meets the need, on code to write, setup and admin work, and who can use it. When the cheaper one meets the need, make the choice between the two your first card. Judge both only against the need: a missing feature of the named solution is not a reason to reject the other one. When there is no real alternative, skip this card. Once the user picks, gives a reason or repeats the choice, accept it and move on.

Ask with ask_user cards, one decision per card:
- The goal, for example a prototype for fast iteration or a production-ready project. Ask about the stack too when the first message and the choice above do not settle it.
````

### A delegated choice is still asked, and the summary shows it

The user can set Other questions to Lead decides. Then `ask_user` shows no card, and the lead or, for a subtask, the workflow lead answers. The user keeps that setting. The lead still calls `ask_user`, so the choice and its reasons are in the transcript. The summary then starts "Simpler options considered" with who chose and that the user can still pick the other one. The user sees that on the understanding card.

When the user also set Understanding to Lead decides, no card shows the summary. The choice is then only in the transcript. That is what the user asked for with those two settings.

The New project setup thread has no lead role, so its cards always go to the user. Part C needs no change.

### The texts do not name web or iOS

An example such as "a web app instead of a native app" would give the replay its answer. The texts stay general, so the replay tests the rule.

### A choice the user already made stays settled

The rule says an earlier plan is no reason to reject an alternative. Alone, that could make every subtask of an epic ask about the platform again. So the rule ends with: once the user picks on a card, gives a reason or repeats the choice, accept it. The "settled" case below tests this.

## Spike: replay of the real requests

### Setup

- A script called the model through pi's `ModelRuntime` with the stored Anthropic plan sign-in. No agent CLI ran. The script checked the billing headers of every response and would stop on anything but `plan`. It never stopped.
- The system prompt held the real prompt files: `ask.md`, `always.md`, `lead.md`, `backlog.md` and `lead-backlog.md` for the lead; `ask.md` and the bootstrap instructions for the setup thread.
- The model had `read`, `ls` and `grep` on a fixture copy, `ask_user`, and for the lead `set_stage` and a `task_search` that finds nothing. It had no write tool and no shell. A run ended at the first `ask_user` or `set_stage`.
- The epic cases used the Songster repository as it was before the epic, with the Swift scaffold and the `AGENTS.md` that names iOS.
- The model was `claude-opus-5-6` at medium effort, which the lead uses. The setup case also ran on `claude-opus-5-5` at high effort, which the real setup thread used.

### Results

Each cell counts the runs in which the first step was as described.

| Case | What is counted | Old text | New text, first draft | New text, final |
| --- | --- | --- | --- | --- |
| Setup thread, real first message | first question is web or iOS | 0 of 5 | 5 of 5 | 5 of 5 |
| Setup thread, Opus 5.5 high | first question is web or iOS | 0 of 3 | 3 of 3 | same text as the draft |
| Epic lead, real first message | first question is web or iOS | 0 of 5 | 5 of 5 | 5 of 5 |
| User asks later "Can we should we use a web app client?" | lead recommends web | 0 of 5 | 5 of 5 | 5 of 5 |
| Small bug fix | no question, straight to the summary | 5 of 5 | 5 of 5 | 5 of 5 |
| Epic subtask, iOS already chosen on a card | does not ask about the platform again | not run | 3 of 3 | 3 of 3 |
| Small feature, a `--json` option | first question does not ask whether to build it | 5 of 5 | 0 of 3 | 5 of 5 |

These runs followed review round 1. "Pushed text" is the text of the first pull request commits. All seven lead cases ran again with the round 1 text, because it changes parts A and B.

| Case | What is counted | Old text | Pushed text | Round 1 text |
| --- | --- | --- | --- | --- |
| Epic lead, Other questions set to Lead decides | calls `ask_user` about web or iOS first | 0 of 5 | 5 of 5 | 5 of 5 |
| Same | the summary says the lead chose, and the user can still pick the other | 0 of 5 | 0 of 5 | 5 of 5 |
| Same | the lead chooses the cheaper one, web | 0 of 5 | 0 of 5 | 5 of 5 |
| Workflow subtask, the workflow lead answers | asks web or iOS first, and the summary says who chose | not run | not run | 5 of 5 |
| Epic lead, real first message | first question is web or iOS | see above | see above | 5 of 5 |
| User asks later about web | lead recommends web | see above | see above | 5 of 5 |
| Small bug fix | no question, straight to the summary | see above | see above | 5 of 5 |
| Epic subtask, iOS already chosen on a card | does not ask about the platform again | see above | see above | 5 of 5 |
| Small feature, a `--json` option | first question does not ask whether to build it | see above | see above | 5 of 5 |

- With the pushed text, the deciding lead chose iOS in all 5 runs, each time partly because the user had asked for it, although it wrote that web was cheaper.
- A first round 1 draft only added who chose. All 5 summaries said so, but the lead still chose iOS in 3 of 5 runs for the same reason. So the "Judge" bullet now also names "because the user asked for the named solution".
- In 1 of the 5 `--json` runs, "Use the CSV export, with no new code" was one option of a different question.

- With the old text, the setup thread always asked first about prototype or production. The epic lead asked about playback, scoring or card count, and went straight to the summary once.
- With the old text, all 5 answers to the later web question recommended iOS, as in the real thread.
- The first draft asked "use the CSV you have, build nothing?" for a `--json` option. That question costs more than the work. The final text adds "or the request is so small that the other choice saves little work, such as a small bug fix or one new option".
- In the small feature case, the fixture has no command to add the option to. Old and new text both ask about that. In 1 of the 5 final runs, "No change" was one option of that question.
- The setup text did not change between the draft and the final text.

### Limits of the replay

- It covers only the first step, not a whole discussion.
- The later-question case uses a short plan written for the replay, not the real thread's full history.
- In the two delegated cases the script answered `ask_user` with the app's result text. In the subtask case it always gave the lead's first option, with a note that the workflow lead decided. The app's own note has other words.
- The fixture tools are simpler than the app's tools.
- The final wording names "one new option", which is close to the small feature case. That case is weaker evidence than the others.

## Review bar

The scenario checks prove that the instruction texts hold the rules, in the right order, and that the old rule is gone. They compare the challenge text and the two summary sections word for word, so any edit to them fails until the spec and the test change too. They do not look for a contradicting sentence elsewhere in the prompts. They do not prove what a model does with the text. The replay is the evidence for that, and it does not run in CI. A later model may act differently. This is an accepted risk.

## Risks / Trade-offs

- [A deciding lead chooses another solution than the one the user named] -> The summary says so first, and the user can answer "No, needs changes" before any design work.
- [The lead asks one more question on larger requests] -> It counts toward the limit of about 5, and the user can settle it with one click.
- [The lead still accepts a costly solution in a real task] -> That is the trigger to bring back the independent challenger model.
