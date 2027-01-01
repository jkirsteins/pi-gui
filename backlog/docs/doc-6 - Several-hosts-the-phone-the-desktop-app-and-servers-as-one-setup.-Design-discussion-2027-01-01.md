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

Revised twice the same day after the user's follow-up questions (section 1). First revision: sections 3, 4, 5, 7 and 12 changed, and sections 13 and 14 are new. Second revision: executors (section 15), iOS work on a Linux server (section 16) and milestones (section 17) are new, and sections 3, 5, 6, 8 and 12 changed again. **Read section 17 first for the order of work.**

**Labels.** [S] read in this repository today. [A] assumption or general knowledge, not checked today. [W] read on the web today; the pages are listed at the end of section 16. Only section 16 uses web pages.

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

Second follow-up:

- "I think it's desirable that I pair phone to desktop, then if I pair desktop to server later, I get that on the phone for free." When a task for this was about to be filed: "No don't file it yet, we're just discussing. Is that a justified use case? Are there precedent solutions that work like this? Am I overcomplicating?"
- "What if we had a whole different execution model. Keep only desktop as a host, and phone as a clients but allow remote workers. The desktop can execute commands locally or via an ssh on a registered executor (of which there can be many with different properties). This solves the phone being able to get server features for free without a pairing. But potentially adds other limitations. And maybe there should be mixed modes so that we can work if eg host is on a laptop which is unavailable."
- On the reshaping proposed in answer (sections 15 and 17): "Yes, apply it, and consider how to move towards the end result in incremental valuable milestones. I think I'd love to be able to work on pi-gui itself from the phone, directly on the server, so the first step could be just a regular server-is-host shape."
- "I have iOS apps and I'd love to work on them offloading a lot of stuff to the server and keep only macOS specific work on the laptop. But I worry that there might be nothing at all that can be offloaded to a Linux server for a iOS app? Can you find something that helps for iOS?"

## 2. What exists today [S]

- **One host, one phone.** The host (Electron main) is the source of truth. The phone mirrors it and sends commands (docs/remote-architecture.md, decision 1). A host pairs with exactly one phone, and a phone holds one pairing (TASK-360.29).
- **The relay is small on purpose.** One room per host, opaque encrypted frames, no accounts, no database. A room holds one host socket and one phone socket. It admits only a phone that proves itself with App Attest (apps/relay/README.md).
- **One client core.** The desktop window and the phone run the same Rust client core (TASK-473.17, Done). The window gets its state from main through IPC; the phone gets it through the remote protocol.
- **The remote API is phone-sized.** No diffs, terminal, review panel, settings or extension views. A message holds at most 65519 bytes, and a transcript entry is cut to 8192 bytes.
- **Epic TASK-563 (To Do)** puts the host on a server with no screen, on Linux and macOS. It leaves out: a phone that switches between hosts, the desktop app controlling a server, and adding a project by git URL. With it alone, pairing the phone with the server replaces its desktop pairing.
- **Load.** The load comes from tool child processes (tests, builds, simulators), not from the agents, which mostly wait for the model (TASK-187). A turn cap of 5 per host is on by default.

## 3. Recommendation

**Two hosts for now, the Mac and one small server, joined in the client. Executors that only run commands. Built in milestones, the plain server host first (section 17).**

