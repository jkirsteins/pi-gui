---
id: doc-6
title: >-
  Several hosts: the phone, the desktop app and servers as one setup. Design
  discussion (2027-01-01)
type: other
created_date: '2027-01-01T18:17:15Z'
---
# Several hosts: the phone, the desktop app and servers as one setup. Design discussion (2027-01-01)

Written 2027-01-01 at commit `e4f5a10d`, as the result of a design discussion with the user. It backs epic TASK-584. **Nothing here is confirmed by the user except the quoted words.** The recommendations are a proposal for the lead that picks the work up.

Revised the same day after the user's follow-up questions (section 1). Sections 3, 4, 5, 7 and 12 changed, and sections 13 and 14 are new.

**Labels.** [S] read in this repository today. [A] assumption or general knowledge, not checked today. No web page was read for this document.

## 1. What the user asked

The user's words (2027-01-01):

- "How could we decentralize the paradigm. I want to be able to work while my home computer is unavailable. Thus there is a backlog task about having a Linux server core cli mode. However let's flesh this out."
- "Could a desktop app pair phone AND pair one or multiple server apps? Then any one could control each other. Could this be a mesh with multiple desktop sessions interconnecting?"
- "Maybe the value could be eg providing environments. Run most of coding on eg Linux server but then use a macOS desktop agent to run iOS simulator tests etc."
- "What could be valuable and what is overkill? What is state of art design principle, and what is convoluted? What alternatives could we explore?"
- "My main criteria is that I can work while at the laptops and while out and about, and sometimes I need the laptop due to its macOS and sometimes I don't. Laptop is frequently overloaded and a server could be better for task parallelization when I don't need macOS. Also I have bursts when I work and in peak hours I could use a powerful server and in off days or off weeks I could scale it down. Consider these constraints."
- "I want the result of our discussion to land as backlog updates, we won't work on it yet."

Follow-up, after reading the first version of this document:

- "Scaling down a host doesn't necessarily have to be triggered from the phone. I was thinking more about how to keep a registered counterparty not lose its connection during a scale down and scale back up. I don't want to keep re registering a host etc. And we have to gracefully be able to remember relevant state on the client or queue messages etc."
- "Also if a phone is a client of macOS and macOS is a client of server, is this control transient? Can the phone control the server?"
- "Ultimately not using a mesh seems like a vague distinction since I can connect server as a client to macOS right? What if we have a mesh but apply some policies on what can do what? Ultimately tho I'm fine keeping it simpler, just wondering about the transitive properties here."
- "Also how would it work if different threads are in different environments? Source transfer via git + agent instructions to push/pull?"

## 2. What exists today [S]

- **One host, one phone.** The host (Electron main) is the source of truth. The phone mirrors it and sends commands (docs/remote-architecture.md, decision 1). A host pairs with exactly one phone, and a phone holds one pairing (TASK-360.29).
- **The relay is small on purpose.** One room per host, opaque encrypted frames, no accounts, no database. A room holds one host socket and one phone socket. It admits only a phone that proves itself with App Attest (apps/relay/README.md).
- **One client core.** The desktop window and the phone run the same Rust client core (TASK-473.17, Done). The window gets its state from main through IPC; the phone gets it through the remote protocol.
- **The remote API is phone-sized.** No diffs, terminal, review panel, settings or extension views. A message holds at most 65519 bytes, and a transcript entry is cut to 8192 bytes.
- **Epic TASK-563 (To Do)** puts the host on a server with no screen, on Linux and macOS. It leaves out: a phone that switches between hosts, the desktop app controlling a server, and adding a project by git URL. With it alone, pairing the phone with the server replaces its desktop pairing.
- **Load.** The load comes from tool child processes (tests, builds, simulators), not from the agents, which mostly wait for the model (TASK-187). A turn cap of 5 per host is on by default.

## 3. Recommendation

**Hosts and clients, joined in the client. A pairing is an explicit grant with a direction and a scope, and grants do not chain. No machine forwards commands for another, and no thread state is shared.**

