## Context

A thread has a billing type in its pi session file. `classifyBilling` (`packages/pi-sdk-driver/src/response-billing.ts`) reads the billing of each response from its headers. Today the result is only shown. This change makes it a rule, and adds the billing type Extra usage.

## Goals / Non-Goals

**Goals:** stop a run on a mismatch or on a plan limit without extra usage, before the reply is used. Let the user choose Extra usage in the desktop picker.

**Non-Goals:** Claude bridge threads, other providers, a choice on the phone, defaults, sign-in flows, a new setting.

## Spike results

The spikes ran the real driver of `jk` (`6e0a2c7c5`, pi 1.12.0) against a local server. No real provider was called.

| Question | Result |
| --- | --- |
| Can a throw in pi's `onResponse` callback stop the run? | Yes, for `anthropic`, `openai` and `openai-codex`. One request, no tool ran. The run ended as `runFailed` with our text, not as a user Stop. |
| Does an extension handler work for this? | No, by code reading. pi swallows an error from an `after_provider_response` handler. So the check wraps the model runtime. |
| Does a throw get repeated by provider retries? | With 2 provider retries: `anthropic` sent 1 request, for HTTP 200 and for HTTP 429. `openai-codex` sent 3. With `maxRetries: 0` forced for `openai-codex` it sent 1. |
| What happens at the plan limit today? | `anthropic` 429: pi retries by its agent retry settings (3 requests with 2 retries), then shows the raw JSON error. `openai-codex` 429: 1 request, then `You have hit your ChatGPT usage limit (plus plan). Try again in ~59 min.` |
| Does pi retry our texts? | No. `isRetryableAssistantError` gives false for both. |
| Do queued messages start after the stop? | Yes, without more work. With a stop flag that is checked at both queue start points, and with pi's own queue emptied, the message stays queued and goes out after the user sends. |
| Can an extension start a turn after the stop? | Not when the wrapper throws in `onPayload` while the flag is set. The turn fails with the same text and no request goes out. |
| Does compaction pass the same check? | Yes. It fails with `Summarization failed: <our text>`. |
| Do tree summaries pass the same check? | Yes. A mismatch fails with `Branch summarization failed: <our text>`, and the thread stays at its place in the tree. While stopped, a second try sent 0 requests. |
| Does cache warming pass the same check? | Yes. Control with plan replies and a 0.3 s interval: 2 warming requests in 1.5 s. With a mismatch on an idle thread and the in-memory stop: 1 request, no failed run, no saved stop. The next run started as usual. |
| What does a warming mismatch do during a run? | The run stops at its next request with our text. That request did not go out. |
| Does the saved stop survive close and reopen? | Yes. A message put in the queue after the reopen stayed there with 0 requests. |
| What clears the stop after a reopen? | A user send, a billing pick, and a model pick with the same billing, with or without the billing given. Each time the waiting messages went out, and the stop stayed cleared after one more reopen. A pick of the same model and billing cleared nothing. |
| Do queued messages survive a reopen? | **Not by themselves.** The driver does not save its queue. The desktop saves it only for a paused thread. Decision 3 now adds stopped threads. |

The desktop spikes ran the built Electron app of the clone, with a prototype of Decision 3 and a fake Anthropic server:

| Question | Result |
| --- | --- |
| Does the desktop hold messages for a stopped thread? | Yes. `send_message_to_thread` returned `queued` at once. The server had 1 request. |
| Is there one notice? | Yes. One notification log entry and no limit strip entry. The text shows in the transcript and in the composer's error banner, as for any failed run. |
| Do waiting messages survive a restart? | Yes, with the saved queue. After one and after two restarts the user's queued message still showed, with no new request. After a send, the sent message, the queued message and the other thread's message went out once each. |
| Does a model pick with the same billing go on? | Yes. The queued message went out. A restart after it did not bring the message back. |
| What happens when the runtime process dies while the thread is stopped? | With today's rule for a thread that is not paused, the user's queued message moved to the composer draft. The stop stayed, no request went out, and the draft was still there after a restart. |