- A **host** runs threads and owns their state: projects, worktrees, transcripts, sign-ins. A **client** shows a host's state and sends commands. The phone is a client. The desktop app is a host, and may later also be a client of the server.
- An **executor** runs a command at a commit for a host and holds nothing: no threads, no sign-ins, no pairings (section 15). This is the user's second idea, in its narrow form.
- A pairing is a **grant**: who may command whom, and what. Full control of a host's threads is one scope. "Run a command at a commit" is a narrower one. Grants are refused unless given, which makes this "a mesh with policies".
- **Grants do not chain** (section 13). The phone controls the server through its own pairing with the server, over its own link, also while the Mac is off. That costs one more scan. A client that introduces another was discussed and is not filed, at the user's word.
- **One rule about direction.** Whoever controls a client controls the hosts that granted it. So a grant should point from a machine the user trusts more to one the user trusts less.
- A thread has exactly one host. Hosts share work through git and GitHub only (section 14).
- **The server host stays small and always on.** The agents mostly wait for the model; the load is in tests, builds and simulators. Burst capacity is an executor, which is made and removed freely because it holds nothing. This replaces "stop, resize and start the host" as the answer to the bursts.
- **macOS work for a task on the server:** through CI on a Mac first, through an executor on a Mac later (sections 8, 15 and 16).
- Left out on purpose: commands forwarded through a third machine, thread state copied between hosts, automatic placement of work, and a host that moves between machines.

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
| The server as a plain second host | **First step** | The only answer to "the laptop is unavailable". Epic TASK-563, unchanged |
| The phone holds several hosts | **Valuable, second step** | Without it the user picks between the laptop and the server at pairing time. Small change: the relay already has one room per host. TASK-584.1 |
| Executors: a host runs a command at a commit on a registered machine | **Valuable** | The user's second idea, narrow form. Covers the overloaded laptop, the bursts and macOS checks with one mechanism, and every local-worktree rule stays as it is. Section 15, TASK-584.7 |
| A whole thread's file and shell tools on an executor | **Not decided: measure first** | The full form of the same idea. Touches every host feature that reads the worktree. TASK-584.9 is the spike |
| The desktop app as a client of a server | **Valuable, but last** | With executors the laptop does its own heavy work when the user sits at it. What is left is continuing work at the desk that was started on the server. TASK-584.2 |
| A client that introduces another, so a new host appears on the phone without a scan | **Justified, not filed** | Well known from Syncthing's introducer and linked devices in messengers [A]. Saves about one scan for one user. Worth it for other users, or if servers become disposable with a new identity each time |
| Several clients on one host | **Needed** | A server needs the phone and the desktop at once. Already filed as TASK-360.29; it becomes a prerequisite |
| Hosts and executors say what they offer, the user picks the host | **Small** | Two hosts are a short list. Most of "what a machine offers" becomes executor labels. TASK-584.3 |
| A host that restarts keeps its pairings and its threads | **Small, needed for any host** | Most of it exists. Section 7 lists the gaps. No longer the answer to the bursts. TASK-584.4 |
| macOS checks for a task on a Linux host | **Valuable, in two steps** | CI on a Mac first (no new protocol), an executor on a Mac later. TASK-584.5, then TASK-584.7 |
| Moving an idle task to another host | Later | Useful when a task started on the server turns out to need the simulator all the time. Possible because the branch is pushed and the transcript is a file. Not filed |
| Pairings as directed, scoped grants ("a mesh with policies") | **The right model, small to build** | One pairing mechanism for every pair of machines. Two scopes are enough: full control, and later "run a check" |
| A lead on one host with workers on another | **Convoluted for now** | Needs messages, child notices and Stop across hosts, which means agents that command another host. Look again only if check requests and moving a task prove too little |
| Hosts that forward commands or share thread state | **Overkill** | Breaks principles 1 and 2. Its gain over "clients see all hosts" is small for one user |
| One machine as the hub that shows every host to the phone | **Rejected** | No machine is always on: the Mac sleeps and the server is stopped. Only joining in the client works when any host is off |
| Automatic placement of threads on a fleet | **Overkill** | Principle 6 |
| A fleet that grows and shrinks by itself | **Overkill** | One resized machine covers the bursts. A fleet needs state outside the machines |
| Accounts or a device group key instead of pairing | **Overkill for now** | Two hosts and three clients are six scans. A paired client that introduces a new one is a cheaper later improvement |
| One host only, on the desktop, with executors | **Rejected as the whole shape** | Every agent stops when the laptop sleeps, which fails the user's first criterion. Its executor half is kept |
| A host that moves between the laptop and the server | **Overkill** | Needs the state in step on both and a promise that only one copy runs. Two hosts are the simpler mixed mode |
| Live move of a running turn | **Overkill** | Stop, move, continue is enough |
| A web client | Later | Nearly free after TASK-584.2, since the client core is already WebAssembly. Out of scope in TASK-563 |

## 6. How the user's criteria are met