- A **host** runs threads and owns their state: projects, worktrees, transcripts, sign-ins. A **client** shows a host's state and sends commands. The phone is a client. The desktop app is a host for its own threads and a client of other hosts.
- Every client pairs with several hosts, and every host with several clients. The client puts the hosts side by side in one thread list. That answers "could a desktop app pair phone AND pair one or multiple server apps": yes.
- A pairing is a **grant**: who may command whom, and what. Today there is one scope, full control of a host's threads. "Any one could control each other" becomes: any client controls any host that granted it. Two desktop apps can each grant the other.
- **Grants do not chain** (section 13). A phone that controls the Mac does not control the server through the Mac. It controls the server through its own pairing with the server, over its own link, also while the Mac is off.
- **"A mesh with policies" is the same model** when the policy is "refused unless granted". The first version of this document said "no mesh", which was vague. What the proposal leaves out is not links between machines. It is three mechanisms: commands forwarded through a third machine, thread state copied between hosts, and automatic placement of work.
- **One rule about direction.** Whoever controls a client controls the hosts that granted it. So a grant should point from a machine the user trusts more to one the user trusts less. A cloud server gets no grant over the Mac, except the narrow check scope of TASK-584.5.
- A thread has exactly one host. Hosts share work through git and GitHub only (section 14).
- The user picks the host when starting work, helped by what each host says it offers. Nothing places work automatically.
- The server scales **up and down** (one machine, stopped, resized, started), not **out** (a fleet). What triggers the stop does not matter. What matters is that pairings, threads and waiting messages survive it (section 7).
- macOS work for a task on a Linux host goes through CI first. A check request from host to host is a second scope of grant, and comes only if CI is measured too slow.

## 4. Design principles

These are the patterns that remote editors (VS Code Remote, Zed, JetBrains Gateway), CI runners (GitHub Actions, Buildkite), mesh VPNs (Tailscale) and cloud coding agents share [A].

1. **One writer per thread.** One host owns a thread. Clients hold no state that counts. This is already decision 1 of the remote architecture. It is why no merge logic is needed anywhere.
2. **Direct links, no forwarding.** Every client talks to every host over its own link. No machine passes commands on for another. Then any host can be off without cutting off the others, and revoking a pairing cuts exactly one link.
3. **Grants are directed, scoped and refused by default.** This is how mesh networks with access rules work [A]: every machine has an identity, and a rule says who may do what to whom. Compromise follows grants, so the least trusted machine, a cloud server, holds no grant over the laptop beyond a narrow, named scope.
4. **Git is the only data path between hosts.** Code, branches, pull requests, CI results and the backlog already travel through git and GitHub. A second sync layer would have to solve what git solves.
5. **Work that crosses machines is addressed by commit.** "Run this check at this commit" is the CI model. It needs no shared disk and no file sync.
6. **Labels and a manual choice before a scheduler.** Hosts say what they offer and the user picks, as with runner labels. Automatic placement pays off with many machines and many users, not with two or three machines and one user.
7. **The piece in the middle stays dumb.** The relay forwards encrypted frames and knows nothing. No accounts, no host list, no cloud keys on it.
8. **A host is replaceable.** Its lasting state is small and in one place: a data folder plus git clones. Then stop, resize, move and restore are plain operations.
9. **One host API for every client.** The phone, the desktop window and any later client use the same protocol. Only the transport differs (IPC inside the desktop app, the relay elsewhere). Today there are two: the window's IPC, which is rich, and the phone's remote API, which is a subset. Every feature that exists only in the IPC is a feature a remote client cannot have.

## 5. Each idea, judged

