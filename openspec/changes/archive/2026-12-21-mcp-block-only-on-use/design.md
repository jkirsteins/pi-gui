## Context

pi reports MCP servers that need attention once per session (`reportProblems` in pi's MCP extension, `dist/extensions/mcp/index.js`). pi-gui turns that warning into an MCP card in the thread (`McpThreadCards`, `apps/desktop/electron/mcp/mcp-thread-cards.ts`). Today an open card blocks the composer: `McpThreadCards.sendBlock` returns `MCP_SEND_BLOCKED_MESSAGE`, `app-store-composer.ts` refuses the send, the phone refuses it too, and the renderer disables Send and shows the `composer-mcp-blocked` notice.

The card's Sign in looks the server up in the folder's MCP state (`McpThreadCards.startSignIn` -> `host.status(workspaceId).servers`). `McpStatusOwner.performRead` (`apps/desktop/electron/mcp/mcp-status-owner.ts`) builds that state from two parts with `Promise.all([readConfigured, readBundled])`. If either part throws, or `readConfigured` returns `readError`, it deletes `entry.servers`, so every server vanishes.

## Spikes and their results

All spikes ran outside the worktree, in a copy of this worktree at `/tmp/mcp-spike/repo` built with `pnpm build`, against the real Electron app with the repository's test helpers (fake OAuth MCP server, stub browser, scripted model).

### Spike 1: why Sign in on the card says "pi has not listed MCP server"

| Setup (bundled OAuth server `srv` needs sign-in)                                                                  | Card Sign in                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `mcp.json`                                                                                                     | worked                                                                                                                                                                                  |
| `mcp.json` with a server whose URL does not answer                                                                | worked                                                                                                                                                                                  |
| `mcp.json` that is not valid JSON                                                                                 | worked                                                                                                                                                                                  |
| `mcp.json` with an invalid entry                                                                                  | worked                                                                                                                                                                                  |
| Plus the real bundled `chrome-devtools` (runs through the MCP hub)                                                | worked                                                                                                                                                                                  |
| Plus a hub-run local server that never answers                                                                    | the folder read took about 60 s (pi's request timeout). Sign in waited for that read, then started. No error.                                                                           |
| Plus a hub-run local server, then the hub killed with restarts held (`holdHubRestarts`) and the folder read again | the read failed after 15 s with `readError: "The MCP hub did not start in time"` and **no servers**. Sign in on `srv`'s row showed `pi has not listed MCP server "srv" yet. Try again.` |

Also checked:

- `pi mcp list --json` of the packaged app's pi, run from this worktree with the user's agent directory: exit 0, Namecheap connected, in 5 s.
- The bundled read with pi's MCP classes from the packaged app, from this worktree: `vercel`, `cloudflare` and `openrouter` all connected (the user has signed in since).
- The thread's workspace id (a worktree) is in the app's workspace list (`catalogs.json`), so `requireWorkspaceRef` does not throw for it.

**Root cause:** any failure in one part of the read wipes the whole list. The reproduced trigger is the bundled read failing for one hub-run server (`SharedMcpServers.statusConfig` -> `waitForPort` rejects, `AppStore.readBundledMcpStatus` rejects as a whole, `performRead` deletes `servers`). A `pi mcp list` that prints no list has the same effect through `readError`. The user's own app has restarted since, so its exact trigger at the time cannot be read back. Both paths end in the same wipe, and the fix removes the wipe.

### Spike 2: what pi does today when the agent reaches for a server that needs sign-in

A pi SDK session (`/tmp/mcp-spike/repo/apps/desktop/spike/sdk-spike.ts`) with pi's MCP, codemode and tool_search extensions, a `deferred` server `srv` and a `codemode` server `cs`, both needing sign-in:

| Call                                    | Result the model got                            |
| --------------------------------------- | ----------------------------------------------- |
| `tool_search` "srv echo"                | `No matching tools found.`                      |
| codemode `tools.mcp__cs__echo(...)`     | `TypeError: tools.mcp__cs__echo does not exist` |
| codemode `searchTools('cs')`            | `[]`                                            |
| codemode `describeNamespace('mcp__cs')` | empty                                           |

No notice is raised for these calls. `reachesTools` is `"all"` for `tool_search` and for scripts that search, and the script's words otherwise. So pi's own reach cannot tell which server a `tool_search` is after; the call's input words can.

### Spike 3: can a `tool_call` handler hold a call, let the user sign in, and resume the same run

Same SDK session, plus an extension whose `tool_call` handler awaits a promise for a call that names `srv`:

- **Hold:** the call waited 24 s; the model got no request meanwhile.
- **Sign in, then resume:** a sign-in from outside the session stored the tokens, then `/mcp reconnect srv` ran **while the call was held** and returned in 30 ms with the tool registered. Releasing the handler let the same `tool_search` return `Loaded 1 tool ... mcp__srv__echo`, and the model's next call reached the server. One run, no new user message.
- **Skip:** returning `{ block: true, reason }` gave the model a tool result with exactly that reason, and the run went on to its answer.
- **Stop:** `session.abort()` aborted `ctx.signal` in the handler; the handler returned and the run ended.

### Spike 4: does pi-gui's own reconnect reach a thread whose run is busy

Real Electron app, send block removed in the copy: a run sat in a 25 s `bash` call; Sign in was triggered on the card (`piApp.runMcpCardAction`). The row turned connected in under 1 s. After `bash` ended, the same run's `tool_search` found `mcp__srv__echo` and the call reached the server. So `signInFinished` -> `/mcp reconnect` works during a run (pi runs extension commands at once while streaming, and `SessionSupervisor` lets an extension command through while streaming).

### Spike 5: a runtime tool for "request a server" and a hint on search results

Same SDK session (`sdk-spike.ts hint`), plus an extension that registers `request_mcp_server` with `defaultActive: false` and a plain JSON schema `{ type: "object", properties: { server: { type: "string" } }, required: ["server"] }`:

- **Hint:** a `tool_result` handler that returns `{ content: [...event.content, { type: "text", text: hint }] }` for a call whose `reachesTools(input)` is `"all"` added the hint to the result the model got, for `tool_search` ("No matching tools found." + hint) and for a codemode script calling `searchTools` ("[]" + hint).
- **Turning the tool on and off:** `pi.setActiveTools()` called in `turn_start` took effect one model request late, both on and off. Called in the `tool_result` handler that adds the hint, it took effect on the very next request. Called in the tool's own `execute` before it returns, the next request no longer declared it. Called in `before_agent_start`, the run's first request did not declare it.
- **Hold inside the tool:** `execute` awaited a promise for 4 s; after a sign-in and `/mcp reconnect srv`, it returned "connected" text; the model's next `tool_search` "echo" loaded `mcp__srv__echo` and the call reached the server. One run.
- The plain JSON schema worked: pi passed `{ server: "srv" }` to `execute`. The driver does not depend on `typebox`, so the tool uses a plain schema and adds no dependency.

## Goals / Non-Goals

**Goals:** the user's confirmed understanding: Sign in on the card works for every listed server, sending is never blocked up front, the card and the badge stay as notices, and the thread waits on the card only when the agent's call names the server or the agent asks for the server with `request_mcp_server` after a search hint (the user's decision on 2026-12-21).

**Non-Goals:**

- How sign-in works in Settings, and how pi reports servers needing attention.
- The wider MCP add and sign-in rethink (TASK-350).
- Starting a card's sign-in before the folder's first read has finished. With a hung server that read can take 60 s; Sign in waits for it and then works (Spike 1). It shows no error.
- Telling the agent again, on later calls, that a skipped server is unavailable. After a Skip, later calls run as today and pi's normal "no tools" results reach the agent.
- Holding a call when pi's warning has not yet reached the thread (pi warns once after every startup connection settled). Such a call runs as today.
- Marking a held thread as "needs you" in the sidebar or sending a notification.
- Reading search results to decide on the hint. The user's rule is "the search returned nothing, or nothing from a server that needs attention". A server that needs sign-in or failed has no tools, so a search never returns anything from it, and the second half is always true. So every search gets the hint while the thread has open rows.
- A tool that waits only for servers the hint named. `request_mcp_server` takes any server with an open row.

## Decisions

### 1. The state read keeps what worked

In `McpStatusOwner.performRead`:

- Run both parts and keep each part's outcome (`Promise.allSettled`).
- `entry.servers` = the `mcp.json` servers when that part gave a list (else none) followed by the bundled servers when that part worked (else none). It is always set after a read, possibly empty.
- `entry.readError` = the first of: the `mcp.json` part's `readError`, the `mcp.json` part's thrown error text, the bundled part's thrown error text. Deleted when both worked. Use `errorText` for thrown errors.
- Keep the existing loop that deletes `actionErrors` for connected servers.

In `AppStore.readBundledMcpStatus` (`apps/desktop/electron/application/app-store.ts`): call `sharedMcp.statusConfig(server.name)` per server inside its own `try`. A server whose `statusConfig` rejects is not passed to the driver's `readBundledMcpStatus`; it is returned as `{ name, state: "failed", toolCount: 0, error: <message>, usesOAuth: false }` (only local servers go through the hub, and they never use OAuth). Return the failed entries together with the driver's results, in the order of `this.bundledMcpServers`.

Update the comment on `McpWorkspaceStatus.readError` in `apps/desktop/contracts/ipc.ts`: "Why part of the last read failed, when it did; `servers` lists what the other part read."

### 2. No send block

Delete, with every caller and test fake:

- `McpThreadCards.sendBlock` and `MCP_SEND_BLOCKED_MESSAGE`.
- `mcpSendBlock` in `ComposerStore` (`app-store-composer.ts`) and its check before `submitComposerToSession`; `mcpSendBlock` in the `createConversationOwner` options in `app-store.ts`.
- `AppStore.phoneSendBlock`, `sendBlock` in `PhoneCommandHost` (`apps/desktop/electron/remote/phone-commands.ts`) and its check, and the `sendBlock` line in `main.ts`, `tests/unit/phone-fake-host.ts` and `tests/unit/phone-commands.spec.ts`.
- Renderer: `sendBlocked` from `useMcpOpenCard`; `mcpSendBlocked` in `App.tsx` and `use-session-composer.tsx` with its Enter-scrolls-to-card branch; the `mcp?.sendBlocked` parts of the send button's `title` and `disabled` in `composer-panel.tsx`; the `McpBlockedNotice` component (`mcp-card.tsx`) and its use in `composer-panel.tsx`. If `useMcpOpenCard` then has no user left, delete it and its `mcp` prop too.
- i18n keys in `en.ts` and `zh-CN.ts`: `mcpCard.composerBlocked`, `mcpCard.blockedNeedsSignIn`, `mcpCard.blockedFailed`, `mcpCard.showCard`, `mcpCard.blockedTooltipSignIn`, `mcpCard.blockedTooltipFailed`. Delete the CSS rules for `.mcp-blocked-notice` if nothing else uses them.

### 3. The card says whether the agent waits

- `TimelineMcpCardRow` gains `readonly holding?: true`; `TimelineMcpCard` gains `readonly holding: boolean` (true when a row holds).
- `mcp-card.tsx`: the card root gets `data-holding="true"` or `"false"`. The header label's element gets `data-testid="mcp-card-status"`. The label is `mcpCard.resolved` when resolved, else `mcpCard.waiting` ("Waiting for you", zh-CN "等待你处理") when holding, else `mcpCard.open`. Change `mcpCard.open` to "Not needed yet" (zh-CN "暂不需要"). A holding row gets `data-holding="true"` and, under its state, `<div className="mcp-card__note" data-testid="mcp-card-row-holding">` with `mcpCard.rowHolding`: "The agent is waiting for this server." (zh-CN "智能体正在等待此服务器。").

### 4. Which call names a server

New file `apps/desktop/electron/mcp/mcp-use.ts`:

```ts
export function callNamesServer(server: string, toolName: string, input: unknown): boolean;
```

- `ns = mcpNamespace(server).toLowerCase()` (`mcpNamespace` from `bundled-mcp-servers.ts`).
- True when `toolName.toLowerCase().startsWith(\`mcp__${ns}__\`)`.
- Else `text = (JSON.stringify(input) ?? "").toLowerCase().replace(/-/g, "_")`, `words = text.split(/[^a-z0-9_]+/)`, true when some word contains `ns`. This is pi's own `reachesServer` rule (a word containing the namespace), applied to the call's input.

### 5. The driver's MCP attention extension

New file `packages/pi-sdk-driver/src/mcp-attention.ts`:

```ts
export const REQUEST_MCP_SERVER_TOOL = "request_mcp_server";
export interface McpUseRequest {
  readonly sessionRef: SessionRef;
  readonly toolName: string;
  readonly input: unknown;
}
/** `block` is the tool result the agent gets instead of running the call. */
export interface McpUseAnswer {
  readonly block?: string;
}
/** `text` is the request tool's result; `more` says whether open rows are left in the thread. */
export interface McpServerRequestAnswer {
  readonly text: string;
  readonly more: boolean;
}
export interface McpAttentionHost {
  wait(request: McpUseRequest, signal: AbortSignal): Promise<McpUseAnswer>;
  hint(sessionRef: SessionRef): Promise<string | undefined>;
  request(
    request: { readonly sessionRef: SessionRef; readonly server: string },
    signal: AbortSignal,
  ): Promise<McpServerRequestAnswer>;
}
export function createMcpAttentionExtension(options: {
  readonly workspace: WorkspaceRef;
  readonly host: McpAttentionHost;
}): ExtensionFactory;
```

`sessionRef` in every handler is `{ workspaceId: workspace.workspaceId, sessionId: ctx.sessionManager.getSessionId() }`. `setRequestTool(on)` adds `request_mcp_server` to `pi.getActiveTools()` or removes it, with `pi.setActiveTools()`, only when that changes the list. A missing `ctx.signal` is replaced by `new AbortController().signal`.

The factory:

1. Registers `request_mcp_server` with `defaultActive: false`, label "Request MCP server", description "Ask the user to sign in to or reconnect an MCP server that needs attention, so its tools become available. Use it only for a server a search result listed as needing attention.", and the plain JSON schema `{ type: "object", properties: { server: { type: "string", description: "The MCP server's name, as the list gave it." } }, required: ["server"], additionalProperties: false }` (cast to the parameter type pi expects). Its `execute(_id, params, signal, _onUpdate, ctx)`: `answer = await host.request({ sessionRef, server: params.server }, signal)`; when `!answer.more` call `setRequestTool(false)`; return `{ content: [{ type: "text", text: answer.text }], details: {} }`. When `host.request` rejects, return the text "The run was stopped." if `signal.aborted`, else "pi-gui could not ask the user about this MCP server.".
2. `before_agent_start`: `setRequestTool(false)`.
3. `tool_call`: the hold of Decision 6. `tool = pi.getAllTools().find((t) => t.name === event.toolName)`. Return `undefined` unless `event.toolName.startsWith("mcp__")` or `tool?.reachesTools` is set. `answer = await host.wait({ sessionRef, toolName: event.toolName, input: event.input }, ctx.signal)`. When it rejects: return `{ block: true, reason: "The run was stopped." }` if `ctx.signal.aborted`, else `undefined`. Return `{ block: true, reason: answer.block }` when `answer.block` is set, else `undefined`.
4. `tool_result`: return `undefined` unless `tool?.reachesTools?.(event.input) === "all"` (`tool_search` always, and codemode scripts that search, list tools or call `describeNamespace`; Spike 2). `hint = await host.hint(sessionRef)` (a rejection counts as no hint). No hint: `setRequestTool(false)`, return `undefined`. A hint: `setRequestTool(true)`, return `{ content: [...event.content, { type: "text", text: "\n\n" + hint }] }`.

Export everything above from `packages/pi-sdk-driver/src/index.ts`. Add `readonly mcpAttention?: McpAttentionHost` to `PiSdkDriverOptions` (`session-supervisor.ts`), keep it in a field, and when set add `{ name: "pi-gui-mcp-attention", hidden: true, factory: createMcpAttentionExtension({ workspace, host }) }` to `extensionFactories` in `baseCreateOptions`, after `pi-gui-transcript-identity`.

`apps/desktop/electron/runtime/runtime-entry.ts` passes:

```ts
mcpAttention: {
  wait: (request, signal) =>
    services.callMain("mcpUse.wait", [request], { signal }) as Promise<McpUseAnswer>,
  hint: (sessionRef) =>
    services.callMain("mcpUse.hint", [sessionRef]) as Promise<string | undefined>,
  request: (request, signal) =>
    services.callMain("mcpUse.request", [request], { signal }) as Promise<McpServerRequestAnswer>,
},
```

`AppStore` adds to the `hostHandlers` it gives `RuntimeRouter` (next to `"mcpHub.server"`):

```ts
"mcpUse.wait": ([request], { signal }) => {
  const { sessionRef, toolName, input } = request as McpUseRequest;
  return this.mcpCards.holdForUse(sessionRef, toolName, input, signal);
},
"mcpUse.hint": ([sessionRef]) => this.mcpCards.hint(sessionRef as SessionRef),
"mcpUse.request": ([request], { signal }) => {
  const { sessionRef, server } = request as { sessionRef: SessionRef; server: string };
  return this.mcpCards.holdForRequest(sessionRef, server, signal);
},
```

### 6. Main holds the call until the row is settled

In `McpThreadCards`:

- `McpSessionCards` gains `holds: Hold[]`, where `interface Hold { readonly names: readonly string[]; readonly settle: (answer: McpUseAnswer) => void }`. Initialise it to `[]` in `session()`.
- `private openRows(session)`: the rows of every card of the session that are not skipped and whose `rowState` is not `"connected"` and not `"skipped"`, first row per name.
- `private hold(session, names, signal): Promise<McpUseAnswer>`: create the hold, push it, call `this.changed(session.ref)`, and return its promise. On `signal` abort: remove the hold, resolve `{}`, call `this.changed(session.ref)`. Remove the abort listener when the hold settles.
- `async holdForUse(sessionRef, toolName, input, signal): Promise<McpUseAnswer>`: `session = this.sessions.get(sessionKey(sessionRef))`; return `{}` when there is none. `names` = names of `openRows(session)` for which `callNamesServer(row.name, toolName, input)` is true. Return `{}` when empty, else `this.hold(session, names, signal)`.
- `async holdForRequest(sessionRef, server, signal): Promise<McpServerRequestAnswer>`: find the row of the session whose `mcpNamespace(name).toLowerCase()` equals `mcpNamespace(server).toLowerCase()`.
  - A skipped row: `text` is the skip text below; no hold.
  - No such row among `openRows`: `text` is `MCP server "${server}" does not need sign-in or a reconnect in this thread.`; no hold.
  - Else `answer = await this.hold(session, [row.name], signal)`. With `answer.block` the `text` is `answer.block`; else `MCP server "${row.name}" is connected now. Search for its tools again with tool_search.`. When `signal` aborted, the `text` is "The run was stopped.".
  - `more` is `openRows(session).length > 0` after that.
- `async hint(sessionRef): Promise<string | undefined>`: undefined when the session has no open rows. Else `descriptions = await this.host.descriptions(sessionRef.workspaceId)` and return `mcpAttentionHint(rows.map((row) => ({ name: row.name, kind: row.kind, description: descriptions.get(row.name) })))`.
- `McpThreadCardsHost` gains `readonly descriptions: (workspaceId: string) => Promise<ReadonlyMap<string, string>>`. `AppStore` gives it: the `description` of each bundled server's config (`this.bundledMcpServers`), then the `description` of each `mcp.json` server from `this.driver.runtimeSupervisor.listMcpServers(ws)`, which replaces a bundled entry whose `mcpNamespace` is the same. An unknown workspace gives an empty map.
- `private settleHolds(session)`: for each hold, look up each named row (first row of that name on the session's cards).
  - A row that is `skipped`, or whose `serverStatus(...).state === "disabled"`, is unavailable.
  - A row with `reconnected === true` is ready.
  - A row whose `rowState` is `"connected"` but not `reconnected` and not `checking` gets `this.reconnectInBackground(session.ref, row)` (a sign-in made outside the app), and stays waiting.
  - When every named row is ready or unavailable: remove the hold and settle it. With no unavailable row the answer is `{}`. Otherwise the answer is `{ block }` with this skip text, built from the unavailable names: for one server `MCP server "srv" is not available in this thread: the user skipped it. Continue without it.`; for more, `MCP servers "a", "b" are not available in this thread: the user skipped them. Continue without them.`
- `private changed(sessionRef)`: `settleHolds` for that session, then `this.host.publish(sessionRef)`. Every `this.host.publish(...)` call in the class becomes `this.changed(...)`. `statusChanged` calls `this.changed(session.ref)` for each session of the folder.
- `forget(key)` resolves every hold of the session with `{}` before deleting it.
- `rowState` adds `holding: true` to a row named by any hold of the session. `itemOf` sets `holding` on the card, and the signature includes it.

### 7. The hint text

In `apps/desktop/electron/mcp/mcp-use.ts`:

```ts
export function mcpAttentionHint(
  servers: readonly {
    readonly name: string;
    readonly kind: "needs-auth" | "failed";
    readonly description?: string;
  }[],
): string | undefined;
```

Undefined for an empty list. Otherwise these lines, joined with `\n`:

```
MCP servers in this thread need the user before their tools can be found or called:
- <name> (needs sign-in): <description>
- <name> (failed to connect)
If you need one of them, call request_mcp_server with its name. The user is asked to sign in or reconnect it, and the call returns once it is ready or skipped.
```

`<description>` is the first non-empty line of the description, trimmed, cut to 250 characters with `...` at the end when longer (pi cuts its `mcp_servers` lines to 250 too). A server without a description has no `: ...` part. Servers keep the order of the card's rows.

### 8. Tests

New e2e file `apps/desktop/tests/core/mcp-use-hold.spec.ts` with script `"test:core:mcp-use-hold": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/mcp-use-hold.spec.ts"` in `apps/desktop/package.json`, next to `test:core:mcp-thread-card`. It reuses the set-up of `bundled-mcp-servers.spec.ts` (bundled servers through `PI_APP_TEST_BUNDLED_MCP_SERVERS`, a scripted model, a stub browser). Its model, asked a prompt, calls `tool_search` with the scenario's query; when the next request declares `mcp__<server>__echo` it calls it with `{ text: "hi" }`; then it answers `Tool answered: <last tool result>`; when the search found no tool it answers `Search said: <last tool result>`. The `request_mcp_server` scenarios script the steps of their scenario in order (search "model prices", `request_mcp_server` with the scenario's server, search "echo", the echo call, the answer), and answer `Request said: <last tool result>` when the request's result does not say "connected".

The driver test `packages/pi-sdk-driver/test/mcp-attention.test.mts` drives `createMcpAttentionExtension` with a fake `pi` (`on`, `registerTool`, `getAllTools`, `getActiveTools`, `setActiveTools`) and a fake host. It calls the registered handlers and the tool's `execute` directly, and reads the active list. Its fake `codemode` tool has `reachesTools: (input) => (/searchTools|describeNamespace|ALL_TOOLS/.test(input.code) ? "all" : input.code.split(/\W+/))`, as pi's codemode does.

The phone scenario goes in `apps/desktop/tests/core/remote-api.spec.ts`. It uses `launchPhoneApp` with a `seed` that writes an `mcp.json` holding `{ oauth: { url } }` from `startOAuthMcpServer()`, `createNamedThread`, waits for the card row `data-state="needs-auth"`, pairs with `pairInteractive`, subscribes, and sends with `sendCommand(..., say("send", "from my phone"))`.

While a call waits, a test checks "no further request for 3 seconds" by reading `model.requests.length`, waiting 3 s, and comparing. It clicks card buttons with `waitForTimelineLayout` first, as `mcp-thread-card.spec.ts` does. Stop is `getByRole("button", { name: "Stop run" })`.

The hub-down scenario stops the hub as Spike 1 did: `__PI_APP_TEST_HOOKS.holdHubRestarts()`, `process.kill(__PI_APP_TEST_HOOKS.mcpHub().pid, "SIGKILL")`, then `piApp.refreshMcpStatus(workspaceId, "folder-shown")`. The bundled local server is the `pid-mcp-server.mjs` fixture with `scope: "app"`.

## Review bar

The scenario checks prove:

- Main's status read keeps the servers of the part that worked, and the card's Sign in then works, on the real Electron app with the hub really down.
- The composer sends and the run completes with an open card, on the real Electron app, and a paired test phone's message is sent too.
- The rule for which calls name a server, for `tool_search`, codemode scripts and direct calls (unit).
- The hint's content from the card's open rows and the folder's descriptions (unit), the hint and `request_mcp_server` appearing only while main gives a hint (driver unit), and on the real app a topic search getting the hint and the tool being declared on the next request.
- On the real app: `request_mcp_server` waits on the card; Sign in, and Check again on a failed server, continue the same run with the "connected" result; Skip gives the unavailable result.
- The composer's send button has no MCP tooltip and Enter sends while the card is open.
- On the real Electron app with a real pi session: a `tool_search` that names a server needing sign-in waits; Sign in resumes the same run; Skip gives the agent the unavailable result; Stop ends the run.

They leave out (accepted risks):

- A codemode call held on the real app. Only the matching rule is tested for codemode; the hold path is the same `tool_call` hook (Spike 3 shows pi holds any tool's call the same way).
- The real vendor servers (`openrouter`, `vercel`, `cloudflare`). Fake OAuth servers stand in for them.
- The phone scenario on Linux and Windows: `remote-api.spec.ts` runs only on macOS.
- How the card's waiting note and header look. The checks read test ids, attributes and text, not layout.
- A codemode search getting the hint on the real app (Spike 5 shows it; only `tool_search` is tested on the app).
- Two calls held at once in one thread, and a hold when the thread is reloaded or the runtime restarts mid-hold (pi then ends the run; the hold is dropped with `forget`).
- A server disabled in Settings while a call waits (handled as unavailable, not tested).
- `request_mcp_server` for a server with no open row (Decision 6 answers at once; not tested).
- Each input of the shared hold is tested once: Check again only through `request_mcp_server`, and Stop only through a named call. The other pairings use the same `hold` and `settleHolds` code. The driver's two abort paths (the `tool_call` handler and the tool's `execute`) differ only in the text they return.

## Size

The change has 21 scenarios. 13 are new behaviour. The other 8 are existing scenarios of `Signing in from the card`, `Check again reconnects a failed server in the thread` and `Resolving a server in one thread resolves it in every thread`, reworded only to drop their "the composer cannot send" parts; their tests already exist and change only in those assertions and three test titles. Keep one change: removing the block, the hold and the search hint are one decision of the user (option C, then the middle ground for topic searches). Shipping the removal alone would let an agent run into a server that needs sign-in with no way to ask for it, which the user did not choose.

## Risks / Trade-offs

- A server name that is a common word part (for example a server `pi`) makes many calls name it and wait. The user can Skip once per thread. pi itself uses the same rule to decide which servers a codemode script waits for.
- Every search gets the hint while a server needs attention, also a search that found what it wanted. The hint is a few lines; the agent can ignore it.
- Every call of `codemode`, `tool_search` or an `mcp__` tool makes one round trip from the runtime process to main, even with no card, and a search one more for the hint. It is one small IPC message; main answers at once when the thread has no open row.
- A call held for a long time keeps the run open. The user ends it with Stop, Skip or Sign in.