| Criterion | Met by |
| --- | --- |
| Work while the home computer is unavailable | TASK-563 (the server host). Milestone 1 |
| Work at the laptop and out and about | TASK-584.1: the phone keeps the Mac and the server. At the laptop: the desktop app for its own threads, and the phone app or GitHub for the server's, until TASK-584.2 |
| Sometimes macOS is needed | Threads that need the simulator all the time run on the Mac host. A task on the server gets its macOS checks through CI on a Mac (TASK-584.5), later through an executor (TASK-584.7) |
| The laptop is overloaded | Work that needs no macOS runs on the server host. The desktop host sends tests and builds to a Linux executor (TASK-584.7) |
| Bursts: strong in peak hours, small or off in quiet weeks | The server host stays small. A large executor exists only during a burst (TASK-584.7) |

## 7. A server that is stopped and started again

Since the second revision the server host is meant to stay small and always on, and the bursts go to executors (section 15). This section still holds for every restart: an update, a reboot, a move to another machine, and a user who stops the server in a quiet month anyway.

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

Since the second revision, option 2 is milestone 3 (TASK-584.5), and option 3 is one use of an executor (section 15, TASK-584.7), not a request between two hosts.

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

1. Is this the shape: two hosts, executors that only run commands, grants that are explicit, directed and scoped, no forwarding and no shared thread state? The user said "Yes, apply it" to the reshaping on 2027-01-01. The details below are still open.
2. Which Mac runs macOS checks when the laptop is off: none (the checks wait), a Mac that is always on, GitHub's macOS machines, or Xcode Cloud?
3. May the server hold a way to run commands on the laptop itself, or only on a separate Mac or through CI?
4. iOS projects: is it worth moving logic into packages that build without Apple's frameworks, so that more tests run on Linux (section 16)?
5. Which cloud provider for the small server and for burst executors?
6. When a stop is asked while threads run: how long does the host wait for the current steps before it cuts them off?
7. A scheduled run that was missed while a server was off: fire once at the start, or skip?
8. Should executors come before milestone 1? They do not need the server host, and they are the answer to the overloaded laptop.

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

**"I can connect server as a client to macOS right?"** Yes, nothing in the protocol stops it. But a server has no window and no person in front of it, so its "client" would be its agents. That is not a new topology. It is a new scope of grant: agents on one host that may command another host. The narrow form is an executor: a command at a commit (TASK-584.7). The wide form is a lead on one host with workers on another (section 5). The question to ask of each is not "mesh or not" but "which scope, in which direction, and what does a break-in at the source then reach".

## 14. How source moves between hosts

The user asked: "how would it work if different threads are in different environments? Source transfer via git + agent instructions to push/pull?" Git, yes. Instructions alone only where nothing depends on them.

A branch has one host at a time, as a thread has. Then there is nothing to merge between hosts.

| Case | What moves | How |
| --- | --- | --- |
| Separate tasks on separate hosts, same repository | Nothing | Each task has its own worktree, branch and pull request, as on one host today. They meet on GitHub. The lifecycle already tells every role to push ("Always push. Work never sits only on this machine", plugins/lifecycle/prompts/always.md), and the babysitter checks it [S]. |
| One task, a command on a Mac through CI or on an executor (TASK-584.5, TASK-584.7) | One commit | The request names a commit. The tool that asks, not the prompt, makes sure that commit is on the remote, and the receiving machine fetches it itself. For work that is not committed, the tool can push a throwaway ref, so that the task's branch gets no unfinished commits. |
| A task moves to another host | The branch, plus what git does not hold | The branch travels by git. The transcript file, the task's lifecycle state and its waiting messages need their own transfer. That is why moving a task is a later task. |

The rule behind it: agents decide what to do, and the host makes sure that the source arrived. The repository already works this way for its guards (the push guard and the edit guard are code, not instructions).

**What git does not carry.** Files that git ignores (for example `.env` and local settings), installed dependencies and build output, toolchains, sign-ins, and backlog commits that were not pushed (section 11). Each host needs its own setup of each project. pi-gui has no setup command for a project: TASK-94 was archived on 2026-12-06 because agents installed what they needed on their own [S]. The same holds on a second host, but files with secrets must be put there by the user.

**Git access on a cloud server.** The server pushes branches and opens pull requests, so it holds GitHub access (TASK-563.3). Limit it to the repositories the server works on. This belongs in the threat model (TASK-584.6).

## 15. Executors: the user's second idea

