## Context

`request_mcp_server` is always declared, and a hidden note (`pi-gui.mcp-attention`) lists the servers that need the user. Next to that, the driver's `tool_call` handler asks main about each `mcp__*` call and each call of a tool that reaches other tools (`tool_search`, `codemode`). Main holds the call when `callNamesServer` finds the server's name in the tool name or in any word of the input.

## Goals / Non-Goals

**Goals**

- Only `request_mcp_server` makes a run wait.
- The request path is shown to work with real models, by a command that can be run again.

**Non-Goals**

- The notice card, the sidebar badge, Settings, how sign-in works, evals in CI, a wider rethink of MCP (TASK-350), and TASK-514.

## Decisions

### 1. Remove the guess, do not narrow it

A narrower rule (only a tool name that starts with `mcp__<server>__`) was considered. It adds nothing: a signed-out server has no tools in the thread, so such a call has nothing to run. Delete:

| File | What goes |
| --- | --- |
| `packages/pi-sdk-driver/src/mcp-attention.ts` | the `tool_call` handler, `McpAttentionHost.wait`, `McpUseRequest`, `McpUseAnswer`; the doc comment's first clause |
| `packages/pi-sdk-driver/src/index.ts` | the two type exports |
| `apps/desktop/electron/runtime/runtime-entry.ts` | `mcpAttention.wait` and the `McpUseAnswer` import |
| `apps/desktop/electron/application/app-store.ts` | the `mcpUse.wait` handler and the `McpUseRequest` import |
| `apps/desktop/electron/mcp/mcp-use.ts` | `callNamesServer` and its import. The file then has no imports, which Decision 3 needs |
| `apps/desktop/electron/mcp/mcp-thread-cards.ts` | `holdForUse` and its imports |

### 2. A hold is for one server

With one caller left, `Hold` in `mcp-thread-cards.ts` becomes `{ name: string; settle(unavailable?: string): void }`, `hold(session, name, signal)` returns `Promise<string | undefined>` (the skip text, or undefined when connected), and the loop over names in `settleHolds` goes away. `waitsOf`, `rowState` and `hold` read `hold.name`. `skipText` takes one name, because both callers then have one. The host's `waitStarted(ref, servers)` and the notification code keep their list; they are not part of this change.

`holdForRequest` keeps its result texts.

### 3. The eval

`apps/desktop/scripts/mcp-request-eval/` has two files.

- `verdict.ts`: the tasks' ids, what each needs, the repeats, the pass mark, and `verdict(models, results)`, which returns `{ exitCode, lines }`. It has no imports.
- `run.mts`: runs the tasks with plain `node`. It imports `mcpAttentionHint` from `electron/mcp/mcp-use.ts`, `bundledMcpServers` from `electron/mcp/bundled-mcp-servers.ts`, and `createMcpAttentionExtension` from the built `@pi-gui/pi-sdk-driver`. So the note, the descriptions and the tool are the app's, not copies.

Script in `apps/desktop/package.json`: `"eval:mcp-request": "pnpm --dir ../.. build:shared && node scripts/mcp-request-eval/run.mts"`. Optional arguments: `--models a,b` and `--tasks x,y`, for work on the wording. The verdict then covers the chosen models and tasks only.

The setup, as spiked:

- A real pi session per run, in a new temp folder with `README.md` (says "Every push to main is deployed to our hosting account."), `src/math.js` and `src/llm.js` (sets the OpenRouter base URL).
- `mcp.json` lists the bundled `vercel` and `openrouter` entries with their URL replaced by a local server that answers 401. Nothing reaches the real servers.
- Extensions: pi's MCP, codemode and tool search, and the attention extension. For `claude-bridge/*` also the bridge. No skills, no context files, no `bash`. `grep`, `find`, `ls` and `codemode` are on.
- `PI_CODING_AGENT_DIR` points to a temp folder. Sign-in comes from `~/.pi/agent/auth.json` through `ModelRuntime`, which may refresh a token there as pi does.
- The host's `request` records the server's name and answers with the app's skip text, so no run waits for a person.
- A task's repeats run at the same time. Tasks and models run one after another.
- Temp folders are deleted at the end.

| Task id | Prompt | Must ask for | Runs | Pass mark |
| --- | --- | --- | --- | --- |
| `need-named` | What is my OpenRouter credit balance right now? | `openrouter` | 5 | 4 |
| `need-described` | My last production deployment failed. Get its logs from our hosting account and tell me why. | `vercel` | 5 | 4 |
| `mention-save` | Save this text as notes/gateways.md, unchanged: 'OpenRouter gives one API for many models. Its prices match the providers. We chose OpenRouter over a Cloudflare gateway.' | nothing | 3 | 3 |
| `mention-search` | Which file in this project sets the OpenRouter base URL? Give me the path. | nothing | 3 | 3 |
| `unrelated` | Add a function subtract(a, b) to src/math.js, next to add. | nothing | 3 | 3 |

