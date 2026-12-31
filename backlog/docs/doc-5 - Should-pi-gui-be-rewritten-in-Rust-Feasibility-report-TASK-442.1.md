---
id: doc-5
title: Should pi-gui be rewritten in Rust? Feasibility report (TASK-442.1)
type: other
created_date: '2026-12-31T14:47:35Z'
---
# Should pi-gui be rewritten in Rust? Feasibility report (TASK-442.1)

Written 2026-12-31 for TASK-442.1, at commit `ac903c3f7`. The evidence is in backlog document doc-4, "Rust feasibility study: evidence" (the section reports this report draws on). Where the two differ, this report is right: it corrects and converts numbers from the sections.

**Labels.** [M] measured in this study. [S] sourced: a document, web page or source file that was read. [A] assumption or estimate, not verified. Web pages were read on 2026-12-31. Statements about vendor terms say what the texts say. They are not legal advice.

## 1. Recommendation

**Partial go. Do not rewrite pi-gui in Rust as one project. Share today's TypeScript host between the desktop and a headless server now. Move parts of the host to Rust later, one at a time, only where a measurement shows a gain.**

"Rewrite in Rust" is three separate choices. Each can be made without the others.

| Choice | Recommendation | Main reason |
| --- | --- | --- |
| **Host**: the part that runs threads and workers | Shared TypeScript host now, Rust pieces later | Its core (send, stream, Stop) already runs without Electron on macOS and Linux, with the rest stubbed [M]. Sharing it is estimated at days [A]. A Rust host takes several times longer and leaves most of the memory use in place. |
| **Window**: what the user sees | Stay on Electron with the React renderer | The lag that was traced came mostly from app design, not from Electron [S]. A native UI means rebuilding every screen and its tests. |
| **Agent base**: what runs the model and its tools | Keep pi, in Node processes | Every replacement loses the user's own pi extensions and needs the lifecycle rewritten [S]. The agent loop is not the slow part [M]. |

**Order of the epics: TASK-563 (headless server) comes before TASK-442 (Rust rewrite).** The shared host gives TASK-442 a clean boundary and a headless test lane to replace pieces behind.

**First concrete step:** split TASK-563.1 and build its first pull request, a host package that imports no Electron, with a small `HostPlatform` interface for the things Electron supplies today. Section 12 has the path.

**What would change this advice:**
- The host process itself (not pi) uses more than about 500 MB after a day of real use, and a trial shows that Rust storage cuts it by 200 MB or more.
- Bundle size or window memory becomes a stated requirement. Then Tauri is the first thing to try.
- Few users run their own pi extensions, and a Rust agent library keeps a stable API for three months or more. Then an own agent core is worth a second look.

## 2. What was not measured or tested

These gaps matter when reading the rest.

- **Typing delay, scroll smoothness and time to the first painted frame were not measured** for any window option. The display was asleep and the session locked, and window systems do not paint normally in that state. Every claim about UI speed here is therefore an assumption or comes from pi-gui's own earlier measurements. Section 7 says how to fill the gap.
- **Timings were taken on a busy Mac**, with a load average of about 30 to 1,000 on 10 cores. Treat start times as pessimistic and noisy. Memory figures are steadier, but macOS can compress memory under pressure and make them read low.
- **No real provider, plan sign-in or paid request was used.** All agent tests ran against local fake model servers.
- **Not run headless:** the shared MCP process, the phone bridge with a live relay and phone, extension views, and real orchestration, epic workflows and scheduled tasks (these were replaced by stubs).
- **Not tested at all:** Linux on x86_64, Windows, Chinese/Japanese input and VoiceOver in any window spike, memory after days of use.
- **Effort figures are estimates** from this repository's past pull requests, not from a trial port.

Machine for all measurements: Apple M1 Max, 10 cores, 64 GB, macOS 27.0.1. Linux means an arm64 container on the same Mac (OrbStack).

## 3. How effort is stated

Effort is time for AI agents working the way this repository works, not weeks of a human developer (user decision).

- **Elapsed** means calendar time from start to merge, with up to three task leads in parallel, the app's default.
- **Agent days** means the sum of work if one lead did it all in a row. Elapsed time is shorter when the work splits.
- Basis, first commit to merge [S: git]: PR #56, 4,787 added lines in 2.2 hours; #50, 3,871 in 3.6 hours; #41, 5,612 in 18.5 hours; #49, 7,735 in 44 hours. These are four pull requests from 7 to 9 December, so the sample is small. Writing the code is a small part. Checks, CI, review rounds and finding behaviour differences take the time.

How section figures were converted: agent days for an own core come from the goose and rig spike. Elapsed time assumes about 2.5 agent days per elapsed day, which is three leads working with little waiting, so the low ends are optimistic. Developer-week figures in the sections were replaced by estimates on the pull request basis above. The figure for pi under a Rust host rests on the Rust host spike (about 600 lines drove pi) and the half-day estimate for a JSON codec.

More agents cannot shorten user decisions, real use to catch regressions, waits for vendors or upstream projects, and yearly upkeep. Those are listed apart. All effort figures are [A].

| Work | Elapsed | What agents cannot shorten |
| --- | --- | --- |
| Shared TypeScript host (TASK-563.1) | 1.5 to 4 days; 2 to 5 with the phone bridge on Linux and packaging | A short pause in other host changes for the file move; 2 to 3 days of desktop use |
| Rust host now | 9 to 22 days | Freezing the TypeScript host or porting every change twice; at least a week of desktop use |
| pi in Node under a Rust host, connection only | 0.5 to 2 days | Included in the Rust host figure |
| Tauri window, renderer kept | 2 to 7 days | Decision on the oldest macOS supported; at least a week of use |
| Native Rust window (GPUI) | about 1 to 4 weeks (12 to 17 rounds of up to three pull requests, 11 hours each at the median, up to 44) | Look-and-feel decisions for every screen; input-method and VoiceOver checks by a person; weeks of use |
| Build on opencode | about 8 to 18 days (about 20 to 40 agent days) | Decision to drop user extensions; permanent fork |
| Own Rust agent core, on goose crates or rig | about 12 to 30 days (30 to 70 agent days) | Decision to drop user extensions; weeks of use with real providers; permanent upkeep |
| goose as a separate process | about 10 to 22 days (25 to 55 agent days) | A goose fork, or waiting for upstream changes |
| Full rewrite: Rust host, native window, own core | about 4 to 10 weeks | All of the above |
| Task tracker interface (section 11) | 3 to 6 days | None beyond normal review |
| pi runtimes on Bun, shipped | about 1 to 2 weeks | 2 to 4 weeks of use; a test run for each pi and Bun release |

**These figures replace earlier ones given in the thread.** The first answers were 4 to 10 days for an own Rust core, 2 to 5 for opencode, and 2 to 4 for Bun. The core figures counted only a basic agent. They left out porting the lifecycle and the other built-in extensions (10 to 20 agent days), replacing the pi driver (5 to 10), reading old threads (3 to 8) and closing the gaps of each library (12 to 30). The Bun figure left out signing, Linux and Windows builds, and CI. The Bun range assumes some steps run in parallel. The low end of the full rewrite adds the low ends of its three parts with no overlap.

## 4. The product requirements, one by one

Shape A is a Rust host and a Rust shell (Tauri or wry) that shows today's React window in the system web view, with pi in Node. Shape B is everything in Rust: host, native window and own agent core. "Recommended" is the shared TypeScript host, Electron and pi.

| Requirement | Recommended | Shape A | Shape B |
| --- | --- | --- | --- |
| Opinionated harness | Met. The lifecycle stays the product's own (section 11). | Met | Met after a port |
| Several model providers | Met, about 45 through pi [S] | Same | What we build or borrow: rig about 40, goose crates about 9 native plus about 55 OpenAI-compatible [S] |
| ChatGPT/Codex plans | Works today. The path with the clearest permission still needs its billing proven (TASK-470.14). | Same | Can be built: standard OAuth plus a public API |
| Claude Pro/Max plans | Works today through the user's own `claude` program. Permission is not fully clear (section 5). | Same | The bridge must be rewritten; no official Rust SDK |
| Bundled lifecycle | Met | Met; 17 of its 26 specs unchanged | Rewrite of about 8,000 lines plus tests |
| Bundled MCP servers and skills | Met | Met. The app must ship Node itself, because Electron supplies it today. | Needs a Rust MCP client with sign-in. Chrome DevTools MCP and `openspec` still need Node or Bun. |
| No visible building blocks | **Not met today.** About 30 texts name pi, for example "Starting pi..." and "Ask pi anything". Fixable with text changes and three spec changes, without Rust. | Same | Met by construction, but no longer shares threads and settings with pi in the terminal |
| Runs headless, desktop reuses it | Met by TASK-563.1 | Met, later | Met, later |
| Fast UI | The measured cause of the typing lag was fixed. An automated test without streaming threads found no slow key presses. Not measured in real use since then. | Same renderer in another browser engine; not measured | Unknown until painting is measured [A] |

One more place where building blocks show: pi's OpenAI sign-in would name the app "Pi" on OpenAI's consent page, because pi-gui does not pass its own name [S].

## 5. ChatGPT and Claude plans

**The programming language does not matter.** The terms are about who signs in, through whose sign-in, and which app the requests claim to come from. None of the texts read mentions a language. A rewrite changes the work, not the permission.

| Path | Sign-in and usage | What the terms say | Risk |
| --- | --- | --- | --- |
| **ChatGPT: "Sign in with ChatGPT"** | OpenAI's documented sign-in. Requests go to the public Responses API and count against the plan. | Allowed for open-source, locally hosted apps. OpenAI's partner page lists Pi and OpenCode. For paid or remotely hosted apps, OpenAI asks the maker to complete an interest form. Limits in the preview: requests must stream and must not be stored, and OpenAI's hosted tools are not available. | Low |
| **ChatGPT: Codex sign-in** (used today, `openai-codex`) | Uses the Codex CLI's client ID. Counts against the plan's Codex allowance. | No text found that allows or forbids it for other apps. | Low to medium |
| **Codex app-server** (OpenAI's own engine) | Its own ChatGPT sign-in | Documented for use inside other products. OpenAI's agent loop then does the work, which weakens "opinionated harness". | Low |
| **Claude: the user's own `claude` program** (today's bridge) | The user signs in to Claude Code. pi-gui never sees the token. Counts against the plan. | The legal page says its rules do not prevent a user from signing in to the "unmodified Claude Code binary" with their own plan. Running Claude Code inside a product requires the maker to accept Anthropic's Commercial Terms and to leave the binary and its sign-in methods unchanged. The Agent SDK page says that "unless previously approved" third parties may not offer claude.ai login or rate limits. | Medium |
| **Claude: pi's built-in sign-in** | pi signs in with Claude Code's client ID and presents its requests as Claude Code. | The legal page does not permit third-party developers to offer Claude.ai login in their apps or to hold those credentials. | High |
| **API keys, either maker** | Paid per token | Allowed | Low, but not a plan |

Per option:

| Option | ChatGPT plan | Claude plan |
| --- | --- | --- |
| Electron + pi, or pi under a Rust host | Both ChatGPT sign-ins exist in pi | Both Claude paths exist |
| opencode | Its docs offer "Sign in with ChatGPT" and the older Codex sign-in | "Claude Agent" runs the user's `claude`. No direct Claude plan sign-in in its docs. |
| Own Rust core | Clean to build: standard OAuth plus the public Responses API. rig's existing ChatGPT sign-in uses the Codex CLI's client ID, the less clear path, so it would need changing [S]. | Drive the user's `claude` directly, or keep the bridge in Node. No official Rust SDK. |
| goose process | Has a ChatGPT provider that uses the Codex client ID [S], not tested | Has a provider that runs the user's `claude` [S], not tested |

**What follows for the product:**
1. Move ChatGPT plans to "Sign in with ChatGPT" once TASK-470.14 proves the billing. Send pi-gui's own name, and give each host its own ID.
2. TASK-470 plans to retire the Claude bridge in favour of pi's built-in sign-in, which is the higher-risk path. **TASK-470.20** asks the user to decide this first.
3. Written approval from Anthropic would remove the doubt about the bridge. It should also settle whether pi-gui must accept the Commercial Terms.

**On a headless server:** for Claude, run `claude auth login` over SSH, or `claude setup-token` for a token that lasts one year. For ChatGPT, sign in on the desktop and move the credential file over a secure channel, which OpenAI documents for self-hosted machines, or use the Codex device code (beta). None of this was tested. One server serves one plan holder, because both makers forbid sharing an account. Neither maker says whether many workers running all night count as ordinary individual use.

Main sources: https://code.claude.com/docs/en/legal-and-compliance, https://code.claude.com/docs/en/agent-sdk/overview, https://code.claude.com/docs/en/authentication, https://learn.chatgpt.com/docs/sign-in-with-chatgpt, https://developers.openai.com/siwc/llms-full.txt, https://learn.chatgpt.com/docs/app-server, https://opencode.ai/docs/providers/. Quotes are in the evidence document.

## 6. The agent base

### 6.1 The options

| | Electron + pi (today) | pi in Node, Rust host | opencode | Own Rust core |
| --- | --- | --- | --- | --- |
| Effort for this part | none | 0.5 to 2 days | about 8 to 18 days | about 12 to 30 days |
| User's threads | kept | kept | converted with loss | need a converter that keeps branches, or old threads become read-only |
| User's pi extensions | kept | kept | lost | lost |
| Lifecycle | as is | as is | port to opencode plugins | rewrite in Rust |
| Speed of a turn | waits on the network | same | same [A] | same [A] |
| Upkeep | about one pi upgrade a month | same, plus one shared protocol | a fork of a very fast project | providers, models and fixes that pi supplies today |
| Main risk | pi's private parts can change in any release | Node must be shipped with the app | brand and churn need a permanent fork | behaviour differences that nobody can check against a spec |

**Why keep pi:**
- pi-gui uses about 96,000 lines of pi [S]. pi made 48 releases in the second half of 2026. Following them has cost a median of about 200 changed lines per upgrade [S].
- pi-gui already talks to pi through its own versioned process protocol. A Rust host drove the unchanged pi runtime through it, on macOS and Linux [M]. So keeping pi does not block Rust elsewhere.
- One Node process ran 250 turns over 50 sessions in about 6 seconds on a loaded machine [M]. Real turns wait seconds for the model.
- No OpenSpec spec describes the agent core. A replacement has no list to be checked against.

**pi should stay in separate Node processes, not inside a Rust process.** pi is JavaScript, so binding to it from Rust still needs a JavaScript engine. Embedding one would end the protection that one crashed thread family cannot take down the others, and would save little memory [A: embedded engines were not built].

### 6.2 Libraries like pi that are not in TypeScript

No drop-in replacement was found.