## Decisions

### 1. Extra usage is a third billing type that uses the plan sign-in

`BillingType` becomes `"plan" | "extra_usage" | "api"`. `CreateSessionOptions.billing` uses the type, not its own copy of the union. Everywhere the code picks a credential, `extra_usage` acts as `plan`. An `openai` sign-in still never counts as a plan. The default rule never gives `extra_usage`.

The names `Plan`, `Extra usage` and `API key` move from `model-options.ts` to `packages/session-driver/src/billing.ts`. The picker and the stop texts then use the same names.

### 2. The check sits in the session's model runtime

`sessionModelRuntime(holder)` wraps `prepareRequest` of the runtime it creates. This is the one step in pi that every request passes exactly once, with the model that is really called. It reads the credential and builds the headers. Turns, compaction, tree summaries, cache warming and the side requests of extensions all pass it. The method is private in pi, so the driver tests guard it when pi is updated.

1. **The stop is checked until the request leaves.** The check runs before and after `prepareRequest`, after `onPayload`, and in `fetch` right before each attempt. It covers every provider. A blocked attempt gives a local reply with status 400 and the stop text, and `onResponse` then throws that text. An error thrown in `fetch` would be retried and would lose its text. Amazon Bedrock takes no `fetch`, so its last check is after `onPayload`.
2. **The billing type is noted when the credential is read.** The thread's credential view notes the type and the pick count on the request that reads. A reply is compared with that type. The credentials follow the thread's one type for every provider. A thread with no choice has the default type of the provider that is really called. The wrapper never stores a billing choice: only a send or a pick does. If the user picked after the read, a mismatch stops only this request and saves no stop.
3. For `openai-codex` it passes `maxRetries: 0` and `transport: "sse"`. Codex repeats a request whose `onResponse` threw, and over WebSocket it does not call `onResponse`. pi's default for retries is already 0. A user who set provider retries in pi loses them for this provider. The agent retry still works.
4. In `onResponse` it classifies the response. On a stop it stores the stop, then calls the original `onResponse`, then throws the stop text.

`onResponse` runs before the reply's content is read, so no tool runs.

Alternatives: abort the run from the extension handler. Then the run looks like a user Stop and has no message. Stop after the step, as Pause does. Then the tools of the reply already ran.

### 3. The stop is saved with the thread

The stop has its own custom entry in the session file, `pi-gui-billing-stop`, with the stop text, or without it when the stop is cleared. The newest such entry in the whole file counts, not the newest on the selected branch: the stop belongs to the thread. The billing type entry does not change. While the stop is set:

- `startQueuedMessageWhenIdle` starts nothing, at both points that check `queuedStartFailed`. pi's own queue is emptied and held, as for Pause.
- The wrapper throws the stop text before a request goes out, on every provider. This covers turns that an extension starts, compaction and tree summaries.
- `SessionConfig.billingStop` tells the desktop. `deliverBackgroundInstruction` then queues the message, as for a paused thread. The send tool returns at once.
- The desktop saves the thread's queue on every change, in the same per-thread queue file as for a paused thread (`ThreadPauseOwner`, `pause-store.ts`). When the thread's session opens after a restart, the saved queue goes back to the driver. When the stop is cleared, the file is removed. The thread is not paused: it shows no Paused state and has no Resume.

The stop is cleared by a message the user sends, after all checks that can refuse the send, and by a model pick that changes the model or the billing type. After a pick the queued messages start. A pick of the same model and billing type changes nothing. An extension command is not a message, so it does not clear the stop.

When the runtime process dies, today's rule stays: the user's queued messages move to the composer draft. Nothing is lost and nothing is sent.

When no run or compaction is active, the request is cache warming. No run can show a message. Then the stop is kept in memory only, blocks more cache warming, and is dropped when the next run starts. That run gets its own check.

### 4. What counts as a mismatch, and as a plan limit without extra usage

| Chosen | Allowed reports |
| --- | --- |
| Plan | plan |
| Extra usage | plan, extra usage |
| API key | API key |