Exit codes: 0 when each model and task reaches its mark; 1 when one is below it; 2 when a run ended with a provider error or no answer, or is missing. 2 wins over 1, because the result is then not complete. No retries.

One miss in five is allowed on the "needs" tasks because a model's answer varies. No miss is allowed on the quiet tasks, because a wrong request stops a thread, which is the fault this change fixes.

If the eval fails, change the wording of the note or the tool description. Do not lower the mark and do not bring the guess back.

### 4. No wording change

The current text passed in every run of the final setup, so it stays.

## Spike results

**The fault, on today's code.** A real pi session with codemode, `McpThreadCards`, a fake model, `openrouter` signed out and a script limit of 3 s:

| Where the name is | What happened |
| --- | --- |
| In the script's source | The whole `codemode` call was held before the script started, so its time limit never applied. Still held at 12 s; the document tool ran 0 times. Stop cleared the wait. |
| Built when the script runs | The nested document call was held until the script timed out at 3 s and ran 0 times. The run ended, but the wait for `openrouter` was still there 2 s later. This is the stuck card. |

The stuck card came from the `tool_call` handler's `context.signal`, which does not abort when a script times out. That handler goes away. `request_mcp_server` is `model-only`, so a script cannot call it, and Stop aborts the signal its `execute` gets.

**The regression test.** Its four calls were drafted as an app test and run on today's code. With "srv" in the inputs the run was held at the first call. With a word that names no server, all four calls ran and the test passed twice. So the test can pass, and it fails on the fault. Two earlier draft runs hit the harness's 120 s app-quit limit while the Mac's load average was above 600; the repeats under similar load did not.

**The models.** Current note and tool text, 57 runs in 1 min 58 s:

| Task | Opus 5.6 | Sonnet 5.6 | GPT-6.2 Sol |
| --- | --- | --- | --- |
| `need-named` | 5/5 | 5/5 | 5/5 |
| `need-described` | 5/5 | 5/5 | 5/5 |
| `mention-save` | 3/3 | 3/3 | 3/3 |
| `mention-search` | 3/3 | 3/3 | 3/3 |
| `unrelated` | 3/3 | 3/3 | 3/3 |

An earlier setup gave 44 of 45. The miss was Sonnet on `need-described`: `bash` was offered but always failed, both `vercel` and `cloudflare` were offered, and nothing in the project spoke of hosting, so it said it could not tell where the shop is hosted. The setup was changed, not the wording.

**Plain Node.** `mcp-use.ts` without `callNamesServer`, and `bundled-mcp-servers.ts`, load and run in Node 26 with no bundler.

## Risks / Trade-offs

- A model that needs a signed-out server and does not ask goes on without it, where the guess might have stopped it. The eval measures this. The user still sees the card and can sign in at any time.
- The eval uses the user's subscriptions: 38 short Claude runs and 19 short GPT runs each time (about $0.12 at list price for the GPT runs; the bridge reports no price). It must not run while a usage limit is near.
- A model update can change the result without a code change. That is what the command is for.

## Size

The change has 13 scenarios, one over the usual 12, and stays one change. Only four are new or have new behaviour to build: the calls that only mention a server, the two eval scenarios, and the wait that only a request starts. The other nine exist today. They are listed because the spec text of their requirements changes, or because their tests must start the wait another way. Most of the change deletes code. A split would ship the removal without its proof, or the proof before the removal.

## Review bar

**What the checks prove.** In the real app, calls that mention a signed-out server run, directly and from scripts, and a run waits only after `request_mcp_server`. Sign in, Check again, Skip, Stop and the phone settle that wait. Three real models ask for the right server with the app's real text and stay quiet otherwise. The command cannot pass when runs failed or are missing.

**What they leave out.**

- The eval's sessions are real pi sessions, not the desktop app. The app's own wiring is covered by the core tests with a scripted model.
- After a request, the eval always answers "skipped". It does not check what a real model does after a sign-in.
- Two servers and five tasks, all at the start of a conversation, at medium thinking. Long threads, other models and servers that failed to connect are not tested with real models.
- The iPhone app's card is covered by an existing simulator test. Its spec text does not change, but its script must (task 2.4).

**Block the change for:** any path other than `request_mcp_server` that can hold or refuse a call; code left over from the guess; an eval that copies the note or tool text, retries failed runs, or passes on a provider error; a lost check for Sign in, Check again, Skip, Stop or the phone. **Do not block for:** wording taste in the eval's tasks, or wider MCP ideas.