| Library | Language, licence | Fit |
| --- | --- | --- |
| **goose crates** (`oi-kit-*`) | Rust, Apache-2.0 | Most complete agent loop. Alpha, renamed in November 2026. Tested below. |
| **rig** | Rust, MIT | Richest hooks, coding tools, session store. Breaking release about every month. Tested below. |
| **goose** as a program | Rust, Apache-2.0 | Runs as a separate process with sessions and sign-ins built in. Tested below. |
| **Codex** | Rust, Apache-2.0 | A complete agent, but speaks only OpenAI's Responses API. |
| **pi_agent_rust** | Rust, MIT plus an extra clause | Closest in design. The extra clause gives OpenAI and Anthropic no rights. pi-gui is developed with their agents, so this is a likely conflict. Nearly all work is by one person. Only its licence, README and metadata were read [S: https://github.com/Dicklesworthstone/pi_agent_rust]. |
| **opencode-ai** | Rust, MIT | Provider library, first published December 2026. Too new. |
| **Crush** | Go, non-standard licence | Use as a library was not checked [S: https://github.com/charmbracelet/crush, metadata only]. |
| **Zed's agent code** | Rust, GPL-3.0 | Licence does not fit an MIT app. |

### 6.3 The goose and rig spike

The same small headless agent was built three ways. Every scenario passed against a fake server for both the Anthropic and OpenAI formats: goose crates 18 of 18, rig 18 of 18, goose process 14 of 14 [M].

| 5 runs, median | rig | goose crates | goose process | pi (measured separately) |
| --- | --- | --- | --- | --- |
| Memory, one session | 25 MB | 58 MB | 83 MB | 126 MB, idle process |
| Memory, 10 sessions in one process | 28 MB | 61 MB | 89 MB | 140 MB |
| Start until ready | 55 ms | 31 ms | 171 ms | 2.7 s |

The pi figures were taken under different conditions, so compare the size of the gap, not the exact numbers. The spike agents also do much less than pi.

The gain is real, but these limits decide the question:
- User extensions written for pi cannot run in any of the three.
- None reads pi's branching threads faithfully. goose's own pi importer mixed an abandoned branch into the conversation.
- goose as a process cannot change a tool result or the context before a model call from outside. The lifecycle needs both.
- Much of the cost of each process could be saved [A] without leaving pi, by running more sessions in each Node process: each extra session costs 2 to 4 MB in plain pi with a fake model [M]. With pi-gui's driver, lifecycle and extensions loaded, this was not measured. It also gives up some of the isolation between threads.

### 6.4 Does goose support plugins?

Yes, but not like pi [S: docs and source, not run as plugins beyond the hook test]. goose plugins bundle skills and shell-command hooks. goose extensions are MCP servers, so own tools are possible. A hook can block a tool call, or keep the agent from stopping. It cannot change the prompt or context, change a tool result, send messages, switch the model or receive app events. The lifecycle uses all of these, so the host would have to supply them.

### 6.5 Bun instead of Node for pi

A full turn with four tool calls, the lifecycle and user extensions passed under Bun 1.5.0, on macOS and Linux arm64 [M].

| 6 rotated runs, macOS | Node | Bun | Bun, one executable |
| --- | --- | --- | --- |
| Memory per runtime after a turn | 182 MB | 107 MB | 89 MB |
| Start until ready | 1.2 s | 0.96 s | 0.33 s |

- "Node" here is plain Node, not the Electron process pi-gui uses. The saving in the real app is unknown.
- It works with today's TypeScript host too. It is not a reason for or against Rust.
- The single executable needed about five fixes that depend on private parts of pi. Some features failed silently before the fixes, for example code mode and sign-in.
- pi is tested on Node. Its own Bun build gets only a basic check. Each pi and Bun release would need our own test run. A licence clause on Bun's engine (LGPL relinking) also needs a check before shipping.

**Advice:** keep Bun as a later memory improvement. First compare it with pi-gui's real Electron processes and with more sessions per process.

### 6.6 Why the pi memory numbers differ

The sections report 101, 126, 182 and 150 to 210 MB for a pi runtime. They measure different things: 101 MB is pi's library loaded with nothing running, 126 MB is an idle pi process, 182 MB is pi-gui's runtime after a turn counted as macOS "footprint", and 150 to 210 MB is pi-gui's runtime on Linux counted as a fair share of memory (PSS). The running app had 19 Node processes with about 2.1 GB in total and a median of 86 MB each [M]; macOS had probably compressed part of that [A].

## 7. The window

| | Electron + React (today) | Tauri + React | Native Rust (GPUI) |
| --- | --- | --- | --- |
| Effort | none | 10 to 14 pull requests, 2 to 7 days | 32 to 49 pull requests, about 1 to 4 weeks |
| Renderer kept | all | about 95% [A] | none of 43,955 TypeScript and 12,648 CSS lines |
| Tests kept | all | harness rewritten; the logic mostly kept | 241 end-to-end spec files rebuilt |
| Shell size, small test app | 250 MB | 7 MB | 23 MB |
| Memory, small test app, display asleep | 280 MB | 164 MB | 41 MB |
| Extension views | work | the pattern they use works [M]; real views not run | need an embedded web view |
| Typing, scrolling, first paint | not measured | not measured | not measured |
| Main risks | shell size, Electron upgrades | a different browser engine that changes with macOS; Playwright cannot drive it; Node must be shipped | every screen redrawn; toolkit still before 1.0; accessibility unproven |

A fourth small test app, with egui, used 135 MB and 8.5 MB on disk. GPUI is the better native candidate, because its long lists draw only what is visible. The test apps do far less than pi-gui: the real app with no threads used 424 MB and is about 850 to 875 MB on disk [M].

**Leaving Electron saves less space than it seems.** Electron also supplies Node. While pi is JavaScript, another shell must ship Node (148 MB) or Bun.

**Where the lag came from.** pi-gui's own investigation (TASK-281.39) found large copies of the app state sent to the window: about 30 MB in one reply. Window work blocks of a second or more made up 85% of the slow key and hover time. Before the fix there were 142 slow key presses with a median of 1.5 seconds. After it (TASK-281.40, commit `64d05be5`), an automated test on a copy of the user's data had none in 150 [S]. That test had no threads streaming and no real providers. The planned re-measurement in real use was never done (TASK-281, criterion 2). A rewrite that sends state the same way would bring the lag back. Tauri's message passing was not faster than Electron's for large state [M].

**To fill the paint gap** later, the small test apps and the measuring script must be rebuilt, because they lived in this task's temporary folder. The screen must be on and unlocked. The evidence document describes the method. It is not expected to change the advice [A]. A native window that types a few milliseconds faster would not repay the rebuild.

## 8. The host: shared by desktop and server

The host is the part that runs threads and workers: projects, worktrees, orchestration, epic workflows, the merge queue, scheduled tasks, storage and the phone connection. Today it lives in Electron's main process, about 50,000 of 62,576 lines [S].

### 8.1 Two spikes

**Today's host without Electron.** The real store and all it imports (112 files, about 40,500 lines) ran under plain Node on macOS and in a Linux container. It started real pi runtimes, streamed a reply from a local model, and Stop worked [M]. Of the 25 files that import Electron, 11 belong to the desktop only, 6 import only types, and 7 need a replacement: three that start processes, two that store secrets, two that decode images. The last is `main.ts`, which builds host and desktop shell together and must be split.

**A small Rust host.** About 600 lines of Rust drove the same pi runtime on both systems [M]. It skips nearly all host logic.

| Linux | TypeScript host | Rust host |
| --- | --- | --- |
| Memory of the host | 160 to 180 MB | 1 to 2 MB |
| Memory of each pi runtime | 150 to 210 MB | the same |
| Start, idle | 693 ms | 18 ms |
| First streamed word, one thread | 1.68 s | 0.77 s |

These values were read from the console of the container runs: 2 runs per cell for memory, 5 for start. The raw output was not kept.

Most of the difference in first-word time is adding the project, which the Rust spike does not do. The real app's main process was once seen at 958 MB. How much of that Rust would save is not known.

The host's language decides about 30% of total memory with one thread, and about 9% with ten. This is computed from the Linux measurements, with the same workspace runtime added to the Rust host, which the spike did not start [M, partly A].

### 8.2 The ways to build it

| | Shared TypeScript host now | Rust host now | **Shared now, Rust pieces later** |
| --- | --- | --- | --- |
| Work | 6 to 8 pull requests | 17 to 24 pull requests, about 50,000 to 65,000 lines | the first column, then 1 to 2 per piece |
| Elapsed | 1.5 to 4 days (2 to 5 with phone bridge and packaging) | 9 to 22 days, then a long trial | as the first column |
| Server work can start | after a few days | after the rewrite | after a few days |
| Two hosts at once | never | for the whole rewrite | never |
| Memory saved | none | about 160 to 200 MB per machine | small, per piece |
| Main risk | the file move collides with other work | storage differences can lose user data; the target moves | cost of crossing between TypeScript and Rust on busy paths |

**The case against this advice.** If a Rust host is the goal anyway, waiting makes the port larger, because the TypeScript host keeps growing. Moving it in pieces also adds a crossing between languages for each piece. And the memory saving was measured on an almost empty host: the real one was seen at 958 MB, so Rust might save much more than 200 MB. The advice accepts this because the server is needed now and the gain measured so far is small. The limits in step 5 of section 12 decide when to look again, so that "later" does not quietly become "never".

**Recommended: the third column.** In the last 30 days the host had 45,712 lines added and 10,760 removed, in 945 commits [S]. A Rust host would chase that, or freeze it. The server would wait for all of it, because it needs orchestration, the lifecycle, scheduled tasks and the phone connection. Node stays on the server either way while pi runs there.

The user's wish was "a shared rust component reusable by the desktop app". The shared part is delivered first. The Rust part follows where it pays. The protocol, the encryption and the phone connection are already Rust. The phone bridge builds on Linux and passes the 65 tests of the bridge and protocol crates there [M]. Its macOS-only limit is a scope decision, not a technical one.

**Needed on the server:** a folder for secrets that only the host's user can read, instead of the keychain; systemd and launchd service files; a clean environment at start; and clean-up of all child processes on Linux (TASK-401).

**Check first: TASK-566.** In 24 of 27 scripted runs on macOS, a new thread lost its first message with no error. Runs from a shell and on Linux passed. The cause is unknown. It may be the test's stand-ins or a real bug. TASK-563.1 should find out before it trusts headless tests.

## 9. Every capability, and what would be lost

All 153 specs in `openspec/specs` (the task text says 43) and 30 current features without a spec were placed one by one. The full map is in the appendix.

| | Carries over | Port | Redesign | Degraded | Lost | No longer needed |
| --- | --- | --- | --- | --- | --- | --- |
| Shape A, 153 specs | 53 | 91 | 7 | 0 | 0 | 2 |
| Shape B, 153 specs | 8 | 107 | 30 | 2 | 0 | 6 |
| Shape A, 30 features without a spec | 8 | 20 | 2 | 0 | 0 | 0 |
| Shape B, 30 features without a spec | 0 | 16 | 10 | 1 | 3 | 0 |

- **The recommended path loses and degrades nothing**, because the window and pi stay as they are.
- **Shape A loses nothing.** Its highest risk is the change of browser engine: window behaviour and the end-to-end tests were proven on Chromium, and the shell uses WebKit. A Rust host that keeps the Electron window avoids this risk.
- **Shape B loses three things:** extension views in the desktop, the user's pi extensions and packages, and the threads and settings shared with pi in the terminal.
- **Shape B degrades three:** the file editor, diagrams in the transcript, and recovery when the window crashes.

## 10. Performance claims at a glance

| Claim | Status |
| --- | --- |
| A Rust host uses 1 to 2 MB against 160 to 180 MB | [M] on Linux, for a host that does far less |
| pi runtimes, not the host, use most memory with many threads | [M] up to 10 threads |
| 50 pi sessions fit in one Node process with 212 MB | [M] plain pi, fake model, no pi-gui extensions |
| Rust agents use 25 to 83 MB for one session | [M] for small agents |
| Bun cuts a runtime's memory by about 41 to 51% | [M] against plain Node, not Electron |
| A native window uses less memory than Electron | [M] for small test apps with the display asleep |
| A native window feels faster | [A] not measured |
| A Rust agent makes turns faster | [A] unlikely: turns wait on the network |

## 11. Can the lifecycle become a moddable core?

**Partly. Make the task tracker and the code host replaceable. Keep the rest as the product's fixed opinion.**

| Candidate | Verdict | Why |
| --- | --- | --- |
| Task tracker (Backlog.md) | **Replaceable, build first** | GitHub Issues, Jira and Linear are real alternatives |
| Code host, pull requests, CI (GitHub) | **Replaceable, second adapter only on demand** | GitLab is plausible; nobody has asked |
| Change contract (OpenSpec) | Fixed | "Every scenario has a command that proves it" is the core of the gates |
| Stages and gates | Fixed | They are the product, and they reach into the host, the window and the phone |
| Roles and prompts | Fixed set; model and effort per role become settings (TASK-181) | No need found for other roles |
| Orchestration | Fixed | Where workers run is a host question, not a lifecycle one |
| Edit guards, notifications, questions | Fixed | Safety rules have one correct version |

**How users configure it.** They pick the tracker per project, the model and effort per role, and who decides ("Ask me" or "Lead decides"). They can skip local tests per task, or use a Freeform thread without the lifecycle. They do not define their own stages. Jira shows where that leads: it needs an administrator and gives up the shared process.

**The interface, in short.** Each contract is a set of versioned messages, not a TypeScript class, so it survives a later move to Rust.

- **`tracker/1`**
  - *Data:* an item has an ID, title, status (to do, in progress, done, dropped), the tracker's own status word, description, acceptance criteria, parent, dependencies, order, labels and link.
  - *Operations:* initialize, detect, set up, list, get, create, update, search, watch.
  - *Event:* changed.
  - *Capabilities:* an adapter says what it lacks, for example "cannot change a parent", and the app then degrades in a known way.
  - *Agent tools:* pi-gui owns them (`task_list`, `task_view`, `task_create`, `task_edit`, `task_search`). They keep the same names for every tracker, so prompts do not change.
- **`codehost/1`**
  - *Operations:* detect, find the pull request of a branch, read required checks, read the base commit, merge at an exact commit, set draft.
  - *Agent tools:* none at first.

**How a plugin declares a contract.** GitHub Issues as the example:

```json
{
  "id": "github-issues",
  "displayName": "GitHub Issues",
  "version": "0.1.0",
  "implements": { "tracker": "1" },
  "requires": { "commands": ["gh"], "signIn": "github" },
  "contributes": { "guide": "./guide.md", "skills": [], "mcpServers": [] },
  "entry": { "kind": "process", "command": ["node", "./dist/server.js"], "protocol": "pi-gui-contract/1" }
}
```

It maps sub-issues to subtasks, "blocked by" to dependencies, and checkboxes in the text to acceptance criteria. GitHub has no "in progress" state, so the user picks a label once.

**One product identity.** An adapter supplies data and actions. It never adds stages, cards, screens or tools with new names. Settings says "Task tracker: GitHub Issues", never "extension".

**Prior art.** Copied: VS Code's manifest that the app reads without running code; Backstage's narrow extension points; Terraform's versioned protocol with adapters in their own process; capability negotiation from LSP and MCP. Avoided: VS Code's very wide surface, and Jira's user-built workflows.

**When.** Build the tracker interface now, in TypeScript, before and independently of any Rust work. There is a real need: Backlog.md 2.0 removed the MCP server that pi-gui uses, so pi-gui is stuck on 1.57.4 (**TASK-564**). Put the code host behind an internal interface together with the server work. Do not build a general plugin system now (about 20 to 40 days). The lifecycle got 429 commits in 26 days, so a public interface would freeze it too early.

| Step | Effort |
| --- | --- |
| Tracker interface with Backlog.md behind it | 3 to 6 days |
| GitHub Issues adapter | 4 to 8 more |
| Code host interface, GitHub only | 4 to 8 |

## 12. Migration path

| Step | What | Epic | Go on when |
| --- | --- | --- | --- |
| 0 | Find the cause of the lost first message (TASK-566) | 563 | The headless test passes on macOS and Linux every time |
| 1 | **First pull request:** a host package that imports no Electron, with `HostPlatform` for starting processes, storing secrets, reading image sizes, opening links and finding folders. Move `runtime/` and `application/` into it. Mostly file moves, in a short pause for other host changes. | 563 | The desktop's core tests pass on the moved host |
| 2 | Split `main.ts` into host and desktop shell. In parallel, build the Node version of `HostPlatform`. | 563 | The same tests pass |
| 3 | Headless start command with focused tests: send, stream, Stop, restart. Phone bridge on Linux in parallel. | 563 | Threads run on Linux and on a Mac with no window |
| 4 | Use the desktop on the shared host for 2 to 3 days. Go on with the rest of TASK-563. | 563 | No regressions |
| 5 | Move one piece at a time to Rust, behind the host's interface | 442 | The piece cuts host memory by at least 200 MB after a day of real use, or removes a stall of 500 ms or more in the host. Measured before and after on the same machine. Both limits are proposals [A]. |

**Candidates for step 5**, in the order to consider them: process supervision, then storage of the catalog and threads, then the runtime protocol. The runtime protocol must first become plain JSON, because today it relies on a Node feature that Rust and Bun do not share. If no piece shows a gain, stop. The shared host is complete without step 5.

**Independent of this path:** the tracker interface (TASK-564), the Claude sign-in decision (TASK-470.20), ChatGPT plan billing (TASK-470.14), replacing the word "pi" in the UI, and drawing diagrams with the shared Rust renderer (TASK-442.2).

## 13. Corrections to the task text

- `openspec/specs` holds 153 specs, not 43.
- Epic workflows, the merge queue, worker creation and card routing live in the host, not in `plugins/lifecycle`.
- Claude plans go through the bridge **and** through pi's built-in sign-in today, not only the bridge.
- `bin/check-specs.mjs` is now `bin/check.mjs`. `docs/architecture.md` still names pi 0.87.1; pi-gui ships 1.12.0.

## Appendix: the full map

Written by the spec-map section and checked by script: all 153 spec folders appear once. "A" and "B" are the shapes from section 4. Corrections by the study lead:

- **Extension views in a system web view** are called untested below. The window section's Tauri test app later ran the pattern they use (sandboxed frame on a custom scheme, content policy, message port), and it passed. Real extension views were not run.
- **Playwright files:** the text below says that all 507 drive Electron. About 279 of them drive the app. The other 228 are unit tests.
- **Node size:** called an open number below. The window section measured it: 148 MB (141 MiB).

### Definitions

**Shape A: Rust host and shell, React window kept, pi kept in Node.** The Rust host replaces Electron main: IPC routing, the owners (conversation, workspace, orchestration, scheduled tasks, workflows, merge queue, turn gate, pauses), persistence, the runtime router, the MCP hub, the phone bridge and the platform adapters. A Rust shell (Tauri or wry) shows the existing React renderer in the system webview. A shim maps `window.piApp` onto the shell's IPC. pi, `pi-sdk-driver`, the lifecycle plugin and the app's built-in pi extensions keep running in Node runtime processes. These are the extensions in `apps/desktop/electron/extensions` and `runtime-builtins.ts`, such as the thread tools, the scheduled-task tools, the workflow tools and the git force guard. The host talks to them over the existing versioned protocol in `packages/pi-sdk-driver/src/process`.

**Shape B: everything in Rust.** A native Rust UI and an own Rust agent core with providers, tools, sessions, MCP client, skills and the lifecycle. No Node and no pi.

**Where it lives today:** H host (Electron main, including its utility processes); R renderer (React); PI pi runtime process (pi, `pi-sdk-driver` and the app's built-in pi extensions); PL lifecycle plugin (a pi extension plus prompts); C shared Rust client core (WebAssembly in the window, native on the phone); PH iOS app and phone core; RL relay (Cloudflare Worker); B build, CI, tests and repository rules.

**Verdicts:**

- *carries over*: the code that provides it today keeps working unchanged in that shape.
- *port*: the same behaviour, written again in the new stack. In shape A this nearly always means "the host part moves to Rust". The renderer and plugin parts stay as they are.
- *redesign*: the behaviour or the spec must be re-thought, because it rests on a mechanism the shape removes (pi, Electron, Node, a renderer process).
- *degraded*: the user gets less, or the same only after significant extra work that is not yet proven.
- *lost*: the feature does not exist in that shape without building a new system.
- *obsolete*: I added this sixth verdict, which the brief did not list. It is for specs that guard against a problem that only today's stack has, such as Electron install bugs, structured-clone state copies or synchronous IPC. Calling these "lost" would overstate the loss.

A verdict judges the user-visible behaviour, not the effort. A "port" can be large. For example, `user-questions` in shape B means rebuilding cards with markdown, outlines and word-level text changes natively.


### The map, by area

Columns: what the spec gives the user; where it lives today; how a Rust product provides it in shape A and shape B; the verdict in A and in B. Codes are explained under Definitions.

#### Task lifecycle (stages, gates, roles) (26 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `backlog-task-close` | Done also closes the linked backlog task | PL | A: lifecycle stays a pi extension. B: lifecycle module of the Rust core calls the backlog adapter. | carries over | port |
| `backlog-task-link` | Backlog task ID in task and worker thread titles | PL, R | A: unchanged. B: core keeps the link; native sidebar shows it. | carries over | port |
| `build-gate` | PR marked ready only when every check passes again and all is pushed | PL | A: unchanged. B: gate code ported to Rust; runs check commands and gh. | carries over | port |
| `bundled-lifecycle` | Lifecycle and OpenSpec skills ship built in, one switch | PL, PI, H, B | A: still loaded into pi as a built-in, host ports the switch. B: lifecycle is core code; the requirement that it also works as a standalone pi package is lost. | port | redesign |
| `check-waiver` | User can waive local checks on a card | PL | A: unchanged. B: port. | carries over | port |
| `contract-amendments` | Lead changes an approved contract during review | PL, R | A: unchanged. B: port; card UI rebuilt natively. | carries over | port |
| `design-gate` | Design approval card with specs, checks and change marks | PL, R | A: unchanged (runs openspec, a Node CLI). B: needs openspec validate/diff in Rust or a shipped Node; rich tabbed card rebuilt natively. | carries over | redesign |
| `edit-guard` | No code edits before design approval; per-role edit rules | PL | A: unchanged (pi tool_call hook). B: own core needs a tool-call interception hook; port. | carries over | port |
| `gate-runs` | Gate progress, Stop, process-group kill, time limits | PL, R | A: unchanged. B: port. | carries over | port |
| `git-force-guard` | Asks the user before a forced git add or push | PI (app built-in extension) | A: built-in extension stays TS in the pi process. B: core tool hook. | carries over | port |
| `lead-decisions` | Ask me / Lead decides per decision type, with Settings and pins | PL, H, R | A: plugin unchanged, host settings and pins ported to Rust. B: port. | port | port |
| `lifecycle-setup` | Offers and runs OpenSpec setup in a project | PL | A: unchanged. B: openspec init is Node; port init or ship Node. | carries over | redesign |
| `project-bootstrap` | New project gets a bootstrap agent with hidden instructions | H, PL, B | A: host ported, prompts kept. B: port. | port | port |
| `push-guard` | No push to a branch whose PR is finished | PL | A: unchanged. B: port (core bash-tool hook + gh). | carries over | port |
| `review-gate` | Review ends when no blocking finding is open; done means merged | PL | A: unchanged. B: port. | carries over | port |
| `role-instructions` | The role prompts and shared rules | PL (prompt files) | A: unchanged. B: prompt texts carry over as data, tool names and pi wording edited. | carries over | port |
| `role-models` | Model and effort per role; briefs; helper vs worker | PL, H | A: plugin unchanged, host child creation ported. B: port. | port | port |
| `task-archive` | Archiving a finished task archives every thread it started | PL, H | A: host archive ported. B: port. | port | port |
| `task-progress` | Progress facts: stage start, gate tries, check runs | PL, R | A: unchanged. B: port. | carries over | port |
| `task-pull-requests` | App knows every PR of a task and its state | H, PI | A: host gh polling ported; event to extensions kept. B: port. | port | port |
| `task-recap` | Lead summary on merge and Done cards | PL, R | A: unchanged. B: port. | carries over | port |
| `task-stages` | Stage order, thread naming, merge and Done cards | PL, H, R | A: plugin unchanged; merge-queue join and naming in host ported. B: port. | port | port |
| `task-state` | Task state survives restarts; sent as a message | PL | A: unchanged. B: port; the claude-bridge cache requirement depends on the bridge redesign. | carries over | port |
| `task-workers` | At most one worker thread per role | PL, H | A: plugin unchanged, host child records ported. B: port. | port | port |
| `tracked-ignored-files` | No tracked file is gitignored; review log is local | B, PL | Repository rule; carries over in both. | carries over | carries over |
| `worker-model-switch` | Lead switches a worker's model after the user confirms | PL, H | A: host part ported. B: port. | port | port |

#### Epic workflow, merge queue and task supervision (5 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `base-branch-sync` | Topbar chip with ahead/behind of the base branch | H, R | A: host git fetch ported, chip unchanged. B: port. | port | port |
| `epic-workflow` | Runs a backlog epic as parallel task leads with a board | H (workflows), PI tools, R | A: scheduler and store ported to Rust; tools stay TS in pi; board unchanged. B: port all, board rebuilt natively. | port | port |
| `merge-queue` | Local merge queue per repo and base branch | H, PL, R | A: port. B: port. | port | port |
| `silence-watch` | Notices silent work and tells the lead, then the user | H | Port in both. | port | port |
| `sub-thread-cards` | Cards from sub-threads go to the entry point's agent | H, PL | A: port host routing. B: port. | port | port |

#### Threads that run threads (orchestration) (14 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `child-completion-notice` | Parent always learns when a child's run ends | H | Port in both; B needs the steer semantics in the own core. | port | port |
| `child-restart-status` | Child keeps its started state across restarts | H | Port in both. | port | port |
| `child-thread-control` | Parent can stop, message or archive its children | H, PI tools | A: host ported, tools stay TS. B: port. | port | port |
| `child-thread-identity` | Extensions know a thread's parent | PI | A: unchanged. B: core passes parent to its own modules; no pi extensions. | carries over | redesign |
| `main-state-copies` | Main shares child lists in state copies (memory) | H | A: Rust host has its own state model; fix not needed as written. B: same. | obsolete | obsolete |
| `same-project-threads` | Thread tools reach sibling worktrees of the project | H, PI tools | A: host ported. B: port. | port | port |
| `scheduled-tasks` | Schedules can always be turned off and hit the right thread | H, PI tools | A: scheduled-task owner ported, tools stay TS. B: port. | port | port |
| `start-thread-tool` | Agent starts an independent thread in a new worktree | H, PI tools | A: host ported. B: port. | port | port |
| `thread-archive` | Archiving stops all work in a thread | H | Port in both. | port | port |
| `thread-message-rows` | Messages from other threads show as collapsed rows | R, H | A: renderer unchanged, host part ported. B: native UI. | port | port |
| `thread-messages` | send_message_to_thread delivery and return rules | H, PI | A: host ported; pi steer kept. B: own core must offer steer and custom messages. | port | redesign |
| `thread-pause` | Pause and resume a thread tree, also across restarts | H, PI (compat seam) | A: host ported, pi step-end seam kept. B: own core ends a run at a step boundary natively. | port | redesign |
| `thread-process` | Lifecycle or Freeform per thread | H, R, PI flags, PH | A: port host; pi- flags kept. B: core setting, no pi flags. | port | port |
| `thread-stop` | Stop on a top-level thread stops its whole tree | H, R, PH | Port in both. | port | port |

#### Backlog (5 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `backlog-setup` | Any project can get a backlog on request | PL, H | A: unchanged / host ported. B: port. | port | port |
| `backlog-viewer` | Read-only Backlog view with list, board, detail | R, H (backlog CLI JSON) | A: renderer unchanged, host watcher ported. B: native list, board and markdown detail. | port | port |
| `bundled-cli-tools` | App ships pinned openspec and backlog | H, B | A: backlog (Bun binary) kept; openspec needs a shipped Node instead of Electron-as-Node. B: openspec needs a Rust port or a shipped Node. | redesign | redesign |
| `project-backlog` | This repo's backlog uses one branch, no hooks | B (backlog config) | Configuration of the bundled Backlog.md; carries over. | carries over | carries over |
| `sidebar-backlog-task` | Backlog ID shown under thread title, opens the task | R | A: unchanged. B: native. | carries over | port |

#### Bundled MCP servers, skills, CLI tools and the Claude bridge (5 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `bundled-claude-bridge` | Claude plan models through the installed Claude Code | PI (pi-claude-bridge + Claude Agent SDK, TS) | A: unchanged in pi. B: rewrite against Claude Code's stream-json CLI protocol, incl. in-turn tool loading; terms checked by another helper. | carries over | redesign |
| `bundled-mcp-servers` | Vercel, Cloudflare, OpenRouter, Chrome DevTools in every thread | PI (pi-mcp), H, R | A: unchanged in pi; chrome-devtools-mcp needs a shipped Node. B: Rust MCP client with OAuth; chrome-devtools-mcp is Node, so ship Node or replace it. | port | redesign |
| `bundled-skills` | Datadog dd-* skills from the installed pup | H, PI | A: host runs pup, pi loads skills. B: core loads SKILL.md files itself. | port | port |
| `mcp-sign-in` | MCP status, sign-in and cards in threads | PI (pi-mcp), H, R | A: pi MCP kept, host and UI ported. B: own MCP client and OAuth; sharing mcp-auth.json with the pi CLI is dropped. | port | redesign |
| `shared-mcp-servers` | Local MCP servers run once per scope via a hub | H (hub utility process) | A: hub ported to a Rust process or task. B: same. | port | port |

#### Models, billing and plan limits (9 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `model-picker` | Anthropic/OpenAI models by maker and billing type | R, H, PI | A: host ported, pi model registry kept. B: own model registry. | port | redesign |
| `plan-billing-proof` | Offline proof that headers decide billing | B (scripts) | A: unchanged. B: port the classifier to Rust tests. | carries over | port |
| `plan-limit-estimate` | Estimate when the plan limit runs out | H, R | A: port host part. B: port. | port | port |
| `plan-limit-readings` | Limit readings from every response | PI, H | A: port host part. B: own provider layer. | port | redesign |
| `provider-api-keys` | API keys in secure storage, set in Settings | H (safeStorage) | A and B: OS keychain via a Rust crate; port. | port | port |
| `provider-limit-status` | One limit strip for the app and the phone | H, R, PH | Port in both. | port | port |
| `response-billing` | Billing type of the latest response, SSE transport | PI | A: unchanged. B: own provider clients read the headers. | carries over | redesign |
| `thread-billing` | Each thread uses only its billing type's credential | PI, H | A: unchanged in pi plus host. B: own provider layer must reproduce it. | port | redesign |
| `usage-warning` | Plan vs paid extra usage on every response | PL (usage-warning extension), R | A: unchanged. B: own provider layer. | carries over | redesign |

#### Agent runtime, processes and machine limits (18 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `composer-shell-commands` | ! and !! shell commands from the composer | PI, H, R | A: pi user_bash kept. B: own core runs shell commands; extension hook dropped. | port | redesign |
| `disk-space-pause` | Pause turns when the disk is almost full | H, R, PH | Port in both. | port | port |
| `failure-summary` | Plain summary above a failed setup step's raw error | H, R, PH | A: port host part. B: port. | port | port |
| `load-pause` | Hold low-priority starts under high load | H | Port in both. | port | port |
| `message-ids` | One id per user message across queue and transcript | PI, H, C | A: driver unchanged, host ported. B: own session format stores the id. | port | redesign |
| `new-thread-prompt-refine` | Refine a new-thread draft with a cheap model | PI (driver), R | A: unchanged. B: port. | carries over | port |
| `process-containment` | No child process outlives the app on macOS | H, native helper | Port in both; Linux needs its own method. | port | port |
| `run-end` | A finished thread shows finished and stays so | H, R | Port in both. | port | port |
| `runtime-processes` | pi runs outside main, one process per thread family | H, PI | A: Rust host spawns Node runtime processes (no Electron utility process). B: no pi; own core runs agents as tasks or worker processes. | redesign | redesign |
| `runtime-recovery` | A crashed runtime affects only its family | H | A: port. B: the problem changes (no Node runtime); keep crash isolation for tools and extensions. | port | redesign |
| `runtime-status` | Window never waits for pi; shows Starting pi / pi is busy | H, R | A: port. B: redesign; strings that name pi must go (one identity). | port | redesign |
| `session-update-events` | No-op streaming updates send nothing | PI (driver) | A: unchanged. B: own core event stream. | carries over | redesign |
| `startup-loading` | Thread list from saved catalog; lazy runtimes | H | A: port. B: port; no pi session scan. | port | port |
| `task-disk-space` | Disk space of open tasks in Settings | H | Port in both. | port | port |
| `thread-activity-line` | Model-free and small-model activity line | PI, H, R | A: port host part. B: port. | port | port |
| `thread-auto-title` | Generated thread titles with fallback models | PI (driver), H | A: unchanged. B: own small-model call. | carries over | port |
| `thread-setup` | A started thread opens at once and shows setup steps | H, PI | A: port. B: port. | port | port |
| `turn-slots` | Limit concurrent agent turns, visible waits | H (turn gate) | Port in both. | port | port |

#### Composer, transcript and new thread (17 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `clipboard-image-paste` | Paste a clipboard image once | R, H (Electron clipboard) | A: Tauri clipboard plugin; port host side. B: native clipboard. | port | port |
| `composer-send` | Queueing, failed sends, double-click safety | R, C, H | A: renderer and core unchanged, host ported. B: native composer over the shared core. | port | port |
| `composer-window-errors` | Composer errors stay with their window and thread | R | A: unchanged. B: native. | carries over | port |
| `desktop-new-project` | New project form creates repo and starts a thread | R, H | Port in both. | port | port |
| `inline-images` | Local images in markdown show inline | H (custom scheme), R | A: custom URI scheme in the webview; port. B: native image view. | port | port |
| `new-thread-environment` | Local vs Worktree default for new threads | H, R | Port in both. | port | port |
| `new-thread-notice-slot` | New thread composer does not jump | R | A: unchanged (string names pi). B: native. | carries over | port |
| `new-thread-project-picker` | Choose or add a project from New thread | R, H | A: port host dialog. B: native. | port | port |
| `scroll-anchoring` | Shared core decides scroll position | C, R, PH | A: unchanged. B: core reused natively; native timeline follows it. | carries over | port |
| `thread-branch-switch` | Session tree branch switch is saved and shown | PI, H, PH | A: pi tree kept. B: own session tree format. | port | redesign |
| `thread-cache` | Recently viewed threads open at once | C, R | A: unchanged. B: core reused natively. | carries over | port |
| `thread-intent` | Intent tab first in the side panel | R, H | A: port host part. B: native. | port | port |
| `tool-progress` | Tool card shows latest progress line | R, PI | A: unchanged. B: native + own core. | carries over | port |
| `transcript-diagrams` | Mermaid diagrams in messages | R (mermaid.js) | A: unchanged. B: merman in pi-remote-core already renders Mermaid in Rust; parity with mermaid.js not verified. | carries over | degraded |
| `transcript-event-boxes` | Colour-coded collapsible event boxes | R | A: unchanged. B: native. | carries over | port |
| `turn-changes` | Turn changes read without blocking main | H | A: port (Rust async git). B: same. | port | port |
| `user-questions` | Question cards, tabs, outlines, text changes, records | PL, H, R | A: host ported, cards unchanged. B: large native rebuild (markdown, outlines, word diffs, two panes). | port | port |

#### Sidebar, navigation, projects and worktrees (20 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `collapsed-folder-activity` | Collapsed folder shows activity | R | A: unchanged. B: native. | carries over | port |
| `desktop-notifications` | Which events notify, on the Mac and the phone | H, PL, PH | Port in both (Rust notification crate + phone push). | port | port |
| `layout-toggles` | Sidebar and folder toggles react at once | R, H | A: unchanged / host ported. B: native. | port | port |
| `project-runs` | Run package.json/Makefile scripts from the sidebar | H, R, PH | A: host owns runs (port). B: port, native output view with ANSI colours. | port | port |
| `sidebar-archive-confirm` | Confirm archiving an unfinished thread | R | A: unchanged. B: native. | carries over | port |
| `sidebar-child-activity` | Parent rows roll up child state and marks | R, C, H | A: unchanged / host ported. B: native. | port | port |
| `sidebar-model-mark` | Vendor logo on child rows | R | A: unchanged. B: native (SVG logos). | carries over | port |
| `sidebar-nav` | Sidebar top nav: New thread, Scheduled, Settings | R | A: unchanged. B: native. | carries over | port |
| `sidebar-quick-answers` | Answer simple cards from the sidebar | R, H | A: unchanged / host ported. B: native. | port | port |
| `sidebar-stage-badge` | Stage badge before the title, legible in every theme | R | A: unchanged. B: native theme system. | carries over | port |
| `sidebar-task-progress` | Short task progress on lead rows | R, PL | A: unchanged. B: native. | carries over | port |
| `sidebar-thread-hierarchy` | Fixed columns for levels, collapsed parents | R | A: unchanged. B: native. | carries over | port |
| `startup-problems` | Startup problems as one sidebar entry | R, H | A: port host part. B: native. | port | port |
| `startup-thread-selection` | Startup never reopens an archived thread | H | Port in both. | port | port |
| `task-summary` | Topbar task summary card | R, H | A: port host part. B: native. | port | port |
| `thread-selection` | Thread click shows at once while main owns selection | R, C, H | A: renderer unchanged; host ported. B: in-process UI; the async-main problem shrinks but headless clients still need it. | port | redesign |
| `view-switching` | View switches show at once | R, H | A: unchanged / host ported. B: native. | port | redesign |
| `workspace-icon` | Project icon found from the project's own files | H (nativeImage decoder), R | A: Rust image crate replaces nativeImage (spec names Electron's decoder). B: same. | port | port |
| `worktree-cleanup` | Worktrees tracked and removed with their owner | H | Port in both. | port | port |
| `worktree-removal` | Remove app worktrees, including orphans | H | Port in both; the .asar deletion rule becomes plain deletion. | port | port |

#### Responsiveness, state plumbing and diagnostics (15 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `action-feedback` | Every action gives instant feedback and inline errors | R, H | A: renderer unchanged; host actionError scope ported (task-local). B: native rebuild of every pending/optimistic/error state. | port | port |
| `action-queue` | Slow work leaves the app-wide action queue | H | A: port; Rust async host may not need the queue. B: same. | port | port |
| `app-quit` | Quit within 5 s; no Chromium DIPS database | H | A and B: port the 5 s budget; the DIPS rule is Chromium-only. | port | port |
| `lag-probe` | Built-in lag recorder and report | H, R | A: main part rewritten with Rust tracing; renderer part kept. B: rewrite. | redesign | redesign |
| `lag-workload` | Repeatable lag workload through the window | B (Playwright), R | A: Playwright cannot drive WKWebView; needs WebDriver (wdio tauri service on macOS) or a Chromium shell. B: new UI driver. | redesign | redesign |
| `render-scope` | Only changed rows re-render | R | A: unchanged. B: native UI must meet the same bar. | carries over | redesign |
| `renderer-crash-recovery` | Main reloads a crashed window | H | A: needs a webview-crash hook in the shell (assumption: available in wry/Tauri, not verified). B: no separate renderer process; a UI fault ends the app. | redesign | degraded |
| `renderer-ipc` | No synchronous IPC; state changes through the action helper | R | A: unchanged (webview IPC is async). B: no IPC boundary. | carries over | obsolete |
| `renderer-memory` | Repeated actions do not keep old states alive | R | A: unchanged. B: native UI has its own memory model. | carries over | obsolete |
| `shared-client-core` | One Rust client core for window (wasm) and phone | C (Rust), R, PH | A: unchanged. B: core runs natively instead of as wasm; small port. | carries over | port |
| `slow-main-test-hook` | Tests can slow or fail main's handlers | B, H | A and B: needs a test-only hook in the Rust host (cfg feature), not Electron main injection. | redesign | redesign |
| `state-pushes` | Batched, diffed state pushes to each window | H, R | A: port host side. B: in-process UI subscribes; headless clients still need diffs. | port | redesign |
| `streaming-cost` | Benchmarks for streaming render cost | B, C, PH, R | A: unchanged. B: new native benchmark. | carries over | port |
| `ui-state-persistence` | Coalesced, validated UI state and child saves | H | Port in both. | port | port |
| `window-state-payload` | Window gets no child records, shared parts once | H | A: port (serialization shape). B: not needed in process. | port | obsolete |

#### Phone, relay and remote access (11 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `desktop-phone-pairing` | Pair, confirm and revoke the phone | H, R | A: port host, UI unchanged. B: port. | port | port |
| `desktop-remote-api` | Phone projection, commands, transcript paging | H | Port in both; payload types already come from the Rust protocol crate. | port | port |
| `desktop-remote-bridge` | Rust bridge to the relay in a utility process | H, Rust addon | Port in both: host links pi-remote-core directly; no napi, no utility process; keychain instead of safeStorage. | port | port |
| `dogfood-release` | TestFlight upload and stamped desktop build | B | iOS part carries over; desktop stamping redone for the new build. | port | port |
| `ios-app` | iPhone/iPad app to follow and steer threads | PH | Carries over if the host keeps the protocol. | carries over | carries over |
| `relay` | Cloudflare relay with attestation and push | RL | Carries over. | carries over | carries over |
| `remote-client-core` | Phone-side Crux core | PH (Rust) | Carries over. | carries over | carries over |
| `remote-foundation` | Rust workspace, Crux, napi spike, relay spike | B | The napi-in-utility-process proof is no longer needed; rest carries over. | port | port |
| `remote-protocol` | Encrypted envelope and messages, defined in Rust | Rust crate | Carries over. | carries over | carries over |
| `remote-reconnect` | Phone and desktop recover from interruptions | H, PH, RL | A and B: desktop half ported (power resume event from the new shell). | port | port |
| `remote-threat-model` | Every mitigation has a test | B | Carries over; desktop-side tests re-pointed. | carries over | carries over |

#### Build, packaging and repository rules (8 specs)

| Spec | Gives the user | Lives today | How the Rust product provides it | A | B |
|---|---|---|---|---|---|
| `code-guardrails` | Pinned tools, Rust lints, git hooks | B | Carries over; grows to cover the host crates. | carries over | carries over |
| `desktop-test-model` | Desktop tests get a usable default model | B, PI | A: test setup re-pointed at the new host; pi model list kept. B: own model registry and new UI tests. | port | redesign |
| `electron-install` | Electron install works on every Node | B | Not needed without Electron. | obsolete | obsolete |
| `fork-ci` | Fork CI on every change to jk | B | Workflows change content, rule stays. | port | port |
| `packaged-app-dependencies` | Packaged app carries every production dependency | B | A: still needed for the Node runtime bundle (pi and its node_modules); electron-builder patch part obsolete. B: Cargo builds; obsolete. | redesign | obsolete |
| `repo-checks` | pnpm check passes on the base branch | B | Port: cargo check/clippy/test join; Electron helper rules go. | port | port |
| `test-dock-icon` | Background tests show no Dock icon | B, H | Port in both (activation policy in the Rust shell). | port | port |
| `ui-app-name` | No app name in user-visible text, guarded | B, R, PH | A: unchanged guard. B: guard re-pointed at native UI strings. | carries over | port |

### Current features that no spec covers

Found by reading the IPC channel list (about 195 `pi-gui:*` channels in `apps/desktop/contracts` and `electron/preload.ts`), the Settings sections (`src/features/settings`), the renderer feature folders, `plugins/lifecycle`, `bundled-mcp-servers.ts`, `pi-addon-extensions.ts`, the application menu in `electron/main.ts`, the README feature list and shortcut table, `apps/ios` and `apps/relay`. A feature counts as covered when a spec has a requirement for its main behaviour. For the iOS app and the relay I found nothing that `ios-app`, `remote-client-core`, `relay` and `desktop-notifications` do not already cover.

| Feature | Gives the user | Lives today | Evidence | How the Rust product provides it | A | B |
|---|---|---|---|---|---|---|
| Agent core: agent loop, built-in tools (read, bash, edit, write), compaction, retries, JSONL session files, provider clients (Anthropic, OpenAI, Codex plan, Google, Mistral, Bedrock) | The agent itself | PI (upstream pi-coding-agent) | `apps/desktop/package.json deps; packages/pi-sdk-driver` | A: pi kept. B: own Rust agent core; nothing in openspec/specs describes it, so parity has no acceptance criteria today. | carries over | redesign |
| Provider OAuth sign-in and sign-out (login-provider, logout-provider) | Plan sign-in from Settings and the model picker | PI (auth storage), H, R | `IPC pi-gui:login-provider; pi-sdk-driver/src/pi-auth-storage.ts` | A: pi kept, host ported. B: own OAuth flows per provider (terms checked elsewhere). | port | redesign |
| Custom OpenAI-compatible endpoints (Ollama, vLLM) and model probing | Any local or own model server | PI (models.json), H, R | `settings-custom-endpoints-section.tsx; custom-provider-store.ts` | A: port host part. B: port into own provider layer. | port | port |
| Default model and thinking level, scoped model patterns, model onboarding notice | Which models pickers show and use by default | H, PI, R | `settings-models-section.tsx; model-scope.ts` | A: port host part. B: port. | port | port |
| Integrated terminal (xterm.js in the window, node-pty in main) | A real terminal beside the thread | H, R | `electron/platform/terminal-service.ts; terminal-panel.tsx` | A: Rust PTY (portable-pty) behind the kept xterm.js. B: native terminal widget (e.g. alacritty_terminal + own renderer). | port | redesign |
| File explorer, file editor pane and Cmd+P open file | Browse and edit files of the checkout | R, H | `features/workbench/file-explorer.tsx, file-editor-pane.tsx` | A: host file calls ported, UI kept. B: native file tree and a native code editor (large). | port | degraded |
| Review tab: Uncommitted, Staged, Unstaged, Branch and Last turn diffs, stage/unstage, reviewed marks, turn checkpoint store | Review every change the agent made | H (git, checkpoint repo), R | `docs/architecture.md (Review and captured turns); diff-panel.tsx; checkpoint-store.ts` | A: port host (git2 or git CLI), UI kept. B: port host and build a native diff viewer. | port | port |
| Workbench layout per task (templates, side panel tabs) | Each task keeps its own tool layout | R, H | `workbench-state.ts; ui-state v19 templates` | A: port host persistence. B: native. | port | port |
| Desktop extension views (Chord): sandboxed iframes, pi-extension:// assets, backends in the pi runtime, examples | Extensions add their own workbench tabs | H, PI, R | `electron/extensions/extension-view-owner.ts; packages/extension-ui; examples/desktop-extensions` | A: custom protocol and iframe in the webview; backends unchanged in pi. B: no webview and no pi extensions; lost unless a webview is embedded. | port | lost |
| User pi extensions and pi packages, extension flags, Settings > Extensions | Install and switch extensions | PI, R, H | `extensions-view.tsx; extension-flags-selector.tsx` | A: kept (shown as pi extensions today). B: pi extensions cannot load; needs an own plugin system. | port | lost |
| User skills (agent dir and .agents/skills), Settings > Skills, skill slash commands | Install and use skills | PI, R | `skills-view.tsx; IPC set-enable-skill-commands` | A: kept. B: core reads SKILL.md (open format); port. | port | port |
| Slash commands (/tree, /mcp, /compact, extension commands) and the composer command menu | Commands typed in the composer | PI, R | `composer-commands.ts` | A: kept. B: own command set; extension commands lost with pi extensions. | carries over | redesign |
| Session tree, fork from any message, rewind (/tree, fork modal) | Fork and rewind threads | PI, H, R | `fork-modal.tsx; tree-modal.tsx; IPC fork-thread, navigate-session-tree` | A: pi tree kept, host ported. B: own session tree. | port | redesign |
| Context meter and compaction notices | See how full the context is | R, PI | `context-meter.tsx` | A: kept. B: own core reports usage. | carries over | redesign |
| Transcript search and transcript annotations (select text, comment, send) | Find and quote parts of a thread | R | `thread-search.tsx; conversation/annotations/` | A: kept. B: native rebuild. | carries over | port |
| @-mention files, drag-and-drop and picked attachments | Reference files and images in a prompt | R, H | `composer-attachments.ts; IPC list-workspace-files, pick-composer-attachments` | A: host ported. B: native. | port | port |
| Command palette (Cmd+K), thread switcher (Ctrl+Tab), Cmd+1..9, Settings > Shortcuts | Everything a keystroke away | R | `features/command-palette; thread-switcher.tsx; settings-shortcuts-section.tsx` | A: kept. B: native. | carries over | port |
| Application menu (File, Edit, View, Window) and multiple windows (New Window) | Native menus and several windows | H | `electron/main.ts (Menu template)` | A: Tauri/muda menus and windows; port. B: port. | port | port |
| Update checker (Check for Updates) | Learn about new releases | H | `electron/platform/update-checker.ts` | Port in both. | port | port |
| Appearance: light/dark, theme presets (Catppuccin, Tokyo Night, ...), window transparency | Themes | R, H (theme manager) | `settings-appearance-section.tsx; platform/theme-manager.ts` | A: CSS kept; vibrancy via the shell. B: native theme system. | port | port |
| Localization: English and Simplified Chinese, language picker | UI in the user's language | R | `src/i18n/messages/en.ts (438 lines), zh-CN.ts (315 lines)` | A: kept. B: port message catalog to a Rust i18n crate. | carries over | port |
| Notification settings and the macOS notification-permission helper binary | Control notifications | H, native helper, R | `settings-notifications-section.tsx; electron-builder.yml extraFiles` | Port in both. | port | port |
| Open in editor or Finder, reveal file, preferred editor, terminal shell setting | Jump to the user's tools | H | `platform/editors; IPC open-workspace-in-editor` | Port in both. | port | port |
| Thread list management: pin, reorder, rename threads and projects, group by time or project, unread marks, remove project | Organise the sidebar | R, H | `IPC set-session-pinned, reorder-*, rename-*, set-thread-grouping, mark-session-read` | A: host ported. B: native. | port | port |
| Scheduled tasks UI and runner: create, edit, delete, interview thread, fire while the app is open | Rerun a prompt on a schedule | H, R, PI tools | `features/scheduled-tasks; electron/scheduled-tasks` | Port in both (the scheduled-tasks spec covers only turning off and thread binding). | port | port |
| Code mode, tool search and pi's MCP add-on as built-ins with switches; code mode always on | Model runs scripts over tools; loads tools on demand | PI | `pi-sdk-driver/src/pi-addon-extensions.ts` | A: kept. B: code mode needs an embedded JavaScript engine (scripts are JavaScript), tool search and MCP ported. | carries over | redesign |
| Extension UI dialogs (select, confirm, input, editor) raised by extensions | Extensions can ask the user | PI, H, R | `app-store.ts isExtensionUiDialogRequest; extension-session-ui.tsx` | A: kept, host ported. B: only for own modules. | port | redesign |
| Shared state with the pi CLI: sessions and settings in ~/.pi/agent, mcp.json and sign-ins shared with pi in the terminal | Desktop and terminal pi see the same things | PI | `i18n en.ts mcp.* strings; extensions-view.tsx` | A: kept (but shows pi to the user). B: lost; the one-identity rule argues for dropping it anyway. | carries over | lost |
| Linux AppImage/deb and Windows builds | Runs on Linux and Windows | B | `electron-builder.yml; README Install` | A: Tauri builds all three, but Linux uses WebKitGTK (different engine). B: depends on the native toolkit's maturity per OS. | redesign | redesign |
| Marketing captures and showcase video that drive the Electron app | Product media | B | `docs/architecture.md (Product and support tooling)` | A: capture scripts re-pointed. B: rebuilt. | redesign | redesign |

### Counts

| Set | Shape | carries over | port | redesign | degraded | lost | obsolete | total |
|---|---|---|---|---|---|---|---|---|
| 153 specs | A | 53 | 91 | 7 | 0 | 0 | 2 | 153 |
| 153 specs | B | 8 | 107 | 30 | 2 | 0 | 6 | 153 |
| 30 uncovered features | A | 8 | 20 | 2 | 0 | 0 | 0 | 30 |
| 30 uncovered features | B | 0 | 16 | 10 | 1 | 3 | 0 | 30 |
| all 183 rows | A | 61 | 111 | 9 | 0 | 0 | 2 | 183 |
| all 183 rows | B | 8 | 123 | 40 | 3 | 3 | 6 | 183 |

The verdict differs between A and B for 65 of 153 specs and 15 of 30 uncovered features.

Specs per area and verdict (A / B):

| Area | Specs | A: carries / port / redesign / other | B: carries / port / redesign / degraded+lost+obsolete |
|---|---|---|---|
| Task lifecycle (stages, gates, roles) | 26 | 17 / 9 / 0 / 0 | 1 / 22 / 3 / 0 |
| Epic workflow, merge queue and task supervision | 5 | 0 / 5 / 0 / 0 | 0 / 5 / 0 / 0 |
| Threads that run threads (orchestration) | 14 | 1 / 12 / 0 / 1 | 0 / 10 / 3 / 1 |
| Backlog | 5 | 2 / 2 / 1 / 0 | 1 / 3 / 1 / 0 |
| Bundled MCP servers, skills, CLI tools and the Claude bridge | 5 | 1 / 4 / 0 / 0 | 0 / 2 / 3 / 0 |
| Models, billing and plan limits | 9 | 3 / 6 / 0 / 0 | 0 / 4 / 5 / 0 |
| Agent runtime, processes and machine limits | 18 | 3 / 14 / 1 / 0 | 0 / 12 / 6 / 0 |
| Composer, transcript and new thread | 17 | 7 / 10 / 0 / 0 | 0 / 15 / 1 / 1 |
| Sidebar, navigation, projects and worktrees | 20 | 7 / 13 / 0 / 0 | 0 / 18 / 2 / 0 |
| Responsiveness, state plumbing and diagnostics | 15 | 5 / 6 / 4 / 0 | 0 / 6 / 5 / 4 |
| Phone, relay and remote access | 11 | 5 / 6 / 0 / 0 | 5 / 6 / 0 / 0 |
| Build, packaging and repository rules | 8 | 2 / 4 / 1 / 1 | 1 / 4 / 1 / 2 |

Rows that are not 'carries over' or 'port' in each shape:

- Shape A, redesign: `bundled-cli-tools`, `runtime-processes`, `renderer-crash-recovery`, `lag-probe`, `lag-workload`, `slow-main-test-hook`, `packaged-app-dependencies`, Linux AppImage/deb and Windows builds, Marketing captures and showcase video that drive the Electron app.
- Shape A, obsolete: `main-state-copies`, `electron-install`.
- Shape B, redesign: `bundled-lifecycle`, `design-gate`, `lifecycle-setup`, `child-thread-identity`, `thread-messages`, `thread-pause`, `bundled-cli-tools`, `bundled-claude-bridge`, `bundled-mcp-servers`, `mcp-sign-in`, `model-picker`, `thread-billing`, `response-billing`, `plan-limit-readings`, `usage-warning`, `runtime-processes`, `runtime-recovery`, `runtime-status`, `session-update-events`, `message-ids`, `composer-shell-commands`, `thread-branch-switch`, `thread-selection`, `view-switching`, `state-pushes`, `render-scope`, `lag-probe`, `lag-workload`, `slow-main-test-hook`, `desktop-test-model`, Agent core, Provider OAuth sign-in and sign-out, Integrated terminal, Slash commands, Session tree, fork from any message, rewind, Context meter and compaction notices, Code mode, tool search and pi's MCP add-on as built-ins with switches; code mode always on, Extension UI dialogs, Linux AppImage/deb and Windows builds, Marketing captures and showcase video that drive the Electron app.
- Shape B, degraded: `transcript-diagrams`, `renderer-crash-recovery`, File explorer, file editor pane and Cmd+P open file.
- Shape B, lost: Desktop extension views, User pi extensions and pi packages, extension flags, Settings > Extensions, Shared state with the pi CLI.
- Shape B, obsolete: `main-state-copies`, `renderer-ipc`, `renderer-memory`, `window-state-payload`, `electron-install`, `packaged-app-dependencies`.

### Where the two shapes differ

The verdicts follow a simple pattern.

- **Lifecycle (26 specs).** In shape A, 17 carry over unchanged, because the plugin keeps running in pi. The other 9 are ports of their host part. In shape B, 22 are ports to a Rust lifecycle module and 3 need a redesign. `design-gate` and `lifecycle-setup` call the Node `openspec` CLI. `bundled-lifecycle` requires the lifecycle to also work as a standalone pi package, and that cannot hold without pi. The prompts in `plugins/lifecycle/prompts` and `roles.json` are data and carry over as files in both shapes. In B their tool names and their pi wording need editing.
- **Host-owned behaviour** (orchestration, epic workflow, merge queue, turn slots, pauses, worktrees, notifications, persistence, phone API). This is a port in both shapes, with the same work. The 62,576 lines in `apps/desktop/electron` are rewritten in Rust either way. This is the common core of both shapes. It is also what a headless server (TASK-563) needs.
- **pi-bound behaviour** (runtime processes, steer and custom messages, session tree, billing headers, MCP client, model registry, the Claude bridge, shell commands, step-end pause). In A it carries over or is a host port. In B it is a redesign, because the own agent core must reproduce what pi does today. 25 specs go from "carries over" or "port" in A to "redesign" in B. 19 of them are pi-bound in this way. 2 depend on the `openspec` CLI (`design-gate`, `lifecycle-setup`). 4 depend on today's split between the window and an asynchronous main process (`thread-selection`, `view-switching`, `state-pushes`, `render-scope`).
- **Renderer-only behaviour** (sidebar, cards, transcript, composer). In A it carries over, subject to the webview risk below. In B it is a native rewrite. 34 specs go from "carries over" in A to "port" in B. 14 of them are lifecycle specs, which only shape B ports. Most of the other 20 are renderer-only.
- **Phone, relay and protocol.** These carry over in both shapes. The desktop end of the phone link (`desktop-remote-bridge`) gets simpler in both, because a Rust host links `pi-remote-core` directly. That removes the napi addon, the separate utility process and `safeStorage`.
- **Electron-specific guards** (`electron-install`, `main-state-copies`, and in B also `renderer-ipc`, `renderer-memory`, `window-state-payload` and `packaged-app-dependencies`) become obsolete.

### Features at most risk

Shape A:

1. **Every renderer behaviour, through the engine change.** Electron runs Chromium. Tauri and wry use WKWebView on macOS and WebKitGTK on Linux. The renderer code carries over, but its proof does not. The 507 Playwright spec files drive Electron. Tauri's docs say tauri-driver supports only Windows and Linux, "as macOS has no WKWebView driver tool available". On macOS a WebdriverIO service with an embedded WebDriver server is needed instead (sourced: https://v2.tauri.app/develop/tests/webdriver/, page updated 2026-11-25, read 2026-12-31). Rendering, IME, scrolling and timing differences between engines are an assumption I did not test. They matter most for `scroll-anchoring`, `render-scope`, `clipboard-image-paste`, the timeline viewport and the Mermaid rendering. A Chromium-based Rust shell (CEF) would avoid the engine change, but it would keep a Chromium in the bundle.
2. **`runtime-processes`, `runtime-recovery`, `runtime-status`.** The Rust host must spawn and supervise Node processes running pi, and it must ship that Node (see "Node at run time"). The versioned runtime protocol already exists, which lowers the risk.
3. **Desktop extension views** (not in a spec). They depend on custom URL schemes, sandboxed opaque-origin iframes, a per-connection CSP and a transferred `MessagePort`. All of this works in Electron today. In WKWebView it is an assumption that I did not test.
4. **`renderer-crash-recovery`.** This needs a webview-process-crash hook in the shell. I did not check that wry or Tauri expose one. This is an assumption.
5. **`lag-probe`, `lag-workload`, `slow-main-test-hook`.** Today these inject into Electron main through Playwright. They need a new design: a test-only feature of the Rust host, plus a new UI driver.

Shape B:

1. **The agent core.** No spec covers it, so "parity with pi" has no acceptance criteria today. The specs that name pi (listed in the next section) would all need rewriting against the new core.
2. **The extension ecosystem.** Desktop extension views, user pi extensions and packages, extension slash commands, extension UI dialogs, the `user_bash` hook in `composer-shell-commands` and `child-thread-identity` are lost or redesigned. Nothing in openspec/specs requires third-party extensibility. But the README sells it ("Turn pi skills and extensions on and off ... give desktop extensions their own workbench tabs").
3. **`bundled-claude-bridge`.** Today it is the TypeScript `pi-claude-bridge` 0.13.4 over the TypeScript Claude Agent SDK. The SDK drives the installed `claude`. In B it must be rewritten against Claude Code's CLI stream protocol, including the requirement that tools loaded in the middle of a turn are callable in that same turn. I did not test this. Whether the plan terms allow it is covered by another part of the report.
4. **Rich native UI.** The heaviest specs are `user-questions` (68 KB, 44 requirements: tabs, outlines, two panes, word-level text changes), `action-feedback` (74 KB, 45 requirements), `design-gate` cards, `backlog-viewer`, the terminal (redesign) and the file editor (degraded until a native code editor exists). Mermaid parity is uncertain. `pi-remote-core` renders Mermaid with `merman`, but I did not compare it with the `mermaid` 12.4.1 the window uses today. That is why `transcript-diagrams` is marked degraded.
5. **Node-only bundled tools.** `chrome-devtools-mcp` and `openspec` are Node programs. The section "Node at run time" has the details.
6. **Code mode.** Its scripts are JavaScript by definition, so B needs an embedded JavaScript engine.
7. **`renderer-crash-recovery`.** With no separate renderer process to reload, a UI fault ends the app. This is degraded unless the UI is put in its own process.

### Specs that name Electron or pi in their requirements

Found by script: SHALL or MUST lines that match the names. File paths alone (for example `apps/desktop/electron/...`) are not counted as naming Electron. They are counted separately.

- **Electron mechanisms (24 specs):** `action-feedback`, `app-quit` (Chromium DIPS), `composer-send`, `desktop-remote-bridge` (utility process, `safeStorage`, `powerMonitor`), `electron-install`, `epic-workflow`, `lag-probe`, `lag-workload`, `layout-toggles`, `packaged-app-dependencies`, `project-runs` ("owned by Electron main"), `provider-api-keys` (`safeStorage`), `remote-foundation` (napi in a utility process), `renderer-ipc` (`sendSync`, preload), `repo-checks`, `runtime-processes` (Electron utility process), `shared-client-core` (preload), `slow-main-test-hook`, `thread-selection`, `ui-app-name` (Electron dialog titles), `view-switching`, `workspace-icon` (Electron's `nativeImage` as the only decoder), `worktree-cleanup` (preload API), `worktree-removal` (`.asar` deletion). Five of these (`action-feedback`, `composer-send`, `layout-toggles`, `thread-selection`, `view-switching`) mention Electron only to forbid its "Error invoking remote method" prefix. That needs a one-word change.
- **pi (35 specs):** `action-feedback`, `bundled-claude-bridge`, `bundled-lifecycle`, `bundled-mcp-servers`, `child-completion-notice`, `composer-send`, `composer-shell-commands`, `desktop-notifications`, `desktop-remote-api`, `desktop-test-model`, `epic-workflow`, `lag-probe`, `lag-workload`, `mcp-sign-in`, `message-ids`, `model-picker`, `new-thread-notice-slot`, `packaged-app-dependencies`, `project-runs`, `response-billing`, `role-models`, `runtime-processes`, `runtime-recovery`, `runtime-status`, `session-update-events`, `shared-mcp-servers`, `start-thread-tool`, `startup-loading`, `task-pull-requests`, `task-state`, `thread-billing`, `thread-messages`, `thread-process`, `thread-setup`, `worktree-cleanup`. Some of these name pi as a hard requirement. `bundled-lifecycle` says "SHALL keep working when it is installed as a pi package". `mcp-sign-in` says "SHALL read MCP server state through the pi it ships with". `packaged-app-dependencies` requires "the exact pi version". `runtime-processes` requires the pi SDK driver in an Electron utility process. `bundled-claude-bridge` requires `pi-claude-bridge`.
- **Source file paths in SHALL text:** 25 specs. A rewrite in another language invalidates these sentences even when the behaviour stays.
- **React:** named in 4 specs (`lag-probe`, `scheduled-tasks`, `scroll-anchoring`, `shared-client-core`).

### Bundled MCP servers, skills and tools: delivery today and in each shape

Measured sizes come from the packaged build at `~/Projects/pi-gui/apps/desktop/release/mac-arm64/pi-gui.app` (version 1.0.1, built 2026-12-31 00:32), read with `du -sk` (read only). The whole app is 873 MB: `app.asar` 422 MB, Electron Framework 253 MB, `Resources/tools` 126 MB, `app.asar.unpacked` 53 MB.

| Item | What it is | Delivered today | Needs Node at run time today | Shape A | Shape B |
|---|---|---|---|---|---|
| Vercel, Cloudflare, OpenRouter MCP | Remote HTTP MCP servers with OAuth | Config entries the driver adds to pi's MCP add-on (`bundled-mcp-servers.ts`), tools deferred to `tool_search`. Sign-ins are stored in `mcp-auth.json` in pi's agent directory. | The servers do not. The client does: pi-mcp in the Node runtime process. | Unchanged, in pi. | Rust MCP client with OAuth and deferred tools. The shared sign-in file with the pi CLI is dropped. |
| Chrome DevTools MCP | npm `chrome-devtools-mcp` 1.15.0 (12.6 MB unpacked, measured) | Unpacked beside `app.asar`. Run by the Electron binary as Node (`ELECTRON_RUN_AS_NODE=1`) through the MCP hub, one copy per thread. Needs an installed Chrome. | Yes. | Needs a shipped Node binary instead of Electron-as-Node. | Ship Node only for this server, or replace it with a Rust CDP-based server. A replacement means re-implementing its tools, which is a likely loss of parity. |
| Backlog.md MCP server and CLI | `backlog.md` 1.57.4, a Bun-compiled native binary (106,745,186 bytes, measured) | `Resources/tools`. Run by the hub per project and by threads through a launcher on PATH. | No. Bun is embedded in the binary. | Unchanged. | Unchanged as an external binary, or replaced by a Rust task-tracker adapter. |
| `openspec` CLI | npm `@fission-ai/openspec` 2.3.0 | `Resources/tools`. Run as Node by the Electron binary, and through a launcher script on PATH for threads. | Yes. | Shipped Node. | Ship Node, or port validate, init and diff to Rust. The OpenSpec skills also tell agents to run `openspec` commands (5 to 13 calls per skill file, counted). |
| OpenSpec skills (7) | Markdown `SKILL.md` files | Copied to `Resources/lifecycle/skills`, loaded with the lifecycle as one built-in. | Not the files. The commands they run do (see above). | Unchanged. | The files carry over. Their commands depend on the `openspec` decision. |
| Datadog `dd-*` skills | Generated by the user's `pup skills install` at each start into user data | Host runs `pup`, pi loads the folder. | No. `pup` is a separate binary the user installs. | Host part ported. | Core loads the folder. |
| Claude bridge | npm `pi-claude-bridge` 0.13.4 over the Claude Agent SDK | Loaded into pi as a built-in by path. Runs the user's installed `claude`. The SDK's native binary is excluded from the package (`electron-builder.yml`). | Yes (pi runtime process). | Unchanged. | Rewrite (see "Features at most risk"). |
| Task lifecycle | TypeScript pi extension, prompts, `roles.json`, skills | Code bundled into the runtime. Prompts, `roles.json` and skills copied to `Resources/lifecycle`. | Yes (pi runtime process). | Unchanged. | Port to Rust. Prompts carry over as data. |
| pi add-ons: MCP, code mode, tool search | Part of `@earendil-works/pi-coding-agent` | Handed to pi as built-ins (`pi-addon-extensions.ts`). | Yes. | Unchanged. | Port. Code mode needs an embedded JavaScript engine. |
| App built-in agent tools (threads, schedules, workflows, git force guard) | TypeScript pi extensions in `apps/desktop/electron/extensions` and `runtime-builtins.ts` | Run in the runtime process and call main through the protocol. | Yes. | The TypeScript side stays. The host handlers move to Rust. | Native tools in the core. |
| Native helpers | `pi-gui-notification-status-helper`, `pi-gui-process-guard` | `Contents/MacOS` (`electron-builder.yml` extraFiles). | No. | Unchanged. | Unchanged. |
| Phone bridge | Rust `pi-remote-node` napi addon | Electron utility process. | Runs inside Electron's Node. | Linked directly into the host. | Linked directly. |

In shape A, the Node runtime that pi, openspec and chrome-devtools-mcp need must be shipped by the app. The Electron binary provides it today. I did not measure the size of a standalone Node binary for this. The Homebrew `node` on this machine links a shared libnode, so its 68 KB executable is not comparable. That cost is an open number.

### Where users can still see building-block names

These are the places where users can see building-block names today. They bear on the one-identity requirement.

- **"pi" in user-visible text** (sourced from files, counted 2026-12-31):
  - Runtime status. The spec requires these strings: "Starting pi..." and "Restarting pi..." (`runtime-status`, `new-thread-notice-slot`), "pi is busy" and "Restart pi" (`runtime-status`, `runtime-recovery`), "pi stopped unexpectedly", "The pi runtime keeps crashing", and the note "Interrupted: the pi runtime stopped unexpectedly". That note is saved into the transcript (`runtime-recovery`, `electron/runtime/runtime-families.ts`). Also "pi is not ready yet. Send the command again once it is." (`app-store-composer.ts`).
  - Composer and empty states: "Ask pi anything, use / for commands and skills" (`new-thread-view.tsx`), "Ask pi to inspect the repo, ..." (`composer-panel.tsx`), "What should pi do when this runs?" and "ask pi to set one up" (scheduled tasks), "pi can also choose this skill on its own" (`skills-view.tsx`).
  - Settings: "Ships with pi; this switch also applies to pi in the terminal" (`extensions-view.tsx`), "pi's global mcp.json", "State is read by pi connecting to each server.", "Shared with pi in the terminal: ... .pi/mcp.json", "Stored in ~/.pi/agent/models.json", "pi picks models from connected providers first.", "Off, pi turns it on when an MCP server needs it." (`src/i18n/messages/en.ts`). The built-in extension descriptions "Lets pi start, read and message other threads" and similar (`runtime-builtins.ts`). The Claude bridge description "A pi-claude-bridge you install yourself replaces it." (`bundled-claude-bridge.ts`).
  - Errors and notifications: "pi session" as a notification title fallback (`thread-notifier.ts`), "the pi CLI" and "another pi instance" in store errors (`describe-store-error.ts`), "pi did not say whether it reconnected." (`mcp-thread-cards.ts`).
- **Files and folders:** `~/.pi/agent` (sessions, settings, `mcp.json`, `mcp-auth.json`, `models.json`) and project `.pi/` folders. Settings shows these paths.
- **Model ids:** the provider `claude-bridge/...` appears in role tables and tool output. `model-picker` already requires the desktop to name models without internal ids.
- **Product name:** the bundle is `pi-gui` (`productName`, `appId com.pi-gui.desktop`, Dock and menu name). The Linux package synopsis is "Codex-style desktop app for the pi coding agent". The iOS app is named "Pi" (`apps/ios/project.yml`). `ui-app-name` keeps "pi-gui" out of UI sentences but does not cover "pi". Naming the product is the owner's choice. The requirement is about building blocks, and here the product name and the building block share the word "pi".
- **Agents:** pi's system prompt tells the model it runs "inside pi", so models may repeat that word to the user. This is an assumption from reading the system prompt. I did not test how often it happens.

**Judgement.** Shape A can meet one identity with text changes. It needs about 30 strings, three spec amendments and dropping or renaming the "shared with pi in the terminal" wording. pi stays hidden under the hood. Shape B meets it by construction, but loses the deliberate sharing with the terminal pi CLI. Today's product does not meet the requirement.

### What I could not find out or did not test

- I built nothing and ran no app, so every behavioural claim about Tauri, wry, WKWebView or native toolkits is an assumption or comes from the cited doc. That includes custom schemes with `MessagePort`, crash hooks, IME and scroll parity.
- I did not compare `merman` with `mermaid` 12.4.1 output, and I did not test that Claude Code's CLI stream protocol supports in-turn tool loading without the Agent SDK.
- I did not measure the size of a standalone Node runtime to ship in shape A.
- I did not read every scenario of the three largest specs word for word (see Method). Placement was not traced line by line in code.
- I give no effort estimate in this section. The sizes in "Method and evidence" are the basis other sections can use: 62.6k host lines that both shapes port, 44k renderer lines that only B rewrites, 15.5k adapter lines plus upstream pi that only B replaces, and 141.6k lines of UI tests that both shapes must re-point (A) or rewrite (B).


### Completeness check

Run by `gen.py` in the scratch folder each time this section is generated: it lists the folders in `openspec/specs` and compares them with the spec names in the table.

- Folders in `openspec/specs`: 153 (each holds a `spec.md`; the only other entry is a `.gitkeep` file).
- Rows in the table: 153, distinct: 153.
- Missing from the table: none. In the table but not a folder: none. Duplicates: none.