| Idea | Verdict | Why |
| --- | --- | --- |
| The phone holds several hosts | **Valuable, needed first** | Without it the user picks between the laptop and the server at pairing time. Small change: the relay already has one room per host. TASK-584.1 |
| The desktop app as a client of a server | **Valuable** | At the laptop the server's threads must be visible. The shared client core makes phone-level features cheap. Full desktop features on a remote host (diffs, terminal, files) are a large, separate step. TASK-584.2 |
| Several clients on one host | **Needed** | A server needs the phone and the desktop at once. Already filed as TASK-360.29; it becomes a prerequisite |
| Hosts say what they offer, the user picks | **Valuable, small** | Covers "sometimes I need macOS and sometimes I don't" and "the laptop is overloaded". TASK-584.3 |
| A server that is stopped, resized and started | **Valuable** | Covers the bursts. Most of it exists: the pairing is to a key, clients keep their view and their waiting messages, threads pause and continue. Section 7 lists the gaps. TASK-584.4 |
| macOS checks for a task on a Linux host | **Valuable, in two steps** | CI first (no new protocol), a direct check request only if CI is too slow. TASK-584.5 |
| Moving an idle task to another host | Later | Useful when a task started on the server turns out to need the simulator all the time. Possible because the branch is pushed and the transcript is a file. Not filed |
| Pairings as directed, scoped grants ("a mesh with policies") | **The right model, small to build** | One pairing mechanism for every pair of machines. Two scopes are enough: full control, and later "run a check" |
| A lead on one host with workers on another | **Convoluted for now** | Needs messages, child notices and Stop across hosts, which means agents that command another host. Look again only if check requests and moving a task prove too little |
| Hosts that forward commands or share thread state | **Overkill** | Breaks principles 1 and 2. Its gain over "clients see all hosts" is small for one user |
| One machine as the hub that shows every host to the phone | **Rejected** | No machine is always on: the Mac sleeps and the server is stopped. Only joining in the client works when any host is off |
| Automatic placement of threads on a fleet | **Overkill** | Principle 6 |
| A fleet that grows and shrinks by itself | **Overkill** | One resized machine covers the bursts. A fleet needs state outside the machines |
| Accounts or a device group key instead of pairing | **Overkill for now** | Two hosts and three clients are six scans. A paired client that introduces a new one is a cheaper later improvement |
| File and shell tools sent to another machine over SSH | **Convoluted** | Already closed as TASK-28: the edit guard, the gates and the diff panels assume a local worktree |
| Live move of a running turn | **Overkill** | Stop, move, continue is enough |
| A web client | Later | Nearly free after TASK-584.2, since the client core is already WebAssembly. Out of scope in TASK-563 |

## 6. How the user's criteria are met

| Criterion | Met by |
| --- | --- |
| Work while the home computer is unavailable | TASK-563 (the server host) and TASK-584.1 (the phone keeps both) |
| Work at the laptop and out and about | TASK-584.1 (phone) and TASK-584.2 (desktop app as a client of the server) |
| Sometimes macOS is needed | The Mac stays a full host for work that needs the simulator all the time; TASK-584.3 shows which host can do it; TASK-584.5 covers macOS checks of server tasks |
| The laptop is overloaded | TASK-584.3: start work that needs no macOS on the server, where the turn cap can be higher |
| Bursts: strong in peak hours, small or off in quiet weeks | TASK-584.4 |

## 7. A server that is stopped and started again

What triggers the stop does not matter: the user in the provider's console, a schedule at the provider, an idle rule, or a cheap machine that the provider takes back. The design question is what survives, in the user's words "how to keep a registered counterparty not lose its connection during a scale down and scale back up".

**What already holds [S].**

- **A pairing is to a key, not to a machine.** The relay room's id is the hash of the host's relay key, and the host and the client both dial out to the relay (apps/relay/README.md). A new address, a new size or a new machine is the same room, as long as the host's keys and its list of paired devices come back with the data folder.
- **To a client, a stopped host is "desktop offline".** The phone core keeps its last view, marked stale, keeps its socket, and saves waiting messages ("2 messages send when connected."). When the relay reports the host online it runs a new handshake, gets a full snapshot, and does not pair again (openspec/specs/remote-client-core). The desktop client of TASK-584.2 gets the same from the shared core.
- **A stopped host is frozen.** Nothing changes on it while it is off. So the stale view is exact, and a waiting message still fits when it arrives. Message ids make sure pi gets each message at most once (openspec/specs/sent-messages).
- **Threads can stop and continue.** Pause all ends each run at the end of its step. Pause state and queued messages survive a restart and a crash, and Resume all continues from the saved sessions (openspec/specs/thread-pause).

**Gaps.**

1. **The relay forgets a phone it has not seen for 30 days.** The phone's next proof is then refused as "not paired", and the phone ends the pairing (close code 4447, apps/relay/README.md). After a quiet month the user would pair again, although the host still knows the phone. Proposal: the host's device list is the authority and the relay's stored key is a cache. A host renews it for a device it knows, and the phone waits for that instead of ending the pairing. Read from the README, not tried.
2. **A stop signal is not a pause.** Proposal: on a stop signal the host pauses every tree, waits a set time for the current steps, then cuts them off ("Stop now"). At the next start it continues the trees that the stop paused, and leaves alone the ones the user paused.
3. **Clients cannot tell "stopped on purpose" from "lost".** Proposal: before it stops, the host tells its clients why it leaves, and they keep that with the time.
4. **Card answers do not wait.** While the view is stale a card answer sends nothing [S]. It could wait like a message: the card's id makes a late answer safe, since the first answer wins.
5. **Scheduled tasks** do not fire on a stopped server. Decide whether a missed run fires once at the start or is skipped, and show it.
6. **Sign-ins may run out** during weeks off: plan sign-ins and MCP servers [A]. The host should ask the user to sign in again, on any client, and not fail threads.

