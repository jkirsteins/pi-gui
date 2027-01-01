## Why

pi-gui sends four small requests by itself: the thread title, the thread's activity summary, "Refine prompt" on New thread, and the pick of a project icon. The user picks how a thread is billed (Plan, Extra usage or API key), but three of these requests do not look at that pick. They take the first small model that has any credential, and prefer the Claude plan. So a thread that bills to an API key also spends the Claude plan, and a thread on ChatGPT sends its output to Anthropic. This is backlog task TASK-470.16.

## What Changes

- One rule for all four requests: the billing pick decides the credential. With a pick, a request never moves to another billing type or another provider.
- The pick is the thread's for the title and the activity summary, the one New thread shows for Refine, and the default model's for the project icon.
- The model is a small model of the same maker. Titles still use the thread's own model when it can be used outside the thread.
- `claude-bridge` counts as the Claude plan. Without a Claude plan sign-in the request is skipped, even with an API key set.
- Without the credential of the pick, nothing is sent. The title stays "New thread", the activity line keeps its text, the icon comes from the ranking, and Refine keeps the draft and says what is missing.
- A thread that stopped for its billing asks for no activity summary until the user acts.

Makers without a billing pick (OpenRouter, Google, GitHub Copilot, custom, other extensions) keep today's behaviour with the fallback list.

Not in this change: stopping a small request that the provider bills to extra usage instead of the plan; the summary of a thread with no output (TASK-470.19); moving bridge threads (TASK-470.10).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `thread-billing`: the rule for small requests.
- `thread-auto-title`: the fallback list is only for makers without a billing pick.
- `new-thread-prompt-refine`: which model refines, and the message for a missing credential.
- `thread-activity-line`: which model summarizes, and no summary for a stopped thread.

`workspace-icon` needs no new text: it already says that the icon request follows the title's model rules.

## Impact

`packages/pi-sdk-driver` (`small-model-session.ts` and its four callers), and in `apps/desktop` the app store, the activity owner, the worktree owner, the refine IPC call and the New thread hook. The build needs PR #327 (TASK-470.7) merged first.