Unknown never stops a run. Only replies below HTTP 400 are compared, because a refused reply is not billed.

A plain HTTP 429 can be a short rate limit, so it is not proof of a plan limit. The proof is:

- `anthropic`: `anthropic-ratelimit-unified-status` is `rejected`, and `anthropic-ratelimit-unified-overage-status` is not `allowed` or `allowed_warning`.
- `openai-codex`: HTTP 429, a usage window with `used-percent` of 100 or more, and neither `has-credits` nor `unlimited` is true.

Without this proof the thread shows pi's own error, as today.

### 5. OpenAI extra usage is inferred

OpenAI does not mark extra usage on a reply. `classifyBilling` infers it from a window at 100 percent or more plus credits. The reply that uses the last part of the plan can already report 100 percent. A Plan thread can then stop one reply early. At that point the next reply would use credits, or be refused, so the user loses at most one reply.

### 6. The texts

- `This run stopped: this thread bills to <chosen>, but the <maker> reply was billed to <reported>. Nothing more is sent until you send again or pick another model or billing type.`
- `This run stopped: your <maker> plan limit is reached, and extra usage is not available. Nothing more is sent until you send again or pick another model or billing type.`

`<maker>` is `Anthropic` or `OpenAI`. The texts must keep the word `billing`: pi's retry rules then never retry them.

### 7. One notice for one event

- Mismatch: the run fails, and the thread notifies as for any failed run. The plan-limits extension sends no `providerLimit` event for this reply, so no strip entry and no second notification start. It also drops the refusal mark of an earlier reply in the same run, so the failed run names no provider and does notify.
- Plan limit: as today. The strip entry starts and notifies once. The failed run names the provider, so the thread does not notify again. The thread shows the text. The strip shows when the limit resets.
- Extra usage thread on extra usage: as today. The strip shows `Anthropic extra usage is billed`, with one notification.

### 8. The picker

The extra usage groups come right after the plan group of the same maker. They show when the plan sign-in works on `anthropic` or `openai-codex`. The bridge gives no extra usage line. The app cannot know before the limit if extra usage is on in the user's account.

The phone needs no new rule. It already keeps and shows a thread's own billing type while the provider stays the same. The default model select in Settings > Models has one line per model with the default billing type, so it does not offer Extra usage. The model rows there do not change.

## Risks / Trade-offs

- The reply that shows the change may already be billed. If the user sends again on the same thread, it can happen again. -> The text tells the user to pick another model or billing type.
- A Plan thread that goes on with extra usage today stops at the plan limit. -> This is the point of the change. The user can pick Extra usage.
- A subagent thread that stops waits for the user. A message from its lead stays queued. -> The user asked for this rule. The thread notifies or the limit strip shows.
- The request that makes a thread's title runs outside the thread's session. The rule does not cover it. It is one small request per new thread, and it uses the thread's own credential.
- Headers of the real providers can change. -> Unknown billing does not stop a run.

- An extension can move a thread to another billed provider with `setModel`. If the user then sends there, the thread gets that provider's default billing type, and the earlier choice (API key or Extra usage) is lost when the extension moves back. -> `jk` already does this. The change does not fix it and does not add a new way to lose the choice.
- An extension can move an OpenAI API key thread to Anthropic and start a turn itself. That turn uses the Anthropic API key, as on `jk`, and matches the thread's type, so it does not stop. Until the user sends or picks, the thread's config names no billing type for Anthropic, and the picker falls back to the default type, which can be Plan.
- The wrapper replaces a private method of pi. A pi update can rename it. -> Then `bind` fails when a session is created, so every driver test fails. It cannot turn the check off silently.
- An extension can read a key itself and pass it as `apiKey`. pi then reads no credential, so the reply is compared with the thread's type at the start of the request. -> A key of another type is a real mismatch and stops.
- An extension can call a provider without the thread's runtime. The rule cannot see such a request.
- When a virtual model of one provider routes to another, the limit strip and the failed run name the provider of the virtual model. The stop text names the right one. -> `jk` already does this in `session-usage.ts`. The change does not fix it.
- Known gap, accepted by the user and not fixed: in a Plan thread, an extension makes a side request with its own Anthropic API key, and while that request is prepared, its header hook looks up the sign-in of another thread that is set to API key. The reply is then compared with that other thread's type, because the billing type note is matched by provider only, not by thread. The call is billed to the API key and the Plan thread does not stop, so the user can pay for API calls with no warning. It needs an extension that does all of this; messages the user sends are not affected. The reviewer reproduced it with a fake server.