**Later, not filed.** An idle rule in the host (stop after a set time with nothing running, no client and no scheduled run due). Starting a stopped machine from a client: the client stores one start request per host with its key in the device's keychain; the relay gets no cloud keys.

**Sizing.** More cores let more tests and builds run at once, so the turn cap and the load pause (TASK-187) should follow the machine's size (TASK-584.3). Some providers bill a stopped machine in full and some only its disk [A]. A small server that is always on may be cheaper than all of this; measure what the bursts need first.

## 8. macOS work for a task on a Linux host

Ranked, simplest first:

1. **Start the task on the Mac.** No new code beyond TASK-584.3. Right for work that runs the simulator in a tight loop.
2. **CI runs the check at the pushed commit**, on a GitHub macOS machine or on a runner installed on the user's own Mac, and the lifecycle takes the result (TASK-206, TASK-35). No new protocol. GitHub's own macOS machines are the only macOS that is rented by the minute [A], which fits the bursts. The loop is slow: push, queue, run, read the log.
3. **A Mac host takes a check request from a paired Linux host**: repository, commit and a check that the project declares. It fetches the commit into a throwaway worktree, runs the check and returns the log and the result. Faster than CI. But the project's checks are code, and the agents on the server write that code, so this lets the server run code on the Mac. It must be off by default and turned on per pair of hosts. A Mac mini or a macOS virtual machine is a safer target than the personal laptop.
4. **Not proposed:** tools sent to the Mac over SSH (TASK-28), and a lead on Linux with workers on the Mac (section 5).

The laptop is often off or overloaded, so options 3 and 1 fail exactly when the user is away. A Mac that is always on (TASK-563 already names a Mac mini) or option 2 covers that.

## 9. Alternatives considered

- **One server as the only host, the Mac only a client and a check runner.** Simplest model: every thread in one place. It fails for work that needs the simulator in a tight loop, and when the server is off. Rejected as the only shape, but a user who rarely needs macOS can run this way with the same parts.
- **A private network (WireGuard or Tailscale) instead of the relay.** Direct and fast, with no size limits. But the phone then needs a VPN switched on, and the relay already works from anywhere. Keep the relay as the only transport now. A direct path is the likely answer later for bulk data (diffs, files, terminal) between the desktop app and a server.
- **A new server for every burst, built from an image and restored from saved state.** More elastic than stop and start, but all state must live outside the machine. Overkill next to one resized machine.
- **No desktop client: use the phone app, or the server's pull requests on GitHub, while at the laptop.** Works from day one of TASK-563 and costs nothing. It is the fallback until TASK-584.2 exists.

## 10. What to keep in mind while building TASK-563

Cheap now, costly later. Notes were added to the tasks named.

- **TASK-563.2:** do not build more on "a phone holds one pairing" and "a host has one phone". TASK-584.1 and TASK-360.29 lift both.
- **TASK-563.6 and TASK-563.12:** keep the host's keys, paired devices and secrets in the data folder, not tied to one machine, so that a resize or a move keeps them (TASK-584.4). Secrets bound to a machine, for example by systemd credentials sealed to it, would break that.
- **TASK-563.10 and TASK-563.11:** the host package is also the seam for "the desktop app is a host plus a client". Each new host feature should reach clients through the remote protocol, not only through the window's IPC (principle 9).

## 11. Risks and open points

- **More ways in.** Every paired client can run code on a host. A laptop that is a client of the server holds a key to the server. TASK-584.6 extends the threat model.
- **Plans.** One server serves one plan holder, and each host signs in by itself (doc-5, section 5). Two hosts share one plan's limits, and the turn caps add up. Neither maker says whether many workers count as ordinary individual use.
- **The backlog and the merge queue on two hosts.** Backlog.md tasks are committed in each host's own clone, and `remote_operations` is off in backlog/config.yml [S], so two hosts drift apart until they push and pull. Two hosts that each run a merge queue for the same repository may race. Proposal: one home host per repository for lifecycle work until this is designed.
- **Settings drift.** Default models, role models, MCP servers, skills and pi extensions are per host. A one-time "copy the setup from another host" is likely enough. Not filed.
- **The shared relay and a desktop client.** The relay's App Attest check exists only for phones. How a desktop client is admitted is open.

## 12. Decisions for the user

