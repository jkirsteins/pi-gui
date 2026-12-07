import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  ExtensionAPI,
  ExtensionContext,
  ExtensionUIDialogOptions,
} from "@earendil-works/pi-coding-agent";
import {
  answerText,
  askError,
  designSummary,
  designTabs,
  mayAskUser,
  oneLine,
  questionTitle,
} from "../src/ask.ts";
import {
  ARCHIVE_OPTION,
  ARCHIVE_QUESTION,
  KEEP_OPTION,
  shouldOfferArchive,
} from "../src/archive-offer.ts";
import { changeLockError, nextAssignment, toAssignment, type Assignment } from "../src/assign.ts";
import { hasBacklog, setUpBacklog } from "../src/backlog.ts";
import { DOCK_STATUS_KEY, dockText, setDockStage } from "../src/dock.ts";
import { nodeExec, type Exec } from "../src/exec.ts";
import { notificationDecision } from "../src/notifications.ts";
import { refreshMergeReady } from "../src/merge-ready.ts";
import { runGateCheck, type GateFile, type GateKind, type Verdict } from "../src/gate-agent.ts";
import {
  buildToPr,
  closable,
  changeDir,
  designToBuild,
  merged,
  monitorEntry,
  reviewEntry,
  specFingerprint,
  type GateResult,
} from "../src/gates.ts";
import { editAllowed } from "../src/guard.ts";
import { pushGuard } from "../src/push-guard.ts";
import {
  createDecision,
  createdChild,
  readWorkers,
  unreachableRole,
  writeWorkers,
  type WorkerRole,
} from "../src/workers.ts";
import { signalsTaskDone, TASK_DONE_EVENT } from "../src/task-done.ts";
import {
  parseBacklogTask,
  parseBrief,
  resolveRole,
  roleLabel,
  sessionName,
  type RoleTable,
} from "../src/roles.ts";
import {
  CONTINUE_OPTION,
  hasDeclined,
  NEXT_THREAD_STATUS,
  OFF_STATUS,
  rememberDecline,
  setUpLifecycle,
  SETUP_OPTION,
  SETUP_QUESTION,
} from "../src/setup.ts";
import { isStage, stageLabel, STAGES, transitionError, type Stage } from "../src/stages.ts";
import { clearPushHold, listPushHolds, turnEndPush, type PushHold } from "../src/turn-end-push.ts";
import {
  findCheckout,
  readBase,
  readState,
  writeState,
  type Checkout,
  type TaskState,
} from "../src/state.ts";

interface Assets {
  prompt: (name: string) => string;
  roleTable: RoleTable;
}

function loadAssets(root: string): Assets {
  return {
    prompt: (name) => readFileSync(join(root, "prompts", `${name}.md`), "utf8").trim(),
    roleTable: JSON.parse(readFileSync(join(root, "roles.json"), "utf8")) as RoleTable,
  };
}

const ROLE_ENTRY = "lifecycle-role";
const PARENT_FLAG = "pi-gui-parent-session";
const REPORT_TO_PARENT_EVENT = "pi-gui:report-to-parent";
const BACKLOG_TOOLS = ["task_create", "task_list", "task_search", "task_view", "task_edit"];

interface Place {
  checkout: Checkout;
  /** The lifecycle applies: a task worktree of a repository that uses OpenSpec. */
  active: boolean;
  /** Branch pull requests target, when it can be told. */
  base: string | undefined;
  /** False for a folder that is not a git repository; it can still have a backlog. */
  git: boolean;
  hasBacklog: boolean;
  /** A task worktree of a git project with no OpenSpec at all: the lifecycle is off and can be set up. */
  noOpenSpec: boolean;
}

export interface LifecycleOptions {
  /** Runs the setup's commands. Tests pass a stand-in for the `openspec` command. */
  setupExec?: Exec;
}

function text(value: string) {
  return { content: [{ type: "text" as const, text: value }], details: {} };
}

function gateText(title: string, gate: GateResult): string {
  return gate.ok
    ? `${title}: passed.`
    : `${title}: FAILED.\n${gate.failures.map((f) => `- ${f}`).join("\n")}`;
}

function verdictText(title: string, verdict: Verdict): string {
  if (verdict.pass) return `${title}: passed.`;
  const lines = verdict.failures.map((f) => {
    const where = f.file ? ` ${f.file}${f.line ? `:${f.line}` : ""}` : "";
    return `- item ${f.item}${where}: ${f.reason}`;
  });
  return `${title}: FAILED.\n${lines.join("\n")}`;
}

function readTree(dir: string, base: string): GateFile[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return readTree(path, base);
    return entry.name.endsWith(".md")
      ? [{ path: relative(base, path), content: readFileSync(path, "utf8") }]
      : [];
  });
}

/** The stage shares pi-gui's single status line with any warning; see src/dock.ts. */
function showStatus(ctx: ExtensionContext, status: string): void {
  if (!ctx.hasUI) return;
  const sessionId = ctx.sessionManager.getSessionId();
  setDockStage(sessionId, status);
  ctx.ui.setStatus(DOCK_STATUS_KEY, dockText(sessionId));
}

function showStage(ctx: ExtensionContext, stage: Stage): void {
  showStatus(ctx, `Stage: ${stageLabel(stage)}`);
}

const hasOpenSpec = (dir: string) => existsSync(join(dir, "openspec", "config.yaml"));