## Migration Plan

Old session files have only `plan` and `api` and stay valid. An older app version ignores an `extra_usage` entry and uses the entry before it, or the default.

## Review bar

The checks prove the logic with simulated responses: which replies stop a run, the texts, the number of requests, the wait after a stop, the ways to go on, the credentials, and the picker groups. Two checks run the real desktop app with a fake Anthropic server: the stop with its message and its waiting messages over a restart, and the Extra usage pick over a restart.

The checks leave out these things, and the user accepts them as a risk:

- Real provider accounts and real billed extra usage.
- Tree summaries, cache warming and compaction. The spikes ran them, but no test stays in the code.
- A runtime process that dies while the thread is stopped. The spike ran it.
- The desktop app with OpenAI. The driver checks cover OpenAI.
- Messages from schedules. They use the same delivery function as messages from other threads.
- The look of the message, and the phone.

## Review fix round 1

Review of `ba5b6f78a`. All six findings are accepted. The six tests in the table failed on `ba5b6f78a` and passed with a prototype of the fix. The six cases of the reviewer also passed with the prototype.

Review fix round 1 adds eight driver tests (see below). They are regression tests, not scenario checks. The desktop side of finding 4 has no test of its own: the driver test proves that the stop stays in the live snapshot, which is what the desktop reads.

The findings come from one weak rule: the stop was a field of the billing choice. So it was written with an old choice, followed the branch, and was checked only where the choice is checked. The corrected rule: **the stop belongs to the thread. It is saved apart from the billing choice, blocks every request, and only a user message or a changed pick clears it.**

| # | Finding | Why it is accepted | Fix | Test in `billing-stop.test.mts` |
| --- | --- | --- | --- | --- |
| 1 | A late reply undoes a pick | `onStop` stores the billing choice from the start of the request | The stop never writes the billing choice. The holder counts changed picks. If the count moved since the request started, only that run fails and no stop is saved. | `a reply to a request from before a pick stops only its run` |
| 2 | First turn from an extension is not checked | The default type is stored only on a user send | The wrapper compares with the thread's type, or with the default type when the thread has no choice. It stores nothing. See the correction below. | `an extension's first turn on a default thread is checked` |
| 3 | Another provider passes the block | The provider check comes before the stop check | The stop check comes first. The provider list limits only the comparison. | `a stopped thread sends nothing on a provider an extension picked` |
| 4 | Tree navigation drops the stop | The stop is read from the selected branch | The stop has its own entry, read from the whole file. The snapshot keeps it, so the desktop keeps the saved queue. No desktop change. | `a stop stays when the thread moves to an earlier reply` |
| 5 | An extension command clears the stop | The clear runs for each send without `threadMessage`, before the checks | The clear moves into `sendReadyMessage`, after the checks that refuse a send, and only for a user message or a shell command. | `an extension command does not clear a stop` |
| 6 | No notification after a retried 429 | The skipped limit report leaves `limitRefusedBy` set | For a mismatch, `recordProviderLimit` gets `undefined`, as for any reply that is not refused. This drops the mark and sends no refused event. | `a mismatch after a plain 429 is not reported as a provider limit` |

**Correction of finding 2.** The first plan stored the default type in the wrapper. That was wrong: an extension's side request on another provider replaced the user's choice. A guard that stores only for the session's current provider was also tried. It still lost an API key or Extra usage choice when an extension switched the provider, ran a turn and switched back, which `jk` does not do. It also missed a mismatch behind a virtual model. The wrapper now only compares. Runs on `00406a609`:

| Case | Guard | Compare only |
| --- | --- | --- |
| First extension turn on a default thread, extra usage reply | stops | stops |
| Side request on another provider, then a send | choice kept | choice kept |
| No choice yet, side request on `openai` first | stores `openai` / `api`, replaced at the next send | stores nothing |
| Extension switches provider, runs a turn, switches back | choice lost | choice kept |
| Plan thread on a virtual model that routes to `openai-codex`, extra usage reply | not stopped | stops |

Two more tests stay in `billing-stop.test.mts`:

- `a side request on another provider keeps the thread's billing choice`. It fails with the first plan and passes on `00406a609`, which has no fix for finding 2 yet.
- `an extension's turn on another provider follows the thread's billing type`. It fails on `00406a609`.