1. Is this the shape: pairings as explicit, directed, scoped grants; no forwarding; no shared thread state? (Everything else follows from it. The user said on 2027-01-01: "I'm fine keeping it simpler".)
2. Which Mac does macOS work when the user is away: the laptop when it is on, a Mac mini that is always on, or CI machines?
3. May a server ever send check requests to a Mac (section 8, option 3), or is CI the limit?
4. One sidebar with every host's projects, or a host switcher?
5. Which cloud provider, and is an always-on small server acceptable instead of stop and start?
6. Order: the proposal is TASK-563, then TASK-584.1, TASK-360.29 and TASK-584.2, TASK-584.3, TASK-584.4, and TASK-584.5 last.
7. When a stop is asked while threads run: how long does the host wait for the current steps before it cuts them off?
8. A scheduled run that was missed while a server was off: fire once at the start, or skip?

## 13. What passes along a chain of pairings

The user asked: "if a phone is a client of macOS and macOS is a client of server, is this control transient? Can the phone control the server?" Take the chain phone -> Mac -> server.

| Property | Does it pass along the chain? | Why |
| --- | --- | --- |
| Authority | **No** | The Mac's host shows the phone only the Mac's own threads. The Mac's pairing with the server belongs to its window, which is a client. The host does not pass a phone's commands on. |
| Availability | **No, on purpose** | If the phone reached the server through the Mac, a sleeping Mac would cut the server off. That is the case the user wants to end ("work while my home computer is unavailable"). |
| Enrolment | **Only once, on request** | A client that is paired with both could introduce the phone to the server: it hands over the phone's public key, the user confirms, and from then on the phone talks to the server itself. This saves a scan per pair. Not filed. |
| Revocation | **No** | Each pairing is revoked by itself. Removing the phone from the Mac leaves its pairing with the server. |
| Compromise | **Yes, and no design removes it** | Who controls the phone can prompt an agent on the Mac. That agent runs code as the user on the Mac, and that code can reach what the Mac holds, including its key for the server. |

So the answer is: the phone controls the server only when it is paired with the server. But a break-in does travel along grants, in their direction. That is the reason for the direction rule in section 3, and for keeping the least trusted machine at the end of every chain.

**"I can connect server as a client to macOS right?"** Yes, nothing in the protocol stops it. But a server has no window and no person in front of it, so its "client" would be its agents. That is not a new topology. It is a new scope of grant: agents on one host that may command another host. The narrow form is the check request of TASK-584.5. The wide form is a lead on one host with workers on another (section 5). The question to ask of each is not "mesh or not" but "which scope, in which direction, and what does a break-in at the source then reach".

## 14. How source moves between hosts

The user asked: "how would it work if different threads are in different environments? Source transfer via git + agent instructions to push/pull?" Git, yes. Instructions alone only where nothing depends on them.

A branch has one host at a time, as a thread has. Then there is nothing to merge between hosts.

| Case | What moves | How |
| --- | --- | --- |
| Separate tasks on separate hosts, same repository | Nothing | Each task has its own worktree, branch and pull request, as on one host today. They meet on GitHub. The lifecycle already tells every role to push ("Always push. Work never sits only on this machine", plugins/lifecycle/prompts/always.md), and the babysitter checks it [S]. |
| One task, a check on another host (TASK-584.5) | One commit | The request names a commit. The tool that asks, not the prompt, makes sure that commit is on the remote, and the receiving host fetches it itself. For work that is not committed, the tool can push a throwaway ref, so that the task's branch gets no unfinished commits. |
| A task moves to another host | The branch, plus what git does not hold | The branch travels by git. The transcript file, the task's lifecycle state and its waiting messages need their own transfer. That is why moving a task is a later task. |

The rule behind it: agents decide what to do, and the host makes sure that the source arrived. The repository already works this way for its guards (the push guard and the edit guard are code, not instructions).

**What git does not carry.** Files that git ignores (for example `.env` and local settings), installed dependencies and build output, toolchains, sign-ins, and backlog commits that were not pushed (section 11). Each host needs its own setup of each project. pi-gui has no setup command for a project: TASK-94 was archived on 2026-12-06 because agents installed what they needed on their own [S]. The same holds on a second host, but files with secrets must be put there by the user.

**Git access on a cloud server.** The server pushes branches and opens pull requests, so it holds GitHub access (TASK-563.3). Limit it to the repositories the server works on. This belongs in the threat model (TASK-584.6).