function lifecycle(pi: ExtensionAPI, { prompt, roleTable }: Assets, setupExec: Exec) {
  pi.registerFlag(PARENT_FLAG, {
    description: "Session id of the thread that started this one. Set by pi-gui for child threads.",
    type: "string",
  });
  let place: Place | undefined;
  let assignment: Assignment = { kind: "none" };
  let announced = false;
  let backlogRegistered = false;
  /** The open merge card, aborted when a new run starts. */
  let mergeCard: AbortController | undefined;
  /** Counts runs, so a settle whose `gh` call outlived it does not raise a card in a newer run. */
  let runs = 0;
  /** Roles of create_child_thread calls allowed but not yet answered, by tool call id. */
  const reserved = new Map<string, WorkerRole>();
  /** Set when the turn-end push ran in this run's `agent_before_settle`. */
  let boundaryRan = false;
  /** The setup is offered only before a thread's first run. */
  let firstRunDone = false;

  async function locate(ctx: ExtensionContext): Promise<Place> {
    const checkout = await findCheckout(ctx.cwd, nodeExec);
    if (!checkout) {
      // Not a git repository: no lifecycle, but the folder can still keep a backlog.
      const here = { root: ctx.cwd, primary: ctx.cwd, isTaskWorktree: false };
      return {
        checkout: here,
        active: false,
        base: undefined,
        git: false,
        hasBacklog: hasBacklog(ctx.cwd),
        noOpenSpec: false,
      };
    }
    const head = await nodeExec("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: checkout.primary,
    });
    const active = checkout.isTaskWorktree && hasOpenSpec(checkout.root);
    return {
      checkout,
      active,
      base: readBase(checkout.root, head.stdout),
      git: true,
      hasBacklog: hasBacklog(checkout.primary),
      noOpenSpec: checkout.isTaskWorktree && !active && !hasOpenSpec(checkout.primary),
    };
  }

  function stateOf(p: Place): TaskState {
    return readState(p.checkout.root) ?? { stage: "discuss" };
  }

  /** Connects Backlog.md's MCP server. Its process must be restarted to notice a new backlog. */
  async function registerBacklog(p: Place, restart = false): Promise<void> {
    p.hasBacklog = hasBacklog(p.checkout.primary);
    if (!p.hasBacklog || (backlogRegistered && !restart)) return;
    if (backlogRegistered) {
      try {
        pi.unregisterMcpServer("backlog");
      } catch (error) {
        console.warn("[lifecycle] backlog MCP server not unregistered:", error);
      }
    }
    backlogRegistered = true;
    // A GUI app started from the Dock has a short PATH, so resolve the binary through a login shell.
    const found = await nodeExec("bash", ["-lc", "command -v backlog"], {
      cwd: p.checkout.primary,
    });
    try {
      pi.registerMcpServer("backlog", {
        command: found.stdout.trim() || "backlog",
        args: ["mcp", "start"],
        // Pinned to the primary checkout: one shared backlog per repository, whatever worktree asks.
        env: { BACKLOG_CWD: p.checkout.primary },
        description: "Project backlog: ideas, roadmap and follow-ups as Backlog.md tasks.",
        exposure: "deferred",
        toolExposure: Object.fromEntries(BACKLOG_TOOLS.map((name) => [name, "direct"])),
      } as never);
    } catch (error) {
      console.warn("[lifecycle] backlog MCP server not registered:", error);
    }
  }

  function restoreAssignment(ctx: ExtensionContext): void {
    for (const entry of ctx.sessionManager.getEntries() as {
      type: string;
      customType?: string;
      data?: unknown;
    }[]) {
      if (entry.type === "custom" && entry.customType === ROLE_ENTRY) {
        assignment = toAssignment(entry.data);
        announced = assignment.kind === "role";
      }
    }
  }

  function muteIfWorker(ctx: ExtensionContext): void {
    if (notificationDecision(assignment).muted) {
      pi.events.emit("pi-gui:notifications-muted", {
        sessionId: ctx.sessionManager.getSessionId(),
      });
    }
  }

  function remember(next: Assignment): void {
    assignment = next;
    pi.appendEntry(ROLE_ENTRY, next);
  }

  function nameLead(p: Place): void {
    if (assignment.kind !== "role" || assignment.role !== "lead") return;
    const state = stateOf(p);
    if (!state.taskName) return;
    const wanted = sessionName(
      "lead",
      state.taskName,
      state.stage,
      state.backlogTask,
      state.mergeReady,
      state.outcome,
    );
    if (pi.getSessionName() !== wanted) pi.setSessionName(wanted);
  }

  /**
   * Asks the user whether to merge, without waiting: awaiting would keep the lead's run going
   * until the card is answered. "Merge" starts a turn with a visible `merge-approved` message.
   */
  function offerMerge(ctx: ExtensionContext, number: number): void {
    const card = new AbortController();
    mergeCard = card;
    void ctx.ui
      .select(`PR #${number} is ready. Merge it?`, ["Merge", "Not yet"], { signal: card.signal })
      .then(
        (choice) => {
          if (mergeCard === card) mergeCard = undefined;
          if (choice !== "Merge" || card.signal.aborted) return;
          pi.sendMessage(
            {
              customType: "merge-approved",
              content: `The user approved merging PR #${number} from the merge card. Merge it now.`,
              display: true,
            },
            { triggerTurn: true },
          );
        },
        (error: unknown) => {
          if (mergeCard === card) mergeCard = undefined;
          console.warn("[lifecycle] merge card failed:", error);
        },
      );
  }

  pi.on("session_start", async (_event, ctx) => {
    place = await locate(ctx);
    restoreAssignment(ctx);
    firstRunDone = ctx.sessionManager
      .getEntries()
      .some((entry) => (entry as { type: string }).type === "message");
    muteIfWorker(ctx);
    if (place.noOpenSpec) showStatus(ctx, OFF_STATUS);
    await registerBacklog(place);
  });

  pi.on("agent_settled" as never, async (_event: unknown, ctx: ExtensionContext) => {
    place ??= await locate(ctx);
    if (!place?.active || assignment.kind !== "role" || assignment.role !== "lead") return;
    const state = stateOf(place);
    if (state.stage !== "monitor" || !state.taskName) return;
    const run = runs;
    const { name, ready, number } = await refreshMergeReady(
      place.checkout.root,
      state.taskName,
      state.stage,
      nodeExec,
    );
    if (pi.getSessionName() !== name) pi.setSessionName(name);
    if (ready && number !== undefined && ctx.hasUI && !mergeCard && run === runs) {
      offerMerge(ctx, number);
    }
  });

  // A new run in this thread (the user's message, a worker's report) closes an open merge card.
  pi.on("agent_start", async () => {
    boundaryRan = false;
    runs += 1;
    mergeCard?.abort();
    mergeCard = undefined;
  });

  /** Gives a thread in an active place its role from a message it receives. */
  async function assignRole(ctx: ExtensionContext, p: Place, input: string): Promise<void> {
    if (!p.active) return;
    const parent = pi.getFlag(PARENT_FLAG);
    const isChild = typeof parent === "string" && parent !== "";
    const leadingChild = isChild && assignment.kind === "role" && assignment.role === "lead";
    if (assignment.kind === "role" && !leadingChild) return;
    let { assignment: next, brief } = nextAssignment(
      leadingChild ? { kind: "none" } : assignment,
      input,
      roleTable,
    );
    if (isChild && next.kind === "role" && (!brief || next.role === "lead")) {
      next = {
        kind: "blocked",
        error: brief
          ? "This thread was started by another thread and cannot be the lead, so it has no role."
          : "This thread was started by another thread without a valid brief, so it has no role.",
      };
      brief = undefined;
    }
    if (next === assignment) return;
    if (next.kind === "blocked" && assignment.kind === "blocked" && next.error === assignment.error)
      return;
    if (next.kind === "role" && brief) {
      // The model is set once, here. A model the user picks afterwards is left alone.
      const target = resolveRole(brief.role, roleTable, brief.effort);
      const trySet = async (m: { provider: string; modelId: string }) => {
        const model = ctx.modelRegistry.find(m.provider, m.modelId);
        return model !== undefined && (await pi.setModel(model));
      };
      const primary = `${target.provider}/${target.modelId}`;
      if (!(await trySet(target))) {
        const fb = target.fallback;
        const fallback = fb ? `${fb.provider}/${fb.modelId}` : undefined;
        if (!fb || !(await trySet(fb))) {
          remember({
            kind: "blocked",
            error: `Model ${primary}${fallback ? ` and its fallback ${fallback}` : ""} for role ${brief.role} ${fallback ? "are" : "is"} not available.`,
          });
          return;
        }
        pi.sendMessage({
          customType: "lifecycle-model-fallback",
          content: `The ${brief.role} role runs on ${fallback} because ${primary} is not available (no sign-in or unknown model). To use ${primary}, sign in with /login ${target.provider} and start the role again.`,
          display: true,
        });
      }
      pi.setThinkingLevel(target.effort as never);
      pi.setSessionName(
        sessionName(brief.role, brief.task, undefined, readState(p.checkout.root)?.backlogTask),
      );
      remember({ kind: "role", role: brief.role, task: brief.task, effort: target.effort });
      muteIfWorker(ctx);
      return;
    }
    if (next.kind === "role") {
      // A thread the user starts in a task worktree leads that task. Its model is the user's choice.
      if (!readState(p.checkout.root)) writeState(p.checkout.root, { stage: "discuss" });
    }
    remember(next);
  }

  pi.on("input", async (event, ctx) => {
    place ??= await locate(ctx);
    if (place) await assignRole(ctx, place, firstUserText(ctx) ?? event.text ?? "");
    return { action: "continue" as const };
  });

  /** Brings an untouched worktree up to the primary checkout's HEAD. Anything else is left alone. */
  async function fastForward(p: Place): Promise<boolean> {
    const run = (cwd: string, args: string[]) => setupExec("git", args, { cwd });
    const status = await run(p.checkout.root, ["status", "--porcelain"]);
    if (status.code !== 0 || status.stdout.trim()) return false;
    const sha = (await run(p.checkout.primary, ["rev-parse", "HEAD"])).stdout.trim();
    if (!sha) return false;
    const ancestor = await run(p.checkout.root, ["merge-base", "--is-ancestor", "HEAD", sha]);
    if (ancestor.code !== 0) return false;
    return (await run(p.checkout.root, ["merge", "--ff-only", "-q", sha])).code === 0;
  }

  /**
   * Asks the user before the thread's first run whether to set up the lifecycle, and runs the
   * setup when they accept. Returns what this run must be told about the outcome.
   */
  async function offerSetup(
    ctx: ExtensionContext,
    p: Place,
    input: string,
  ): Promise<{ section?: string; notice?: string }> {
    // The run's signal closes the card when the user stops the run.
    const answer = await ctx.ui.select(SETUP_QUESTION, [SETUP_OPTION, CONTINUE_OPTION], {
      signal: ctx.signal,
    });
    if (answer === CONTINUE_OPTION) {
      await rememberDecline(p.checkout.primary, setupExec);
      return {};
    }
    if (answer !== SETUP_OPTION) return {};
    const result = await setUpLifecycle({ dir: p.checkout.primary }, setupExec);
    if (!result.ok) {
      return {
        section: `# Lifecycle setup failed\nThe user chose to set up the task lifecycle, but the setup stopped:\n${result.report}\nTell the user what failed and how to fix it. After that, \`lifecycle_setup\` runs the setup again.`,
        notice: `Lifecycle setup failed:\n${result.report}`,
      };
    }
    const untouched = await fastForward(p);
    place = await locate(ctx);
    if (untouched && place.active) {
      await assignRole(ctx, place, input);
      return { notice: `Lifecycle set up. ${result.report}` };
    }
    showStatus(ctx, NEXT_THREAD_STATUS);
    return {
      section: `# Lifecycle set up for the next thread\nThe user set up the task lifecycle for this project:\n${result.report}\nThis thread keeps running without the lifecycle, because its worktree has work of its own. The lifecycle applies from the next thread the user starts in a new worktree. Tell the user this in one line, then do what they asked.`,
      notice: `Lifecycle set up. It applies from the next thread; this worktree has work of its own and was left as it is. ${result.report}`,
    };
  }

  pi.on("before_agent_start", async (event, ctx) => {
    place ??= await locate(ctx);
    if (!place) return;
    const sections: string[] = [];
    const files: string[] = [];
    const add = (name: string) => {
      sections.push(prompt(name));
      files.push(`prompts/${name}.md`);
    };
    let message: string | undefined;
    let setupNotice: string | undefined;

    const firstRun = !firstRunDone;
    firstRunDone = true;
    if (place.noOpenSpec) {
      showStatus(ctx, OFF_STATUS);
      const input = event.messageType === "user" ? event.prompt : undefined;
      if (
        firstRun &&
        ctx.hasUI &&
        input !== undefined &&
        !parseBrief(input) &&
        !(await hasDeclined(place.checkout.primary, setupExec))
      ) {
        const outcome = await offerSetup(ctx, place, input);
        if (outcome.section) sections.push(outcome.section);
        setupNotice = outcome.notice;
      }
    }

    // A backlog may have been created since this thread started, by this thread or another.
    await registerBacklog(place);
    const backlogPrompt = place.hasBacklog ? "backlog" : "no-backlog";
    if (ctx.hasUI && mayAskUser(place.active, assignment)) add("ask");
    if (place.active) {
      const state = stateOf(place);
      add("always");
      if (assignment.kind === "role") add(assignment.role);
      add(backlogPrompt);
      const task = state.taskName ?? (assignment.kind === "role" ? assignment.task : undefined);
      sections.push(
        [
          "# Task state",
          `- Stage: ${state.stage}`,
          `- Task: ${task ?? "(not named yet)"}`,
          `- OpenSpec change: ${state.change ? `openspec/changes/${state.change}/` : "(not created yet)"}`,
          `- Worktree: ${place.checkout.root}`,
          `- Primary checkout: ${place.checkout.primary}`,
          workersLine(place.checkout.root),
          ...(assignment.kind === "role" && assignment.role === "lead"
            ? [holdsLines(await listPushHolds(nodeExec, place.checkout.root), place.checkout.root)]
            : []),
          place.base
            ? `- Pull requests target base branch \`${place.base}\` of the repository \`gh repo set-default --view\` prints. Always pass \`--base ${place.base}\`.`
            : "- The base branch for pull requests could not be determined. Ask the user which branch to target before opening one.",
        ].join("\n"),
      );
      if (assignment.kind === "blocked") {
        sections.push(
          `# Brief problem\n${assignment.error}\nThis thread kept its current model and has no role. Do no task work. Report this problem to your parent thread with send_message_to_thread and stop.`,
        );
        message = `Lifecycle: ${assignment.error} This thread kept its current model and has no role.`;
      } else if (assignment.kind === "role" && !announced) {
        const model = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : "unknown model";
        message = `Lifecycle: role ${roleLabel(assignment.role)}, model ${model}, effort ${ctx.thinkingLevel ?? "default"}, stage ${stageLabel(state.stage)}. Instructions in force: ${files.join(", ")}.`;
        announced = true;
      }
      nameLead(place);
      showStage(ctx, state.stage);
    } else if (
      !place.checkout.isTaskWorktree &&
      existsSync(join(place.checkout.root, "openspec", "config.yaml"))
    ) {
      add("passive");
      add(backlogPrompt);
    } else {
      if (place.noOpenSpec) add("no-lifecycle");
      add(backlogPrompt);
    }
    if (setupNotice) message = message ? `${setupNotice}\n\n${message}` : setupNotice;
    if (sections.length === 0) return;
    return {
      systemPrompt: `${event.systemPrompt}\n\n${sections.join("\n\n")}`,
      ...(message ? { message: { customType: "lifecycle", content: message, display: true } } : {}),
    };
  });

  function isChildThread(): boolean {
    const parent = pi.getFlag(PARENT_FLAG);
    return typeof parent === "string" && parent !== "";
  }

  /** The report of a turn-end push that could not finish, or undefined. Never throws. */
  async function turnEndReport(ctx: ExtensionContext): Promise<string | undefined> {
    try {
      place ??= await locate(ctx);
      if (!place?.active) return undefined;
      const role = assignment.kind === "role" ? assignment.role : "thread";
      const result = await turnEndPush({
        exec: nodeExec,
        worktree: place.checkout.root,
        primary: place.checkout.primary,
        role,
        title: pi.getSessionName() ?? role,
        sessionId: ctx.sessionManager.getSessionId(),
      });
      return result.report;
    } catch (error) {
      console.warn("[lifecycle] turn-end push failed:", error);
      return undefined;
    }
  }

  const WORKER_NOTE =
    "Your lead was told and asks the user. Do not ask the user, and do not retry, merge or discard anything.";

  function tellLead(ctx: ExtensionContext, report: string): void {
    pi.events.emit(REPORT_TO_PARENT_EVENT, {
      sessionId: ctx.sessionManager.getSessionId(),
      message: report,
    });
  }

  // The push finishes before the thread is idle; a continuation lets the lead act on a failure.
  pi.on("agent_before_settle" as never, async (event: unknown, ctx: ExtensionContext) => {
    boundaryRan = true;
    const report = await turnEndReport(ctx);
    if (!report) return undefined;
    const settling = event as { entries?: unknown[] };
    const entries = [...(settling.entries ?? [])];
    const note = (content: string) => ({
      type: "custom_message",
      customType: "lifecycle-push",
      content,
      display: true,
    });
    if (isChildThread()) {
      tellLead(ctx, report);
      return { entries: [...entries, note(WORKER_NOTE)] };
    }
    return {
      entries: [...entries, note(report)],
      ...(assignment.kind === "blocked" ? {} : { continue: true }),
    };
  });

  // A stopped run skips the boundary. It still pushes, and starts no new turn.
  pi.on("agent_settled" as never, async (_event: unknown, ctx: ExtensionContext) => {
    if (boundaryRan) {
      boundaryRan = false;
      return;
    }
    void turnEndReport(ctx).then((report) => {
      if (!report) return;
      if (isChildThread()) {
        tellLead(ctx, report);
        pi.sendMessage({ customType: "lifecycle-push", content: WORKER_NOTE, display: true });
      } else {
        pi.sendMessage({ customType: "lifecycle-push", content: report, display: true });
      }
    });
  });

  let archiveCardOpen = false;

  // The card is not awaited here: waiting would keep the run going while the user decides.
  pi.on("agent_settled", async (event, ctx) => {
    if (event.aborted || !ctx.hasUI || archiveCardOpen) return;
    place ??= await locate(ctx);
    if (!place) return;
    const state = stateOf(place);
    const offer = shouldOfferArchive({
      aborted: event.aborted,
      hasUI: ctx.hasUI,
      active: place.active,
      assignment,
      state,
      cardOpen: archiveCardOpen,
    });
    if (!offer) return;
    archiveCardOpen = true;
    const root = place.checkout.root;
    const sessionId = ctx.sessionManager.getSessionId();
    void ctx.ui
      .select(ARCHIVE_QUESTION, [ARCHIVE_OPTION, KEEP_OPTION])
      .then((answer) => {
        if (answer === ARCHIVE_OPTION) {
          pi.events.emit("pi-gui:archive-task", { sessionId });
        } else if (answer === KEEP_OPTION) {
          // Read again: set_stage may have written the state while the card was open.
          writeState(root, { ...(readState(root) ?? state), archiveOffer: "kept" });
        }
      })
      .catch((error: unknown) => console.warn("[lifecycle] archive offer failed:", error))
      .finally(() => {
        archiveCardOpen = false;
      });
  });

  function holdsLines(holds: PushHold[], root: string): string {
    if (holds.length === 0) return "- Push holds: none.";
    return [
      "- Push holds (the plugin leaves these checkouts alone until you clear them with clear_push_hold after the user has answered):",
      ...holds.map(
        (hold) =>
          `  - ${hold.checkout}, branch ${hold.branch}: ${hold.reason} (reported ${hold.at.slice(0, 10)}, ${hold.worktree === root ? "reported by this task" : `reported by the task in ${hold.worktree}`})`,
      ),
    ].join("\n");
  }

  function workersLine(root: string): string {
    const workers = Object.entries(readWorkers(root));
    if (workers.length === 0) return "- Worker threads: there are no worker threads yet.";
    return [
      "- Worker threads (send later work to these with send_message_to_thread; a second thread for a role is refused):",
      ...workers.map(([role, worker]) => `  - ${role}: session id ${worker.sessionId}`),
    ].join("\n");
  }

  pi.on("tool_call", async (event, ctx) => {
    if (event.toolName === "create_child_thread") {
      place ??= await locate(ctx);
      if (!place?.active) return;
      const prompt = (event.input as { prompt?: unknown } | undefined)?.prompt;
      if (typeof prompt !== "string") return;
      // No await from here to the reservation: a parallel call must see it.
      const decision = createDecision(
        readWorkers(place.checkout.root),
        [...reserved.values()],
        prompt,
        roleTable,
      );
      if (decision.kind === "block") return { block: true, reason: decision.reason };
      if (decision.kind === "allow") reserved.set(event.toolCallId, decision.role);
      return;
    }
    if (event.toolName === "bash") {
      // No thread of a task pushes to a branch whose pull request is merged or closed.
      const command = (event.input as { command?: unknown } | undefined)?.command;
      if (typeof command !== "string") return;
      place ??= await locate(ctx);
      if (!place?.active) return;
      const reason = await pushGuard(command, ctx.cwd, nodeExec);
      return reason ? { block: true, reason } : undefined;
    }
    if (event.toolName !== "edit" && event.toolName !== "write") return;
    place ??= await locate(ctx);
    if (!place?.active) return;
    const path = (event.input as { path?: unknown } | undefined)?.path;
    if (typeof path !== "string") return;
    const stage = stateOf(place).stage;
    const target = resolve(ctx.cwd, path);
    const role = assignment.kind === "role" ? assignment.role : undefined;
    if (editAllowed(stage, target, place.checkout.root, role)) return;
    const rel = relative(place.checkout.root, target);
    return {
      block: true,
      reason:
        rel === join(".pi", "task", "state.json")
          ? "The task state file changes only through the set_stage tool."
          : rel === join(".pi", "task", "workers.json")
            ? "The worker record changes only through the lifecycle plugin, when a worker thread is created or can no longer be reached."
            : role === "lead"
              ? "The lead edits no files. Start a designer to write the spec, or an implementer to change anything else, and send the work to it."
              : role === "designer"
                ? "The designer edits only openspec/ in the worktree. Files outside the worktree can be used for spikes. Anything else is for the implementer."
                : `Stage is ${stage}: only openspec/, backlog/ and .pi/task/ can be edited before the design is approved. Finish the design, then call set_stage with stage "build".`,
    };
  });

  pi.on("tool_result", async (event, ctx) => {
    if (event.toolName === "create_child_thread") {
      const role = reserved.get(event.toolCallId);
      reserved.delete(event.toolCallId);
      const child = createdChild(event.details);
      if (!role || !child || event.isError || !place?.active) return;
      const root = place.checkout.root;
      writeWorkers(root, {
        ...readWorkers(root),
        [role]: { ...child, createdAt: new Date().toISOString() },
      });
      return;
    }
    if (event.toolName === "send_message_to_thread") {
      place ??= await locate(ctx);
      if (!place?.active) return;
      const target = (event.input as { thread_id?: unknown } | undefined)?.thread_id;
      if (typeof target !== "string") return;
      const root = place.checkout.root;
      const workers = readWorkers(root);
      const role = unreachableRole(workers, target, event.details);
      if (!role) return;
      delete workers[role];
      writeWorkers(root, workers);
    }
  });

  // A call blocked by another extension or aborted skips tool_result; its reservation must not stay.
  pi.on("tool_execution_end", (event) => {
    reserved.delete(event.toolCallId);
  });

  async function gateAgent(
    ctx: ExtensionContext,
    kind: GateKind,
    files: GateFile[],
  ): Promise<Verdict> {
    const target = resolveRole("gate", roleTable);
    return runGateCheck(kind, files, async (question) => {
      const model = ctx.modelRegistry.find(target.provider, target.modelId);
      if (!model) throw new Error(`model ${target.provider}/${target.modelId} is not available`);
      const response = await ctx.modelRegistry.complete(
        model,
        {
          messages: [
            {
              role: "user" as const,
              content: [{ type: "text" as const, text: question }],
              timestamp: Date.now(),
            },
          ],
        },
        {
          reasoningEffort: target.effort,
          cacheRetention: "none",
          sessionId: randomUUID(),
        } as never,
      );
      return response.content
        .filter((c): c is { type: "text"; text: string } => c.type === "text")
        .map((c) => c.text)
        .join("\n");
    });
  }

  /** The script part of the gate into `stage`. Returns undefined when that step has no gate. */
  async function scriptGate(
    p: Place,
    stage: Stage,
    state: TaskState,
  ): Promise<GateResult | undefined> {
    const root = p.checkout.root;
    const needChange = (): GateResult => ({
      ok: false,
      failures: ['No OpenSpec change is set. Pass "change" to set_stage.'],
    });
    switch (stage) {
      case "build":
        return state.change ? designToBuild(root, state.change, nodeExec) : needChange();
      case "pr":
        return state.change
          ? buildToPr(root, state.change, nodeExec, state.approvedSpec)
          : needChange();
      case "review":
        return reviewEntry(root, nodeExec);
      case "monitor":
        return monitorEntry(root, nodeExec);
      case "done":
        return merged(root, nodeExec);
      default:
        return undefined;
    }
  }

  pi.registerTool({
    name: "clear_push_hold",
    label: "Clear push hold",
    description:
      "Clear a push hold after the user has answered how to proceed and the answer has been carried out. The plugin leaves a held checkout and branch alone until then. Only the task lead may call it.",
    parameters: {
      type: "object",
      properties: {
        checkout: {
          type: "string",
          description: "The checkout path exactly as listed under Push holds in Task state.",
        },
        branch: {
          type: "string",
          description: "The branch exactly as listed; (detached HEAD) for a detached one.",
        },
        answer: {
          type: "string",
          description:
            "One line: the user's answer that you carried out, for example: merged origin/jk in and pushed.",
        },
      },
      required: ["checkout", "branch", "answer"],
    } as never,
    async execute(_id, params, _signal, _onUpdate, ctx) {
      const { checkout, branch, answer } = params as {
        checkout?: unknown;
        branch?: unknown;
        answer?: unknown;
      };
      place ??= await locate(ctx);
      if (!place?.active) return text("The task lifecycle is not active in this folder.");
      if (!(assignment.kind === "role" && assignment.role === "lead"))
        return text(
          "Only the task lead clears push holds. Report to your lead with send_message_to_thread and stop.",
        );
      const standing = async () => {
        const holds = await listPushHolds(nodeExec, place!.checkout.root);
        return holds.length === 0
          ? "No push holds stand."
          : `Holds that stand:\n${holds.map((h) => `- ${h.checkout}, branch ${h.branch}`).join("\n")}`;
      };
      if (typeof answer !== "string" || !answer.trim())
        return text(
          `Nothing changed: give the user's answer that you carried out as "answer".\n${await standing()}`,
        );
      if (typeof checkout !== "string" || typeof branch !== "string")
        return text(`Nothing changed: give "checkout" and "branch".\n${await standing()}`);
      const cleared = await clearPushHold(nodeExec, place.checkout.root, checkout, branch);
      if (!cleared.cleared) return text(`Nothing changed: ${cleared.reason}\n${await standing()}`);
      return text(
        `The push hold on ${checkout}, branch ${branch}, is cleared (${answer.trim()}). From the next turn end the plugin handles it again; a new failure is reported and held again.`,
      );
    },
  });

  pi.registerTool({
    name: "backlog_init",
    label: "Set up backlog",
    description:
      "Create a Backlog.md backlog in this project when it has none, after the user confirms, and connect the backlog tools. Use it when the user wants to keep an idea or see the backlog and the project has no backlog yet.",
    parameters: { type: "object", properties: {} } as never,
    async execute(_id, _params, _signal, _onUpdate, ctx) {
      place ??= await locate(ctx);
      if (!place) return text("This thread has no project folder.");
      const dir = place.checkout.primary;
      if (hasBacklog(dir)) {
        await registerBacklog(place);
        return text(`This project already has a backlog in ${dir}.`);
      }
      if (ctx.hasUI) {
        const approved = await ctx.ui.confirm(
          "Set up a backlog for this project?",
          `This adds a backlog/ folder in ${dir}${place.git ? " and commits it" : ""}. Ideas and follow-ups will be kept there.`,
        );
        if (!approved)
          return text("The user did not want a backlog set up. Do not ask again in this thread.");
      }
      const result = await setUpBacklog({ dir, name: basename(dir), git: place.git }, nodeExec);
      if (!result.ok)
        return text(`The backlog could not be set up.\n${result.failures.join("\n")}`);
      await registerBacklog(place, true);
      const notes = result.failures.length > 0 ? `\nNote:\n${result.failures.join("\n")}` : "";
      return text(
        `Backlog set up in ${dir}/backlog. The backlog tools (task_create, task_list, ...) are being connected. If they are not available in this turn, run the backlog command line in ${dir}.${notes}`,
      );
    },
  });

  pi.registerTool({
    name: "lifecycle_setup",
    label: "Set up lifecycle",
    description:
      "Set up the task lifecycle in this project after the user confirms: initialise OpenSpec when it is missing, add the OpenSpec section to the root AGENTS.md, make every CLAUDE.md a symlink to the AGENTS.md next to it, and commit only those files in the primary checkout. Threads started afterwards in task worktrees run under the lifecycle. Use it when the user wants the lifecycle in a project that does not have it yet.",
    parameters: { type: "object", properties: {} } as never,
    async execute(_id, _params, signal, _onUpdate, ctx) {
      place ??= await locate(ctx);
      if (!place?.git)
        return text(
          "The task lifecycle needs a git repository, and this folder is not one. Nothing was changed.",
        );
      const dir = place.checkout.primary;
      if (ctx.hasUI) {
        // The signal closes the card when the run is stopped.
        const approved = await ctx.ui.confirm(
          "Set up OpenSpec and the task lifecycle?",
          `This initialises OpenSpec when it is missing, adds agent instructions (AGENTS.md and CLAUDE.md symlinks) in ${dir}, and commits only those files. Nothing is pushed.`,
          { signal },
        );
        if (!approved)
          return text(
            "The user did not want the lifecycle set up. Do not ask again in this thread.",
          );
      }
      const result = await setUpLifecycle({ dir }, setupExec);
      if (!result.ok) return text(`The lifecycle could not be set up.\n${result.report}`);
      return text(
        `${result.report}\nThreads started from now on in new task worktrees of this project run under the task lifecycle. This thread keeps running as it is.`,
      );
    },
  });

  pi.registerTool({
    name: "ask_user",
    label: "Ask the user",
    description:
      "Ask the user to decide between 2 to 4 concrete options. The question appears as a card above their message box, with your context as scrollable markdown and one button per option; they can also type their own reply instead. The user has not read your tool calls or reasoning: the context is all they see. Use it whenever you need a decision from the user before you can go on. Do not use it for open questions that have no natural options.",
    parameters: {
      type: "object",
      properties: {
        question: {
          type: "string",
          description:
            "The question, in one plain sentence. It is the card's heading and the text of the notification.",
        },
        context: {
          type: "string",
          description: [
            "Markdown shown under the question, in a scrollable box. Give everything the user needs to decide without reading the thread; there is no length limit.",
            "Write in simplified technical English: short sentences, common words, one idea per sentence.",
            "Say what you found and why you are asking.",
            "For each option, explain what the user gets, what it costs, and what it risks or leaves out. Then compare the options directly and say why you recommend one.",
            "Explain every task, issue, file or name you refer to that the user has not seen in this card: what it is and its current state. Do not rely on bare ids like TASK-87.",
            "Use headings, lists, tables and code spans where they help.",
          ].join(" "),
        },
        options: {
          type: "array",
          items: { type: "string" },
          minItems: 2,
          maxItems: 4,
          description:
            "The answers to choose from, each a few words. Put the one you recommend first and end it with (recommended).",
        },
      },
      required: ["question", "context", "options"],
    } as never,
    async execute(_id, params, signal, _onUpdate, ctx) {
      const { question, context, options } = params as {
        question?: unknown;
        context?: unknown;
        options?: unknown;
      };
      place ??= await locate(ctx);
      if (!mayAskUser(place?.active === true, assignment))
        return text(
          "Workers do not ask the user. Put the question to your lead with send_message_to_thread and end your turn.",
        );
      const error = askError(question, context, options);
      if (error) return text(error);
      if (!ctx.hasUI)
        return text(
          "This thread cannot show a question card. Ask the question in your reply instead, listing the options, and end your turn.",
        );
      const labels = (options as string[]).map((option) => option.trim());
      const title = questionTitle(question as string, context as string);
      // The signal closes the card when the run is stopped.
      const answer = await ctx.ui.select(title, labels, { signal });
      return text(answerText(oneLine(question as string), answer));
    },
  });

  const stageParam = { type: "string", enum: [...STAGES], description: "The stage to move to." };

  pi.registerTool({
    name: "check_gate",
    label: "Check gate",
    description:
      "Run the script checks of the gate into a stage without changing the stage. Use it to see what still fails before calling set_stage.",
    parameters: { type: "object", properties: { stage: stageParam }, required: ["stage"] } as never,
    async execute(_id, params, _signal, _onUpdate, ctx) {
      place ??= await locate(ctx);
      if (!place?.active) return text("The task lifecycle is not active in this folder.");
      const stage = (params as { stage?: unknown }).stage;
      if (!isStage(stage)) return text(`Unknown stage. Stages: ${STAGES.join(", ")}.`);
      const gate = await scriptGate(place, stage, stateOf(place));
      if (!gate) return text(`The step into ${stage} has no script gate.`);
      return text(
        `${gateText(`Gate into ${stage}`, gate)}\nThe independent checklist check and the user's approval run only in set_stage.`,
      );
    },
  });

  pi.registerTool({
    name: "set_stage",
    label: "Set stage",
    description:
      "Move the task to another lifecycle stage. Runs that step's gate first and refuses when the gate fails. Only the task lead may call it.",
    parameters: {
      type: "object",
      properties: {
        stage: stageParam,
        task_name: {
          type: "string",
          description:
            "Short task name, shown in thread titles. Required once, when leaving discuss.",
        },
        change: {
          type: "string",
          description: "OpenSpec change name (kebab-case folder under openspec/changes/).",
        },
        backlog_task: {
          type: "string",
          description:
            "ID of the backlog task this work comes from, for example TASK-77. Shown in thread titles and the sidebar. Kept on later calls.",
        },
        outcome: {
          type: "string",
          enum: ["closed"],
          description:
            'Only with stage "done": "closed" drops the task without merging, after the user confirms. Needs "reason".',
        },
        reason: {
          type: "string",
          description: 'Why the task is closed without merging. Required with outcome "closed".',
        },
      },
      required: ["stage"],
    } as never,
    async execute(_id, params, signal, _onUpdate, ctx) {
      place ??= await locate(ctx);
      if (!place?.active) return text("The task lifecycle is not active in this folder.");
      if (assignment.kind !== "role" || assignment.role !== "lead")
        return text("Only the task lead changes the stage. Report to your parent thread instead.");
      const input = params as {
        stage?: unknown;
        task_name?: unknown;
        change?: unknown;
        backlog_task?: unknown;
        outcome?: unknown;
        reason?: unknown;
      };
      if (!isStage(input.stage)) return text(`Unknown stage. Stages: ${STAGES.join(", ")}.`);
      const target = input.stage;
      const root = place.checkout.root;
      const current = stateOf(place);
      const requestedChange =
        typeof input.change === "string" && input.change.trim() ? input.change.trim() : undefined;
      const requestedBacklogTask =
        typeof input.backlog_task === "string" ? input.backlog_task.trim() : undefined;
      const backlogTask = requestedBacklogTask ? parseBacklogTask(requestedBacklogTask) : undefined;
      if (requestedBacklogTask && !backlogTask)
        return text(
          `"${requestedBacklogTask}" is not a backlog task ID. Expected <PREFIX>-<number>, for example TASK-77 or TASK-87.1. The task state is unchanged.`,
        );
      const locked = changeLockError(current, requestedChange);
      if (locked) return text(locked);
      const next: TaskState = {
        ...current,
        ...(typeof input.task_name === "string" && input.task_name.trim()
          ? { taskName: input.task_name.trim() }
          : {}),
        ...(requestedChange ? { change: requestedChange } : {}),
        ...(backlogTask ? { backlogTask } : {}),
      };
      if (!next.taskName) return text('The task has no name yet. Pass "task_name".');

      const closing = input.outcome !== undefined;
      if (closing) {
        if (input.outcome !== "closed")
          return text('Unknown outcome. The only outcome is "closed".');
        if (target !== "done")
          return text('An outcome goes only with stage "done". The task state is unchanged.');
        const reason = typeof input.reason === "string" ? input.reason.trim() : "";
        if (!reason) return text('Closing needs a "reason". The task state is unchanged.');
        const gate = await closable(root, nodeExec);
        if (!gate.ok) return text(`${gateText("Close gate", gate)}\nStage stays ${current.stage}.`);
        const approved = await ctx.ui.confirm(
          `Close without merging: ${next.taskName}`,
          `Reason: ${reason}\n\nThe task moves to Done without a merged pull request. pi-gui stops the threads the lead started and completes their scheduled tasks, and offers to archive the task.`,
          { signal },
        );
        if (!approved)
          return text(
            `The user did not confirm closing the task. Stage stays ${current.stage}. If a reply from them follows as a message, act on it.`,
          );
        next.outcome = "closed";
      } else {
        const skip = transitionError(current.stage, target);
        if (skip) return text(skip);
        delete next.outcome;
      }

      // A closed task at done needs the merged gate to become a merged one.
      const reopensAsMerged = !closing && target === "done" && current.outcome === "closed";
      const forward =
        reopensAsMerged || (!closing && STAGES.indexOf(target) > STAGES.indexOf(current.stage));
      const report: string[] = [];
      if (forward) {
        const gate = await scriptGate(place, target, next);
        if (gate) {
          report.push(gateText(`Script gate into ${target}`, gate));
          if (!gate.ok) return text(`${report.join("\n")}\nStage stays ${current.stage}.`);
        }
        if (target === "build" && next.change) {
          const dir = changeDir(root, next.change);
          // Fingerprinted before the checks, so what the user approves is exactly what was checked.
          const fingerprint = specFingerprint(root, next.change);
          const verdict = await gateAgent(ctx, "design", readTree(dir, root));
          report.push(verdictText("Independent design check", verdict));
          if (!verdict.pass) return text(`${report.join("\n")}\nStage stays ${current.stage}.`);
          // The signal closes the card when the run is stopped. pi passes the options through to
          // the host as they are, so pi-gui draws the tabs and the terminal shows the summary.
          const options: ExtensionUIDialogOptions & { tabs: unknown } = {
            signal,
            tabs: designTabs(dir),
          };
          const approved = await ctx.ui.confirm(
            `Approve design: ${next.taskName}`,
            designSummary(dir, next.change),
            options,
          );
          if (!approved)
            return text(
              `${report.join("\n")}\nThe user did not approve the design. Stage stays ${current.stage}. If a reply from them follows as a message, act on it. Otherwise ask what to change.`,
            );
          if (specFingerprint(root, next.change) !== fingerprint)
            return text(
              `${report.join("\n")}\nThe specs changed while the design was being approved. Stage stays ${current.stage}. Call set_stage again.`,
            );
          next.approvedSpec = fingerprint;
          report.push("The user approved the design.");
        }
        if (target === "pr" && next.change) {
          const diff = await nodeExec(
            "git",
            ["diff", "--stat", `origin/${place.base ?? "HEAD"}...HEAD`],
            { cwd: root },
          );
          const proposal = join(changeDir(root, next.change), "proposal.md");
          const files: GateFile[] = [
            {
              path: relative(root, proposal),
              content: existsSync(proposal) ? readFileSync(proposal, "utf8") : "(missing)",
            },
            { path: "git diff --stat", content: diff.stdout || diff.stderr },
          ];
          const verdict = await gateAgent(ctx, "scope", files);
          report.push(verdictText("Independent scope check", verdict));
          if (!verdict.pass) return text(`${report.join("\n")}\nStage stays ${current.stage}.`);
        }
      }
      // Back in discuss or design the spec is open again, so the old approval no longer stands.
      if (target === "discuss" || target === "design") delete next.approvedSpec;
      writeState(root, { ...next, stage: target });
      nameLead(place);
      showStage(ctx, target);
      report.push(`Stage is now ${target}.`);
      if (signalsTaskDone(assignment, current.stage, target)) {
        // pi-gui stops the threads this lead started and completes their scheduled tasks.
        pi.events.emit(TASK_DONE_EVENT, { sessionId: ctx.sessionManager.getSessionId() });
        report.push("pi-gui stops the threads you started and completes their scheduled tasks.");
      }
      return text(report.join("\n"));
    },
  });
}

/** Creates the lifecycle extension reading its prompts and roles table from `root`. */
export function createLifecycle(root: string, options: LifecycleOptions = {}) {
  return (pi: ExtensionAPI) => lifecycle(pi, loadAssets(root), options.setupExec ?? nodeExec);
}

// The root comes from the file's own location, so this works when pi loads the plugin as a package.
// Input handlers run before the message is saved, so the saved entries never include the current one.
function firstUserText(ctx: ExtensionContext): string | undefined {
  for (const entry of ctx.sessionManager.getEntries() as {
    type?: string;
    message?: { role?: string; content?: unknown };
  }[]) {
    if (entry.type !== "message" || entry.message?.role !== "user") continue;
    const content = entry.message.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content
        .map((part) => (part?.type === "text" && typeof part.text === "string" ? part.text : ""))
        .join("");
    }
    return undefined;
  }
  return undefined;
}

export default function standaloneLifecycle(pi: ExtensionAPI) {
  createLifecycle(resolve(dirname(fileURLToPath(import.meta.url)), ".."))(pi);
}