A side request with a known mismatch now also counts, on any of the three providers. During a run it stops the thread. On an idle thread the request fails, and the stop stays in memory only, as for cache warming.

The scenarios, requirements and message texts do not change. The fixed code now does what they already say.

A command of an extension that starts a turn on a stopped thread fails with the stop text. The user then sends a message or picks, as the text says.

## Review fix round 2

Review of `5355c1e91`. All three findings are accepted. Each case of the reviewer failed there and passes with a prototype of the fix.

Review fix round 2 adds four more driver tests. They are also regression tests.

They have one cause: the wrapper sat on `streamSimple`, the entry of a request. At that point the credential is not read, the model can still be virtual, and the request leaves only later. The corrected rule: **a request is checked against the stop until it leaves, and its reply is checked with the type its credential was read for, once, for the provider that is really called.** The layer is `prepareRequest`, plus `fetch` for each attempt. Decision 2 has the exact rule. It replaces the wrapper of round 1.

| # | Finding | Why it is accepted | Fix | Test in `billing-stop.test.mts` |
| --- | --- | --- | --- | --- |
| 1 | A request in preparation goes out after a stop | The stop is checked only at the entry | The stop is checked at each step and before each attempt | `a stop blocks a request that is still on its way` |
| 2 | A pick before the credential is read discards a right reply | The type is noted before the credential is read | The credential read notes the type | `a reply is checked with the type its credential was read for` |
| 3 | A virtual model is checked twice | `streamSimple` calls itself for the real model | `prepareRequest` runs once, for the real model | `a request behind a virtual model is checked once, for the provider that sends it` |
| 4 | Not in the review: an extension's side request is not checked when it uses Codex over WebSocket, or `stream` / `complete` | Codex defaults to WebSocket outside the agent, and only `streamSimple` was wrapped | SSE is forced for Codex, and `prepareRequest` serves all entries | `a side request is checked however the extension sends it` |

All four tests fail on `5355c1e91`.

**Where a stop or a pick can land:**

| Step that waits | A stop lands | A pick lands |
| --- | --- | --- |
| Virtual model chooses its real model | Blocked at the start of `prepareRequest` | The new type is used |
| Before the credential is read | Blocked after `prepareRequest` | The new credential is sent and checked with the new type |
| Sign-in refresh, header hooks | Blocked after `prepareRequest` | The old credential is sent and checked with the old type. A mismatch stops only this request. |
| Loading the provider code, payload hooks | Blocked after `onPayload` | Same |
| Wait before a retry of the provider code | Blocked in `fetch`. Not for Bedrock, whose own SDK retries. | Same. A retry keeps the credential of its request. |
| Agent retry, next turn, next summary | A new request: blocked at the start | A new request: the new type |
| Request sent, reply not here yet | The request cannot be called back. Its reply is checked as usual. | Same as after the read |
| Reply is being read | It ends. The next request is blocked. | It ends. The next request uses the new type. |

If the user acts while a request waits, the stop is cleared and the request goes out. The user asked the thread to go on.

`createBillingCredentials` read the type twice in one credential read. It now reads it once, before the file, so a pick cannot mix two types.

The scenarios, requirements and message texts do not change.