The user's words: "Keep only desktop as a host, and phone as a clients but allow remote workers. The desktop can execute commands locally or via an ssh on a registered executor (of which there can be many with different properties)."

This splits the work in another place. Sections 3 to 14 ask where the agents live and how clients reach them. This idea asks where commands run.

**What it gets right.**

- It goes for the real load. Agents mostly wait for the model; the load comes from tests, builds and simulators [S, TASK-187].
- One pairing and one thread list. The phone gets every machine without pairing with it.
- An executor holds nothing, so it can be made for a burst and removed after it.
- A lead with workers on different machines is free, because every thread is on one host.
- The trusted desktop commands the less trusted server, and model sign-ins never leave the desktop.

**What it costs, as the whole shape.**

- Every agent stops when the laptop sleeps. That fails "work while my home computer is unavailable". The user saw this: "maybe there should be mixed modes".
- In its full form (a thread's file and shell tools on the executor), every host feature that reads the worktree must work on another machine: the edit guard, the gates, diffs and review, checkpoints, worktree cleanup, project actions, the terminal, process and disk limits. Archived TASK-28 found the same and never measured it.
- Some things cannot be sent elsewhere: extensions that start processes themselves, MCP servers that run on the host, and threads that run through the user's `claude` program, which runs its own tools.
- One link per tool call. A laptop on a weak network drops it in the middle of a build, so the executor needs a helper that keeps jobs alive.

**The narrow form, proposed.** A host runs a command at a commit on a registered executor chosen by label, and gets the log and the result. Agents still edit in the host's worktree. Source goes by git (section 14). Every local-worktree rule stays as it is. The lifecycle's gate runs are the natural place to hook in, in code.

**Measure first.** Agents also run tests and builds on their own, in the shell tool. Those leave the host only if the agent uses a tool for it. How the load splits between gate runs and agents' own commands is not known. TASK-584.8 measures it before TASK-584.7 is sized.

**How a host reaches an executor.** Over SSH when the host can reach it: the desktop to a cloud machine, or the server to a Mac on the same private network. A laptop at home cannot be reached by a cloud server, so a laptop that serves as an executor must dial out itself: as a CI runner (TASK-584.5), or later the desktop app taking jobs over its relay link.

**Trust.** Registering an executor gives the host the power to run code there. Desktop to server points the right way. Server to the user's laptop points the wrong way (section 3), so prefer a separate Mac or CI for that.

**Well trodden?** Yes, both shapes are [A]. One controller with labelled SSH agents is how Jenkins works, and Nix picks remote builders by platform. Ansible and remote development in editors run logic on one side and commands on the other. Agent platforms split the loop from the sandbox that runs its commands. pi has replaceable tool back ends with SSH packages [S, TASK-28]. A full agent per machine with thin clients is how cloud coding agents work. Three lessons repeat: the controller sits on a machine that is always on, plain SSH grows into a small helper on the remote side, and the robust unit of work is a job addressed by commit.

## 16. iOS work on a Linux server: what can move

The user's worry: "there might be nothing at all that can be offloaded to a Linux server for a iOS app". There is a real amount, but not the heavy part.

**What needs a Mac, with no way round it [A]:** a build against Apple's SDKs with Xcode, the simulator, UI tests, previews and screenshots, signing, archiving and upload.

**What runs on a Linux server.**

1. **The agents.** Every thread of a task: lead, designer, implementer, reviewer, babysitter. Reading, planning, editing Swift, review, git, pull requests, the backlog. Of the lifecycle's roles only the implementer's checks and the gates need a Mac. This is most of a task's elapsed time, and little of its processor time.
2. **Code that does not depend on Apple's frameworks.** A Swift package that imports only Foundation builds and tests on Linux with the open Swift toolchain. This works only when the code is split into such packages, and Foundation is not complete on Linux [W]. A shared core in another language moves fully: pi-gui's own phone app is 7,650 lines of Swift next to about 46,000 lines of Rust in the three crates the phone uses, and the Rust checks run on Linux [S, counted today].
3. **Format, lint and syntax.** pi-gui already does this: its fork CI runs the pinned SwiftLint and swift-format over the iOS app on Ubuntu (`node apps/ios/scripts/ios.mjs lint`, job `ios-lint`) [S]. A syntax-only compile needs no Apple SDK either [A].
4. **Everything around the app:** its back end, fixtures, text files for translation, store text, documents.
5. **Experimental: a compile check with xtool.** xtool builds an iOS app from a Swift package on Linux, with an SDK taken from a downloaded Xcode [W]. It runs no simulator and no tests there. Xcode's licence may limit use to Apple hardware [A, not read]. The user's words (2027-01-01): "xtool sounds good I'd like to do a spike at some point." That spike is TASK-584.10, and it reads the licence first.

**What this means.**

- The heavy part of iOS work, Xcode builds and simulators, stays on a Mac. A Linux server takes the agent processes (150 to 210 MB each, doc-5) and points 2 to 4 off the laptop. For an iOS app that is a modest relief of the laptop's processor.
- The real lever is **a Mac that is not the laptop**. The choices: a runner installed on a Mac that is always on (no charge from GitHub for the minutes [W]); GitHub's own macOS machines (0.062 US dollars a minute for the standard size, as read today [W]); Xcode Cloud, with 25 hours a month included in the Apple Developer Program [W]. All three work by commit, which is milestone 3.
- The second lever is the **shape of the app**: logic in packages that build without Apple's frameworks means more tests on Linux. That is a rule for each iOS project, not pi-gui work.
- The laptop then does what only it can: the simulator in front of the user, and work the user wants to watch.

Web pages read on 2027-01-01: https://github.com/xtool-org/xtool, https://forums.swift.org/t/xtool-cross-platform-xcode-replacement-build-ios-apps-on-linux-and-more/79803, https://forums.swift.org/t/introducing-an-sdk-for-building-ios-macos-apps-on-linux-experimental/66233, https://developer.apple.com/news?id=ik9z4ll6, https://developer.apple.com/xcode-cloud/get-started, https://docs.github.com/en/billing/reference/actions-runner-pricing, https://swift.org/documentation/server/guides/testing.html, https://forums.swift.org/t/run-ios-code-analysis-on-ci/87521, https://cocoapods.org/pods/SwiftLintFramework. Only search summaries of these pages were read, not the full pages.

## 17. Milestones

Each milestone is useful by itself. The user's words: "consider how to move towards the end result in incremental valuable milestones" and "the first step could be just a regular server-is-host shape".

| Milestone | What the user can do then | Tasks |
| --- | --- | --- |
| 1. The server is a host | Work on pi-gui itself from the phone, on a server, while the Mac is off | Epic TASK-563. Its proof is TASK-563.8. TASK-563.14 was added on 2027-01-01 at the user's word: the phone configures the server fully, and the terminal is needed only for install, the first pairing and recovery |
| 2. Two hosts on the phone | Keep the Mac and the server on the phone at once. A host that restarts keeps its pairings | TASK-584.1, TASK-584.4 |
| 3. iOS work on the server | Run an iOS task on the server: agents, edits, review and Linux checks there, macOS checks on a Mac through CI | TASK-584.5 (needs TASK-206) |
| 4. Heavy commands leave the host | Tests and builds run on a registered executor, also from the desktop host. A burst is a larger executor for a while | TASK-584.8 (measure), then TASK-584.7 and TASK-584.3 |
| 5. Only if still wanted | The server's threads in the desktop app. A whole thread's tools on an executor | TASK-584.2 with TASK-360.29; TASK-584.9 (spike) |

- The threat model (TASK-584.6) goes along with milestones 2, 3 and 4.
- **Milestone 4 does not need milestones 1 to 3.** Executors work from the desktop host. If the overloaded laptop hurts most, it can come first (section 12, decision 8).
- **Milestone 1 and pi-gui itself.** These pi-gui checks run on Linux today, in fork CI on Ubuntu: `pnpm check`, the lifecycle tests, the spec validation, the Rust checks and the iOS lint [S, .github/workflows/fork-ci.yml]. Its iOS builds and UI tests need a Mac. Its desktop tests on the real Electron window are not in fork CI (TASK-35 asks for them), and whether they run on a Linux server was not checked. So milestone 1 covers pi-gui work on the host, the relay, the Rust crates and the lifecycle fully. Desktop and iOS work on pi-gui waits for milestone 3, or has its Mac checks run by hand. TASK-544 (drop the Linux desktop app) decides whether the desktop's tests can run on Linux at all.
