import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  ExtensionAPI,
  ExtensionContext,
  ExtensionToolContext,
  ExtensionUIDialogOptions,
} from "@earendil-works/pi-coding-agent";
import {
  answerText,
  answerReplyFirst,
  askError,
  designSummary,
  designTabs,
  mayAskUser,
  oneLine,
  questionTitle,
} from "../src/ask.ts";
import { changeLockError, nextAssignment, toAssignment, type Assignment } from "../src/assign.ts";
import { finishBacklogTask, hasBacklog, setUpBacklog } from "../src/backlog.ts";
import { mergeLine } from "../src/merge-notice.ts";
import { DESIGN_APPROVAL_TITLE_PREFIX } from "../src/approval-title.ts";
import {
  amendmentChanges,
  amendmentFiles,
  approvedPlanPath,
  planChangesTab,
  planDiff,
  snapshotApprovedCopy,
  saveApprovedPlan,
  withoutFixRounds,
} from "../src/amend.ts";
import {
  approvedCopyDir,
  designChanges,
  readContractTexts,
  restoreApprovedCopy,
  saveApprovedCopy,
  snapshotChange,
} from "../src/design-changes.ts";
import { PROGRESS_REFRESH_MS, progressLine, readProgressFacts } from "../src/progress.ts";
import {
  askDecisionType,
  askPolicy,
  askReasonOf,
  decisionMessage,
  leadDecision,
  leadDecisionsSchema,
  youDecideLine,
  type DecisionResult,
  type DecisionTexts,
  type DecisionType,
  type Policy,
  ASK_POLICY,
  ASK_REASON_HINT,
  DECISION_LABELS,
} from "../src/decisions.ts";
import { DOCK_STATUS_KEY, dockStage, dockText, setDockStage } from "../src/dock.ts";
import { nodeExec, withTools, type Exec, type Tools } from "../src/exec.ts";
import { notificationDecision } from "../src/notifications.ts";
import { refreshMergeReady } from "../src/merge-ready.ts";
import { scratchLine } from "../src/scratch.ts";
import { runGateCheck, type GateFile, type GateKind, type Verdict } from "../src/gate-agent.ts";
import {
  buildToPr,
  closable,
  changeDir,
  designToBuild,
  folderFingerprint,
  merged,
  monitorEntry,
  pushedState,
  planToBuild,
  reviewClear,
  reviewEntry,
  runChecks,
  type GateRun,
  specFingerprint,
  type GateResult,
  type MergedResult,
} from "../src/gates.ts";
import { editAllowed, isChangeSpec, protectedTaskFile } from "../src/guard.ts";
import {
  cardBody,
  PULL_REQUESTS_EVENT,
  pushedPullRequests,
  type PullRequestLink,
} from "../src/card-body.ts";
import { pushGuard } from "../src/push-guard.ts";
import {
  clearPendingSwitch,
  parseModelRef,
  readPendingSwitch,
  readWorkerModel,
  writePendingSwitch,
  writeWorkerModel,
} from "../src/model-switch.ts";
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
  EFFORTS,
  parseBacklogTask,
  parseBrief,
  resolveRole,
  roleLabel,
  sessionName,
  type RoleTable,
} from "../src/roles.ts";
import {
  CONTINUE_OPTION,
  failedStatus,
  hasDeclined,
  NEXT_THREAD_STATUS,
  OFF_STATUS,
  recoveryQuestion,
  rememberDecline,
  RETRY_OPTION,
  setUpLifecycle,
  SETUP_FAILED_BLOCK,
  setupFailedSection,
  SETUP_OPTION,
  SETUP_QUESTION,
  SKIP_HOOKS_OPTION,
  type SetupResult,
} from "../src/setup.ts";
import { isStage, stageLabel, STAGES, transitionError, type Stage } from "../src/stages.ts";
import {
  findCheckout,
  TASK_FOLDER,
  planPath,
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
const WORKER_ROLE_NAMES = ["designer", "implementer", "reviewer", "babysitter"] as const;
const PARENT_FLAG = "pi-gui-parent-session";
const THREAD_MESSAGE_TYPE = "pi-gui.thread-message";
const TASK_STATE_TYPE = "lifecycle-task-state";
const TASK_KIND_FLAG = "pi-gui-task-kind";
const WORKFLOW_LEAD_FLAG = "pi-gui-workflow-lead";
const STARTED_BY_FLAG = "pi-gui-started-by";
const MODEL_PICKED_FLAG = "pi-gui-model-picked";
const EFFORT_PICKED_FLAG = "pi-gui-effort-picked";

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
  /** Programs that run `openspec` and `backlog`. Without them the bare names are run from PATH. */
  tools?: Tools;
}

function text(value: string) {
  return { content: [{ type: "text" as const, text: value }], details: {} };
}

/** Longest `summary` set_stage stores, counted after trimming. */
const SUMMARY_LIMIT = 800;

const WAIVED_LINE = "Scenario checks were waived by the user and were not run.";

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
function showStatus(ctx: ExtensionContext, status: string | undefined): void {
  if (!ctx.hasUI) return;
  const sessionId = ctx.sessionManager.getSessionId();
  setDockStage(sessionId, status);
  ctx.ui.setStatus(DOCK_STATUS_KEY, dockText(sessionId));
}

const kindLabel = (state: TaskState) => (state.kind === "plan" ? "Plan" : "Spec");

const hasOpenSpec = (dir: string) => existsSync(join(dir, "openspec", "config.yaml"));

function lifecycle(
  pi: ExtensionAPI,
  { prompt, roleTable }: Assets,
  exec: Exec,
  tools: Tools | undefined,
) {
  pi.registerFlag(PARENT_FLAG, {
    description: "Session id of the thread that started this one. Set by pi-gui for child threads.",
    type: "string",
  });
  pi.registerFlag(TASK_KIND_FLAG, {
    description:
      'Kind of the task a new thread starts: "plan", or anything else for a Spec task. Set by pi-gui.',
    type: "string",
  });
  pi.registerFlag(WORKFLOW_LEAD_FLAG, {
    description:
      "Session id of the epic workflow thread whose subtask this lead runs. Set by pi-gui.",
    type: "string",
  });
  pi.registerFlag(STARTED_BY_FLAG, {
    description: "Thread id of the thread whose start_thread call started this one. Set by pi-gui.",
    type: "string",
  });
  pi.registerFlag(MODEL_PICKED_FLAG, {
    description: "True when the user picked a model in New thread. Set by pi-gui.",
    type: "boolean",
  });
  pi.registerFlag(EFFORT_PICKED_FLAG, {
    description: "The effort the user picked in New thread. Set by pi-gui.",
    type: "string",
  });
  const hasFlag = (name: string): boolean => {
    const value = pi.getFlag(name);
    return typeof value === "string" && value.trim() !== "";
  };
  let place: Place | undefined;
  let assignment: Assignment = { kind: "none" };
  /** The workflow thread's session id when this thread leads a workflow subtask, else undefined. */
  const workflowThread = (): string | undefined => {
    const value = pi.getFlag(WORKFLOW_LEAD_FLAG);
    return typeof value === "string" &&
      value.trim() !== "" &&
      assignment.kind === "role" &&
      assignment.role === "lead"
      ? value.trim()
      : undefined;
  };
  const workflowLead = () => workflowThread() !== undefined;
  /**
   * The thread's decision settings now, and whether this thread decides by them: a task lead
   * outside an epic, or a thread pi-gui says runs a workflow. Asked for each call, never cached.
   */
  async function decider(ctx: ExtensionContext) {
    const policy = await askPolicy(pi.events, ctx.sessionManager.getSessionId());
    const decides =
      !workflowLead() &&
      ((assignment.kind === "role" && assignment.role === "lead") || policy.workflowThread);
    return {
      policy,
      decides,
      decide: (type: DecisionType, input: unknown, options?: readonly string[]): DecisionResult =>
        leadDecision(type, policy, decides, input, options),
      /** Puts the decision in the transcript. */
      post: (type: DecisionType, what: string, texts: DecisionTexts) =>
        pi.sendMessage(
          decisionMessage(type, policy.workflowThread ? "workflow-lead" : "lead", what, texts),
        ),
    };
  }
  type Decider = Awaited<ReturnType<typeof decider>>;
  const picked = (choice: string | undefined, question: string) =>
    `Picked "${choice}" on "${oneLine(question)}"`;
  const approvedWhat = (title: string) => `Approved: ${oneLine(title)}`;
  /** The settings the last run started with, for the Task state block. */
  let taskStatePolicy: { policy: Policy; decides: boolean } = {
    policy: ASK_POLICY,
    decides: false,
  };
  const leadInput = (params: unknown): unknown =>
    (params as { lead_decisions?: unknown })?.lead_decisions;
  let announced = false;
  let backlogRegistered = false;
  /** The open merge card, aborted when a new run starts. */
  let mergeCard: AbortController | undefined;
  /** Counts runs, so a settle whose `gh` call outlived it does not raise a card in a newer run. */
  let runs = 0;
  /** Counts monitor refreshes, so an older one that finishes late changes nothing. */
  let refreshes = 0;
  let typedInputs = 0;
  let replyAwaited = false;
  let replyRun: number | undefined;
  let lastCard: { question: string; option?: string; typedBefore: number } | undefined;
  let awaitedQuestion = "";
  const armReply = (
    run: number,
    card: { question: string; option?: string; typedBefore: number },
  ) => {
    if (replyRun !== run) lastCard = card;
    replyRun = run;
  };
  /** Roles of create_child_thread calls allowed but not yet answered, by tool call id. */
  const reserved = new Map<string, WorkerRole>();
  /** The setup is offered only before a thread's first run. */
  let firstRunDone = false;
  /** The last setup failure the user has not recovered from or opted out of. */
  let setupFailure: SetupResult | undefined;

  function failSetup(ctx: ExtensionContext, result: SetupResult): void {
    setupFailure = result;
    showStatus(ctx, failedStatus(result.report));
  }

  /** The status a thread shows when nothing is pending. */
  function restingStatus(p: Place): string | undefined {
    if (p.noOpenSpec) return OFF_STATUS;
    if (p.active) return `Stage: ${stageLabel(stateOf(p).stage)}`;
    return undefined;
  }

  function clearFailure(ctx: ExtensionContext, p: Place, status = restingStatus(p)): void {
    setupFailure = undefined;
    showStatus(ctx, status);
  }

  /**
   * Holds the run on the recovery card until a setup succeeds, the user opts out, or the card
   * closes. Closing the card (or stopping the run) is neither: the caller keeps the failure.
   */
  async function recover(
    ctx: ExtensionContext,
    dir: string,
    first: SetupResult,
    signal: AbortSignal | undefined,
  ): Promise<{ result?: SetupResult; optedOut: boolean }> {
    let failure = first;
    for (;;) {
      const options = [
        RETRY_OPTION,
        ...(failure.rolledBack ? [SKIP_HOOKS_OPTION] : []),
        CONTINUE_OPTION,
      ];
      const answer = await ctx.ui.select(recoveryQuestion(failure.report), options, { signal });
      if (answer === CONTINUE_OPTION) return { optedOut: true };
      if (answer !== RETRY_OPTION && !(answer === SKIP_HOOKS_OPTION && failure.rolledBack))
        return { optedOut: false };
      const result = await setUpLifecycle({ dir, skipHooks: answer === SKIP_HOOKS_OPTION }, exec);
      if (result.ok) return { result, optedOut: false };
      failure = result;
      failSetup(ctx, result);
    }
  }

  async function locate(ctx: ExtensionContext): Promise<Place> {
    const checkout = await findCheckout(ctx.cwd, exec);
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
    const head = await exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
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

  let progressTimer: ReturnType<typeof setInterval> | undefined;
  let progressStopped = false;
  let progressGeneration = 0;

  /** Replaces the stage text with the facts-based progress line. Never fails a run. */
  function refreshProgress(ctx: ExtensionContext): void {
    void (async () => {
      const generation = ++progressGeneration;
      try {
        const live = () =>
          !progressStopped &&
          ctx.hasUI &&
          place?.active &&
          !setupFailure &&
          dockStage(ctx.sessionManager.getSessionId())?.startsWith("Stage:");
        if (!live()) return;
        const root = place!.checkout.root;
        const state = stateOf(place!);
        const facts = await readProgressFacts(root, state, exec);
        if (live() && generation === progressGeneration)
          showStatus(ctx, progressLine(state, facts, Date.now()));
      } catch {
        // The progress line is a nicety; a failed refresh changes nothing.
      }
    })();
  }

  function showStage(ctx: ExtensionContext, stage: Stage): void {
    showStatus(ctx, `Stage: ${stageLabel(stage)}`);
    progressStopped = false;
    if (ctx.hasUI && !progressTimer) {
      progressTimer = setInterval(() => refreshProgress(ctx), PROGRESS_REFRESH_MS);
      progressTimer.unref?.();
    }
    refreshProgress(ctx);
  }

  pi.on("session_shutdown", () => {
    progressStopped = true;
    if (progressTimer) clearInterval(progressTimer);
    progressTimer = undefined;
  });

  /** Whether the backlog server is registered by an address an app gave, which it can lose. */
  let backlogViaApp = false;
  let listeningForLoss = false;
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
    backlogViaApp = false;
    let command = "backlog";
    let leadingArgs: string[] = [];
    if (tools) {
      command = tools.backlog.command;
      leadingArgs = tools.backlog.args;
    } else {
      // A GUI app started from the Dock has a short PATH, so resolve the binary through a login shell.
      const found = await exec("bash", ["-lc", "command -v backlog"], {
        cwd: p.checkout.primary,
      });
      command = found.stdout.trim() || "backlog";
    }
    const config = {
      command,
      args: [...leadingArgs, "mcp", "start"],
      // Pinned to the primary checkout: one shared backlog per repository, whatever worktree asks.
      env: { ...tools?.backlog.env, BACKLOG_CWD: p.checkout.primary },
      description: "Project backlog: ideas, roadmap and follow-ups as Backlog.md tasks.",
      exposure: "deferred",
    };
    // An app that runs MCP servers once for all its threads takes the offer and gives an address;
    // plain pi has no listener and starts the local command.
    const offer: { address?: Promise<{ url: string; headers: Record<string, string> }> } = {};
    pi.events.emit("pi-gui:shared-mcp-server", {
      name: "backlog",
      scope: "project",
      project: p.checkout.primary,
      config,
      accept: (given: Promise<{ url: string; headers: Record<string, string> }>) => {
        offer.address = given;
      },
    });
    let registration: Record<string, unknown> = config;
    if (offer.address) {
      try {
        const { url, headers } = await offer.address;
        const { command: _command, args: _args, env: _env, ...kept } = config;
        registration = { ...kept, url, headers };
        backlogViaApp = true;
        if (!listeningForLoss) {
          listeningForLoss = true;
          // The app says when its shared addresses are lost: stop using the old one at once and
          // register again, which waits for the new address or falls back to the local command.
          pi.events.on("pi-gui:shared-mcp-servers-lost", () => {
            if (!backlogViaApp) return;
            registerBacklog(p, true).catch((error: unknown) =>
              console.warn("[lifecycle] backlog MCP server not registered again:", error),
            );
          });
        }
      } catch (error) {
        console.warn(
          "[lifecycle] shared backlog MCP server unavailable, starting it locally:",
          error,
        );
      }
    }
    try {
      pi.registerMcpServer("backlog", registration as never);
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

  function nameLead(p: Place, workflowThread: boolean): void {
    if (assignment.kind !== "role" || assignment.role !== "lead") return;
    const state = stateOf(p);
    if (!state.taskName) {
      if (state.stage !== "discuss") return;
      const current = pi.getSessionName()?.trim();
      if (current && !current.startsWith("[Discuss] ")) pi.setSessionName(`[Discuss] ${current}`);
      return;
    }
    const wanted = sessionName(
      "lead",
      state.taskName,
      workflowThread && state.stage !== "done" ? undefined : state.stage,
      state.backlogTask,
      state.mergeReady,
      state.outcome,
      state.ciPending,
    );
    if (pi.getSessionName() !== wanted) pi.setSessionName(wanted);
  }

  const repositoryOf = (url: string | undefined): string | undefined =>
    url ? /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/pull\/\d+/.exec(url)?.[1] : undefined;

  /** Records the approval, tells pi-gui to queue the pull request and tells the lead. */
  function joinMergeQueue(
    ctx: ExtensionContext,
    root: string,
    latest: TaskState,
    pr: { number: number; url?: string; base?: string },
    options: {
      archive: boolean;
      origin: "card" | "workflow" | "lead";
      by?: "lead";
      note?: string;
    },
  ): void {
    const { mergeDeclined: _declined, ...undeclined } = latest;
    writeState(root, {
      ...undeclined,
      mergeApproval: {
        pr: pr.number,
        archive: options.archive,
        ...(options.by ? { by: options.by } : {}),
      },
    });
    pi.events.emit(MERGE_QUEUE_JOIN_EVENT, {
      sessionId: ctx.sessionManager.getSessionId(),
      pr: pr.number,
      url: pr.url ?? "",
      base: pr.base ?? "",
    });
    const lane = `${repositoryOf(pr.url) ?? "its repository"} into ${pr.base ?? "its base branch"}`;
    const who =
      options.origin === "card"
        ? `The user approved merging PR #${pr.number} from the merge card.`
        : options.origin === "lead"
          ? `Merging PR #${pr.number} is your decision, and you approved it.`
          : `The epic workflow approved merging PR #${pr.number} on the user's standing approval.`;
    pi.sendMessage(
      {
        customType: "merge-queued",
        content:
          `${who} It is in the merge queue for ${lane}. Do not merge until pi-gui tells you this task is at the head of the merge queue.` +
          (options.note ? `\n\nThe user added: ${options.note}` : ""),
        display: true,
      },
      { triggerTurn: options.note !== undefined },
    );
  }

  /**
   * Asks the user whether to merge, without waiting: awaiting would keep the lead's run going
   * until the card is answered. A Merge option records the user's approval, puts the pull request
   * in the merge queue and adds a visible `merge-queued` message, which starts a turn only with a
   * note. The card takes a note, which is not awaited either, so the app hands the typed text to
   * the card itself.
   */
  function offerMerge(
    ctx: ExtensionContext,
    number: number,
    body: string,
    located: { url?: string; base?: string },
  ): void {
    const heading = `PR #${number} is ready. Merge it?`;
    const card = new AbortController();
    mergeCard = card;
    let note: string | undefined;
    const options: ExtensionUIDialogOptions & {
      quickAnswer: true;
      quickAnswerProgress: Record<string, string>;
      onNote: (text: string) => void;
      decisionType: DecisionType;
    } = {
      signal: card.signal,
      decisionType: "merge",
      quickAnswer: true,
      quickAnswerProgress: {
        "Merge and archive": "Merging and archiving...",
        "Merge, keep open": "Merging...",
      },
      onNote: (text) => {
        note = text;
      },
    };
    const root = place?.checkout.root;
    void ctx.ui
      .select(
        body ? questionTitle(heading, body) : heading,
        ["Merge and archive", "Merge, keep open", "Not yet"],
        options,
      )
      .then(
        (choice) => {
          if (mergeCard === card) mergeCard = undefined;
          if (card.signal.aborted) return;
          if (choice === "Merge and archive" || choice === "Merge, keep open") {
            const latest = root ? readState(root) : undefined;
            if (latest?.mergeApproval?.pr === number && latest.mergeApproval.by !== "lead") return;
            if (!root || !latest) return;
            joinMergeQueue(
              ctx,
              root,
              latest,
              { number, ...located },
              { archive: choice === "Merge and archive", origin: "card", note },
            );
          } else if (choice === "Not yet") {
            const latest = root ? readState(root) : undefined;
            if (root && latest?.mergeApproval) {
              const { mergeApproval: _approval, ...rest } = latest;
              writeState(root, rest);
            }
            if (note) {
              pi.sendMessage(
                {
                  customType: "merge-not-yet",
                  content: `The user chose "Not yet" on the merge card for PR #${number} and wrote: ${note}`,
                  display: true,
                },
                { triggerTurn: true },
              );
            }
          }
        },
        (error: unknown) => {
          if (mergeCard === card) mergeCard = undefined;
          console.warn("[lifecycle] merge card failed:", error);
        },
      );
  }

  // The app pushes the thread's pull requests; the cards link the task's one.
  let pushedPrs: PullRequestLink[] = [];
  let ownSessionId: string | undefined;
  pi.events.on(PULL_REQUESTS_EVENT, (data) => {
    const list = ownSessionId ? pushedPullRequests(data, ownSessionId) : undefined;
    if (list) pushedPrs = list;
  });

  pi.on("session_start", async (_event, ctx) => {
    ownSessionId = ctx.sessionManager.getSessionId();
    place = await locate(ctx);
    restoreAssignment(ctx);
    firstRunDone = ctx.sessionManager
      .getEntries()
      .some((entry) => (entry as { type: string }).type === "message");
    muteIfWorker(ctx);
    if (place.noOpenSpec) showStatus(ctx, OFF_STATUS);
    await registerBacklog(place);
    if (place.active) showStage(ctx, stateOf(place).stage);
  });

  pi.on("agent_settled" as never, async (_event: unknown, ctx: ExtensionContext) => {
    place ??= await locate(ctx);
    if (
      place?.active &&
      assignment.kind === "role" &&
      assignment.role === "babysitter" &&
      stateOf(place).stage === "monitor"
    ) {
      pi.events.emit("pi-gui:parent-command", {
        sessionId: ctx.sessionManager.getSessionId(),
        command: "/lifecycle-merge-check",
      });
      return;
    }
    await settleMonitor(ctx);
  });

  pi.registerCommand("lifecycle-merge-check", {
    description: "Re-check the task's pull request: CI and Ready marks and the merge card.",
    handler: async (_args, ctx) => {
      if (!ctx.isIdle()) return;
      await settleMonitor(ctx);
    },
  });

  pi.registerCommand("lifecycle-merge-queue-left", {
    description:
      "pi-gui tells the lead that its task left the merge queue: the approval is cleared and the merge card comes back when the pull request is ready.",
    handler: async (args, ctx) => {
      place ??= await locate(ctx);
      if (!place?.active || assignment.kind !== "role" || assignment.role !== "lead") return;
      const root = place.checkout.root;
      const latest = readState(root);
      const approval = latest?.mergeApproval;
      if (!latest || !approval) return;
      const { mergeApproval: _approval, ...rest } = latest;
      const [kind, ...reason] = args.trim().split(/\s+/);
      writeState(root, { ...rest, mergeDeclined: approval.pr });
      const why = reason.join(" ");
      const content =
        kind === "off"
          ? `PR #${approval.pr} could not join the merge queue: ${why} Do not merge it. The merge card comes back when the pull request is ready.`
          : `The user removed PR #${approval.pr} from the merge queue. Do not merge it. The merge card comes back when the pull request is ready. If the user tells you to merge it again, call join_merge_queue.`;
      pi.sendMessage(
        { customType: "merge-queue-left", content, display: true },
        ctx.isIdle() ? { triggerTurn: true } : { triggerTurn: true, deliverAs: "steer" },
      );
    },
  });
  const leadMergeSafe = (number: number) =>
    `PR #${number} is open, not a draft and has no open blocking finding. The merge queue merges it only when every required check passed on a commit that holds the latest base.`;

  async function settleMonitor(ctx: ExtensionContext): Promise<void> {
    place ??= await locate(ctx);
    if (!place?.active || assignment.kind !== "role" || assignment.role !== "lead") return;
    const state = stateOf(place);
    if (state.stage !== "monitor" || !state.taskName) return;
    // Read before the refresh generation: nothing after the refresh awaits, so the newest refresh wins.
    const lead = workflowLead() ? undefined : await decider(ctx);
    const run = runs;
    const refresh = ++refreshes;
    const current = () => refresh === refreshes;
    const { name, ready, open, number, url, base } = await refreshMergeReady(
      place.checkout.root,
      state.taskName,
      state.stage,
      exec,
      current,
    );
    if (!current()) return;
    if (pi.getSessionName() !== name) pi.setSessionName(name);
    const root = place.checkout.root;
    const latest = readState(root);
    if (latest?.stage !== "monitor") return;
    if (number === undefined || run !== runs) return;
    // An approval stands while the task is in the queue, also after an eject.
    if (latest.mergeApproval?.pr === number && latest.mergeApproval.by !== "lead") return;
    const declined = latest.mergeDeclined === number;
    // A merge that is approved already waits in the queue for its checks: the queue looks every
    // 30 seconds, a lead only when a turn ends.
    if (workflowLead()) {
      if (open && !declined && reviewClear(root).ok)
        joinMergeQueue(
          ctx,
          root,
          latest,
          { number, url, base },
          { archive: false, origin: "workflow" },
        );
    } else if (lead?.decides && lead.policy.values.merge === "lead" && !declined) {
      if (open && latest.mergeApproval?.pr !== number && reviewClear(root).ok) {
        lead.post("merge", `Approved PR #${number} for merge by the lead's decision`, {
          why: leadMergeSafe(number),
          cost: "The user does not review the final diff before the merge.",
          impact: `The work lands on ${place.base ?? "the base branch"}.`,
        });
        joinMergeQueue(
          ctx,
          root,
          latest,
          { number, url, base },
          { archive: false, origin: "lead", by: "lead" },
        );
      }
    } else if (ready && ctx.hasUI && !mergeCard) {
      offerMerge(
        ctx,
        number,
        cardBody(
          pushedPrs,
          (latest ?? state).summary,
          number,
          (latest ?? state).checksWaived?.stage,
        ),
        { url, base },
      );
    }
  }

  // A new run in this thread (the user's message, a worker's report) closes an open merge card.
  pi.on("agent_start", async () => {
    runs += 1;
    mergeCard?.abort();
    mergeCard = undefined;
  });

  /** Sets the table's lead model and effort, except for what the user picked in New thread. */
  async function applyLeadModel(ctx: ExtensionContext): Promise<void> {
    const target = resolveRole("lead", roleTable);
    const modelPicked = pi.getFlag(MODEL_PICKED_FLAG) === true;
    const picked = pi.getFlag(EFFORT_PICKED_FLAG);
    const effort = (EFFORTS as readonly unknown[]).includes(picked) ? picked : target.effort;
    if (!modelPicked) {
      const model = ctx.modelRegistry.find(target.provider, target.modelId);
      if (!model || !(await pi.setModel(model))) {
        const primary = `${target.provider}/${target.modelId}`;
        const current = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : "the thread's model";
        pi.sendMessage({
          customType: "lifecycle-model-fallback",
          content: `The lead runs on ${current} because ${primary} is not available (no sign-in or unknown model). To use ${primary}, sign in with /login ${target.provider} and start a new thread.`,
          display: true,
        });
      }
    }
    // Set last: pi's setModel resets the effort to the default effort setting.
    pi.setThinkingLevel(effort as never);
  }

  /** Gives a thread in an active place its role from a message it receives. */
  async function assignRole(ctx: ExtensionContext, p: Place, input: string): Promise<void> {
    if (!p.active) return;
    if (assignment.kind === "helper") return;
    const parent = pi.getFlag(PARENT_FLAG);
    const isChild = typeof parent === "string" && parent !== "";
    const leadingChild = isChild && assignment.kind === "role" && assignment.role === "lead";
    if (assignment.kind === "role" && !leadingChild) return;
    let { assignment: next, brief } = nextAssignment(
      leadingChild ? { kind: "none" } : assignment,
      input,
      roleTable,
    );
    if (isChild && next.kind === "role" && !brief) {
      remember({ kind: "helper" });
      return;
    }
    if (isChild && next.kind === "role" && next.role === "lead") {
      next = {
        kind: "blocked",
        error:
          "This thread was started by another thread and cannot be the lead, so it has no role.",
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
      // A thread the user starts in a task worktree leads that task. It runs on the table's lead model and effort, except for what the user picked in New thread.
      if (!readState(p.checkout.root))
        writeState(p.checkout.root, {
          stage: "discuss",
          stageEnteredAt: Date.now(),
          ...(pi.getFlag(TASK_KIND_FLAG) === "plan" ? { kind: "plan" as const } : {}),
        });
      await applyLeadModel(ctx);
    }
    remember(next);
  }

  pi.on("input", async (event, ctx) => {
    if (event.source !== "extension") {
      typedInputs += 1;
      if (replyAwaited) {
        replyAwaited = false;
        armReply(event.streamingBehavior ? runs : runs + 1, {
          question: awaitedQuestion,
          typedBefore: typedInputs - 1,
        });
      }
    }
    place ??= await locate(ctx);
    if (place) await assignRole(ctx, place, firstUserText(ctx) ?? event.text ?? "");
    return { action: "continue" as const };
  });

  /** Brings an untouched worktree up to the primary checkout's HEAD. Anything else is left alone. */
  async function fastForward(p: Place): Promise<boolean> {
    const run = (cwd: string, args: string[]) => exec("git", args, { cwd });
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
      await rememberDecline(p.checkout.primary, exec);
      return {};
    }
    if (answer !== SETUP_OPTION) return {};
    const result = await setUpLifecycle({ dir: p.checkout.primary }, exec);
    if (result.ok) return afterSetup(ctx, p, input, result);
    failSetup(ctx, result);
    return settleRecovery(
      ctx,
      p,
      input,
      await recover(ctx, p.checkout.primary, result, ctx.signal),
    );
  }

  /** What follows a recovery card: a success, an opt-out, or a card closed without a choice. */
  async function settleRecovery(
    ctx: ExtensionContext,
    p: Place,
    input: string,
    outcome: { result?: SetupResult; optedOut: boolean },
  ): Promise<{ section?: string; notice?: string }> {
    if (outcome.result) {
      if (!p.noOpenSpec) {
        clearFailure(ctx, p);
        return { notice: `Lifecycle set up. ${outcome.result.report}` };
      }
      return afterSetup(ctx, p, input, outcome.result);
    }
    if (outcome.optedOut) {
      clearFailure(ctx, p);
      return {
        notice: "Lifecycle setup failed. The user chose to continue without the lifecycle.",
      };
    }
    // The model must not get a turn. This is not awaited: the run waits for this handler.
    ctx.abort();
    return { notice: `Lifecycle setup failed:\n${setupFailure?.report ?? ""}` };
  }

  async function afterSetup(
    ctx: ExtensionContext,
    p: Place,
    input: string,
    result: SetupResult,
  ): Promise<{ section?: string; notice?: string }> {
    setupFailure = undefined;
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

  const isWorkerRole = () => assignment.kind === "role" && assignment.role !== "lead";

  /** Applies the lead's confirmed model switch for this thread, then records the thread's model. */
  async function applyModelSwitch(ctx: ExtensionContext, p: Place): Promise<void> {
    if (!p.active || !isWorkerRole()) return;
    const root = p.checkout.root;
    const id = ctx.sessionManager.getSessionId();
    const pending = readPendingSwitch(root, id);
    if (pending) {
      clearPendingSwitch(root, id);
      const old = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : "unknown";
      const level = pi.getThinkingLevel();
      const ref = parseModelRef(pending.model);
      const found = ref ? ctx.modelRegistry.find(ref.provider, ref.modelId) : undefined;
      let ok = false;
      let why = "the model is unknown or has no sign-in in this thread";
      if (found) {
        try {
          ok = await pi.setModel(found);
        } catch (error) {
          why = error instanceof Error ? error.message : String(error);
        }
      }
      let now = level;
      if (ok) {
        pi.setThinkingLevel(level);
        now = pi.getThinkingLevel();
      }
      const switched = `The task lead switched this thread's model from ${old} to ${pending.model}. Reason: ${pending.reason}. `;
      pi.sendMessage({
        customType: "lifecycle-model-switch",
        content: ok
          ? now === level
            ? `${switched}Role, task and effort are unchanged.`
            : `${switched}Role and task are unchanged. Effort was ${level}; ${pending.model} does not support it, so this thread now runs at effort ${now}. Tell your lead in your report.`
          : `The task lead's switch to ${pending.model} failed: ${why}. This thread stays on ${old}. Reason given for the switch: ${pending.reason}. Tell your lead in your report.`,
        display: true,
      });
    }
    if (ctx.model) writeWorkerModel(root, id, `${ctx.model.provider}/${ctx.model.id}`);
  }

  pi.on("model_select", async (event, ctx) => {
    place ??= await locate(ctx);
    if (!place?.active || !isWorkerRole()) return;
    writeWorkerModel(
      place.checkout.root,
      ctx.sessionManager.getSessionId(),
      `${event.model.provider}/${event.model.id}`,
    );
  });

  function taskStateBlock(p: Place, state: TaskState, task: string | undefined): string {
    return [
      "# Task state",
      `- Stage: ${state.stage}`,
      `- Task: ${task ?? "(not named yet)"}`,
      `- Kind: ${kindLabel(state)}`,
      ...(state.checksWaived
        ? [
            `- Scenario checks: waived by the user in stage ${state.checksWaived.stage}. Run no tests locally. GitHub CI still runs them.`,
          ]
        : []),
      state.kind === "plan"
        ? `- Plan file: ${planPath(p.checkout.root)}`
        : `- OpenSpec change: ${state.change ? `openspec/changes/${state.change}/` : "(not created yet)"}`,
      `- Worktree: ${p.checkout.root}`,
      `- Primary checkout: ${p.checkout.primary}`,
      ...[scratchLine(p.checkout.root) ?? []].flat(),
      workersLine(p.checkout.root),
      ...(workflowLead() ? [`- Workflow thread: session id ${workflowThread()}`] : []),
      ...(taskStatePolicy.decides ? [youDecideLine(taskStatePolicy.policy) ?? []].flat() : []),
      p.base
        ? `- Pull requests target base branch \`${p.base}\` of the repository \`gh repo set-default --view\` prints. Always pass \`--base ${p.base}\`.`
        : "- The base branch for pull requests could not be determined. Ask the user which branch to target before opening one.",
    ].join("\n");
  }

  function currentTaskStateBlock(p: Place): string {
    const state = stateOf(p);
    const task = state.taskName ?? (assignment.kind === "role" ? assignment.task : undefined);
    return taskStateBlock(p, state, task);
  }

  function lastTaskState(ctx: ExtensionContext): string | undefined {
    const messages = ctx.sessionManager.buildSessionProjection().messages as {
      role?: string;
      customType?: string;
      content?: string | { type: string; text?: string }[];
    }[];
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!;
      if (m.role !== "custom" || m.customType !== TASK_STATE_TYPE) continue;
      if (typeof m.content === "string") return m.content;
      return (m.content ?? [])
        .map((part) => (part.type === "text" ? (part.text ?? "") : ""))
        .join("");
    }
    return undefined;
  }

  // A compaction inside a run can drop the Task state, and pi's retry skips before_agent_start.
  pi.on("context", async (event) => {
    if (!place?.active) return;
    const messages = event.messages as { role?: string; customType?: string }[];
    if (messages.some((m) => m.role === "custom" && m.customType === TASK_STATE_TYPE)) return;
    let at = 0;
    messages.forEach((m, i) => {
      if (m.role === "compactionSummary") at = i + 1;
    });
    const injected = {
      role: "custom",
      customType: TASK_STATE_TYPE,
      content: currentTaskStateBlock(place),
      display: false,
      timestamp: 0,
    };
    return { messages: [...messages.slice(0, at), injected, ...messages.slice(at)] as never };
  });

  pi.on("before_agent_start", async (event, ctx) => {
    place ??= await locate(ctx);
    if (!place) return;
    // pi raises no input event for a run that starts on a thread message. Only a thread pi-gui started for a task (a workflow subtask lead or a start_thread thread) takes its role from one.
    if (
      event.messageType === "custom" &&
      event.message.customType === THREAD_MESSAGE_TYPE &&
      (hasFlag(STARTED_BY_FLAG) || hasFlag(WORKFLOW_LEAD_FLAG))
    ) {
      await assignRole(ctx, place, firstUserText(ctx) ?? customMessageText(event.message.content));
    }
    await applyModelSwitch(ctx, place);
    {
      const { policy, decides } = await decider(ctx);
      taskStatePolicy = { policy, decides };
    }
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
    const input = event.messageType === "user" ? event.prompt : undefined;
    if (setupFailure) {
      if (ctx.hasUI && input !== undefined) {
        const outcome = await settleRecovery(
          ctx,
          place,
          input,
          await recover(ctx, place.checkout.primary, setupFailure, ctx.signal),
        );
        if (outcome.section) sections.push(outcome.section);
        setupNotice = outcome.notice;
      } else sections.push(setupFailedSection(setupFailure.report));
    }
    if (place.noOpenSpec) {
      if (!setupFailure) showStatus(ctx, OFF_STATUS);
      if (
        !setupFailure &&
        firstRun &&
        ctx.hasUI &&
        input !== undefined &&
        !parseBrief(input) &&
        !(await hasDeclined(place.checkout.primary, exec))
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
      if (assignment.kind === "role" && assignment.role === "designer" && state.understanding)
        sections.push(
          `# The user's confirmed understanding\nThe user confirmed this summary on a card before design started. It is your starting point. The brief adds the decisions made in discuss.\n\n${state.understanding}`,
        );
      if (assignment.kind === "helper") add("helper");
      if (workflowLead()) add("workflow-lead");
      add(backlogPrompt);
      if (place.hasBacklog && assignment.kind === "role" && assignment.role === "lead")
        add("lead-backlog");
      const block = currentTaskStateBlock(place);
      if (lastTaskState(ctx) !== block)
        pi.sendMessage(
          { customType: TASK_STATE_TYPE, content: block, display: false },
          { deliverAs: "nextTurn" },
        );
      if (assignment.kind === "blocked") {
        sections.push(
          `# Brief problem\n${assignment.error}\nThis thread kept its current model and has no role. Do no task work. Report this problem to your parent thread with send_message_to_thread and stop.`,
        );
        message = `Lifecycle: ${assignment.error} This thread kept its current model and has no role.`;
      } else if (assignment.kind === "role" && !announced) {
        const model = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : "unknown model";
        message = `Lifecycle: role ${roleLabel(assignment.role)}, kind ${kindLabel(state)}, model ${model}, effort ${ctx.thinkingLevel ?? "default"}, stage ${stageLabel(state.stage)}. Instructions in force: ${files.join(", ")}.`;
        announced = true;
      }
      nameLead(place, taskStatePolicy.policy.workflowThread);
      if (setupFailure) showStatus(ctx, failedStatus(setupFailure.report));
      else showStage(ctx, state.stage);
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
    const parentSession = pi.getFlag(PARENT_FLAG);
    const isChildThread = typeof parentSession === "string" && parentSession !== "";
    if (ctx.hasUI && !isChildThread && mayAskUser(place.active, assignment))
      add(place.hasBacklog ? "out-of-scope" : "out-of-scope-no-backlog");
    if (setupNotice) message = message ? `${setupNotice}\n\n${message}` : setupNotice;
    if (sections.length === 0) return;
    return {
      systemPrompt: `${event.systemPrompt}\n\n${sections.join("\n\n")}`,
      ...(message ? { message: { customType: "lifecycle", content: message, display: true } } : {}),
    };
  });

  // Set when the user chose to archive on a Merge or Done card; the app archives the task once
  // the run that applied Done has settled.
  let archiveAfterRun = false;

  pi.on("agent_settled", async (event, ctx) => {
    if (!archiveAfterRun) return;
    archiveAfterRun = false;
    if (event.aborted) return;
    pi.events.emit("pi-gui:archive-task", { sessionId: ctx.sessionManager.getSessionId() });
  });

  function workersLine(root: string): string {
    const workers = Object.entries(readWorkers(root));
    if (workers.length === 0) return "- Worker threads: there are no worker threads yet.";
    return [
      "- Worker threads (send later work to these with send_message_to_thread; a second thread for a role is refused):",
      ...workers.map(([role, worker]) => `  - ${role}: session id ${worker.sessionId}`),
    ].join("\n");
  }

  pi.on("tool_call", async (event, ctx) => {
    if (setupFailure && event.toolName !== "lifecycle_setup")
      return { block: true, terminate: true, reason: SETUP_FAILED_BLOCK };
    if (event.toolName === "create_child_thread") {
      place ??= await locate(ctx);
      if (!place?.active) return;
      if (assignment.kind === "helper")
        return {
          block: true,
          reason:
            "A helper thread starts no threads. Do the work yourself and report to your parent thread in your final reply.",
        };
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
    if (event.toolName === "propose_epic_plan") {
      place ??= await locate(ctx);
      if (!place?.active || stateOf(place).understanding?.trim()) return;
      return {
        block: true,
        reason:
          'Confirm the epic\'s understanding first: call set_stage with stage "discuss", a task_name and the understanding. The user confirms it on a card. Then call propose_epic_plan again.',
      };
    }
    if (event.toolName === "bash") {
      // No thread of a task pushes to a branch whose pull request is merged or closed.
      const command = (event.input as { command?: unknown } | undefined)?.command;
      if (typeof command !== "string") return;
      place ??= await locate(ctx);
      if (!place?.active) return;
      const reason = await pushGuard(command, ctx.cwd, exec);
      return reason ? { block: true, reason } : undefined;
    }
    if (event.toolName !== "edit" && event.toolName !== "write") return;
    place ??= await locate(ctx);
    if (!place?.active) return;
    const path = (event.input as { path?: unknown } | undefined)?.path;
    if (typeof path !== "string") return;
    const { stage, kind } = stateOf(place);
    const target = resolve(ctx.cwd, path);
    const role =
      assignment.kind === "role"
        ? assignment.role
        : assignment.kind === "helper"
          ? ("helper" as const)
          : undefined;
    if (editAllowed(stage, target, place.checkout.root, role, kind)) return;
    const rel = relative(place.checkout.root, target);
    const file = protectedTaskFile(rel);
    return {
      block: true,
      reason:
        file === "state.json"
          ? "The task state file changes only through the set_stage tool."
          : file === "checks.json"
            ? "The check ledger is written only by the lifecycle plugin, when a gate runs scenario checks."
            : file === "workers.json"
              ? "The worker record changes only through the lifecycle plugin, when a worker thread is created or can no longer be reached."
              : role === "helper"
                ? "A helper thread changes nothing in the task worktree. Write scratch files in a folder outside the worktree, and report to your parent thread."
                : role === "lead"
                  ? "The lead edits no files. Start a designer to write the spec, or an implementer to change anything else, and send the work to it."
                  : role === "designer" && isChangeSpec(rel)
                    ? "The user approved this change's specs. They change only in the review stage, where the lead records the change with amend_contract, or back in design. Report the spec change to the lead."
                    : role === "designer"
                      ? `The designer edits only openspec/ ${kind === "plan" ? `and the plan file (${relative(place.checkout.root, planPath(place.checkout.root))}) ` : ""}in the worktree. Files outside the worktree can be used for spikes. Anything else is for the implementer.`
                      : `Stage is ${stage}: only openspec/, backlog/ and ${TASK_FOLDER} can be edited before the design is approved. Finish the design, then call set_stage with stage "build".`,
    };
  });

  pi.on("tool_result", async (event, ctx) => {
    if (event.toolName === "propose_epic_plan") {
      place ??= await locate(ctx);
      if (!place?.active) return;
      nameLead(
        place,
        (await askPolicy(pi.events, ctx.sessionManager.getSessionId())).workflowThread,
      );
      return;
    }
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

  type ProgressUpdate = (update: {
    content: { type: "text"; text: string }[];
    details: undefined;
  }) => void;
  const progressTo =
    (onUpdate: ProgressUpdate | undefined) =>
    (progress: string): void =>
      onUpdate?.({ content: [{ type: "text", text: progress }], details: undefined });

  async function gateAgent(
    ctx: ExtensionContext,
    kind: GateKind,
    files: GateFile[],
    signal?: AbortSignal,
  ): Promise<Verdict> {
    const target = resolveRole("gate", roleTable);
    return runGateCheck(
      kind,
      files,
      async (question, callSignal) => {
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
            signal: callSignal,
          } as never,
        );
        return response.content
          .filter((c): c is { type: "text"; text: string } => c.type === "text")
          .map((c) => c.text)
          .join("\n");
      },
      { signal },
    );
  }

  /** The waiver line for a reply about a gate whose scenario checks were skipped, or "". */
  function waiverNote(p: Place, stage: Stage, state: TaskState): string {
    const checked = (stage === "pr" || stage === "monitor") && state.kind !== "plan";
    return checked && readState(p.checkout.root)?.checksWaived ? `\n${WAIVED_LINE}` : "";
  }

  /** The script part of the gate into `stage`. Returns undefined when that step has no gate. */
  async function scriptGate(
    p: Place,
    stage: Stage,
    state: TaskState,
    given: GateRun = {},
  ): Promise<GateResult | undefined> {
    const root = p.checkout.root;
    const run: GateRun = { ...given, waived: () => readState(root)?.checksWaived !== undefined };
    const needChange = (): GateResult => ({
      ok: false,
      failures: ['No OpenSpec change is set. Pass "change" to set_stage.'],
    });
    switch (stage) {
      case "build":
        if (state.kind === "plan") return planToBuild(root);
        return state.change ? designToBuild(root, state.change, exec) : needChange();
      case "pr":
        if (state.kind === "plan") return pushedState(root, exec);
        return state.change
          ? buildToPr(root, state.change, exec, state.approvedSpec, run)
          : needChange();
      case "review":
        return reviewEntry(root, exec);
      case "monitor":
        return monitorEntry(
          root,
          exec,
          state.kind !== "plan" && state.change
            ? { change: state.change, approvedSpec: state.approvedSpec }
            : undefined,
          run,
        );
      case "done":
        return merged(root, exec);
      default:
        return undefined;
    }
  }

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
      const result = await setUpBacklog({ dir, name: basename(dir), git: place.git }, exec);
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
      const result = await setUpLifecycle({ dir }, exec);
      let done = result;
      if (!result.ok) {
        failSetup(ctx, result);
        if (ctx.hasUI) {
          const outcome = await recover(ctx, dir, result, signal);
          if (outcome.optedOut) {
            clearFailure(ctx, place);
            return text(
              "The user chose to continue without the lifecycle. Do what they asked, without the lifecycle.",
            );
          }
          if (!outcome.result)
            return text(setupFailedSection(setupFailure?.report ?? result.report));
          done = outcome.result;
        } else return text(setupFailedSection(result.report));
      }
      clearFailure(ctx, place, place.noOpenSpec ? NEXT_THREAD_STATUS : restingStatus(place));
      return text(
        `${done.report}\nThreads started from now on in new task worktrees of this project run under the task lifecycle. This thread keeps running as it is.`,
      );
    },
  });

  pi.registerTool({
    name: "ask_user",
    label: "Ask the user",
    description:
      "Ask the user to decide between 2 to 4 concrete options. The question appears as a card above their message box, with your context as scrollable markdown and one row per option; the user can tick one and add text, or answer with text alone. The user has not read your tool calls or reasoning: the context is all they see. Use it whenever you need a decision from the user before you can go on. Do not use it for open questions that have no natural options.",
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
            "To show a screenshot or other image, embed it in this context as a markdown image with its absolute path, like ![alt](/absolute/path.png); it shows inline in the card and opens full size on click. Do not point the user to a folder, and do not refer to images earlier in the thread: the card covers the thread, so the user cannot see them while deciding. Wrap a path that has spaces in angle brackets: ![alt](</path/with space.png>).",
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
        answer_to_reply: {
          type: "string",
          description:
            "Your answer to what the user said in their reply to your last question. Required after the user replied to a question in this run. It is shown first on the card, before the context.",
        },
        topic: {
          type: "string",
          enum: ["question", "out-of-scope"],
          description:
            'What the question is about: "out-of-scope" for a finding outside the current task, otherwise "question" (the default).',
        },
        lead_decisions: leadDecisionsSchema(["question", "understanding", "backlog"]),
        ask_reason: {
          type: "string",
          description:
            "Only when the question's decision type is set to Lead decides for this thread and you ask the user anyway: why the user must answer it themselves, in one sentence. The card then shows, with this reason on it. Use it only when the answer is the user's own to give: their taste, or something they said they want to decide or confirm themselves. Leave it out in every other case.",
        },
      },
      required: ["question", "context", "options"],
    } as never,
    async execute(_id, params, signal, _onUpdate, ctx) {
      const { question, context, options, answer_to_reply, topic, ask_reason } = params as {
        question?: unknown;
        context?: unknown;
        options?: unknown;
        answer_to_reply?: unknown;
        topic?: unknown;
        ask_reason?: unknown;
      };
      place ??= await locate(ctx);
      if (!mayAskUser(place?.active === true, assignment))
        return text(
          "Workers do not ask the user. Put the question to your lead with send_message_to_thread and end your turn.",
        );
      const answerToReply =
        typeof answer_to_reply === "string" && answer_to_reply.trim() ? answer_to_reply : undefined;
      if (!workflowLead() && replyRun === runs && answerToReply === undefined)
        return text(
          answerReplyFirst(
            lastCard!.question,
            lastCard!.option,
            typedInputs !== lastCard!.typedBefore,
          ),
        );
      const error = askError(question, context, options);
      if (error) return text(error);
      const labels = (options as string[]).map((option) => option.trim());
      const decider_ = await decider(ctx);
      const decisionType = askDecisionType(
        topic,
        place?.active === true && assignment.kind === "role" ? stateOf(place).stage : undefined,
        decider_.policy.workflowThread,
      );
      const askReason = askReasonOf(decisionType, decider_.policy, decider_.decides, ask_reason);
      const verdict: DecisionResult = askReason
        ? { ask: true }
        : decider_.decide(decisionType, leadInput(params), labels);
      if ("refusal" in verdict) return text(`${verdict.refusal} ${ASK_REASON_HINT}`);
      if ("decision" in verdict) {
        decider_.post(
          decisionType,
          picked(verdict.decision.choice, question as string),
          verdict.decision,
        );
        return text(
          `You decided "${oneLine(question as string)}" with: ${verdict.decision.choice}. The decision is in the transcript.`,
        );
      }
      if (!ctx.hasUI)
        return text(
          "This thread cannot show a question card. Ask the question in your reply instead, listing the options, and end your turn.",
        );
      const title = questionTitle(
        question as string,
        context as string,
        answerToReply,
        askReason ? { label: DECISION_LABELS[decisionType], reason: askReason } : undefined,
      );
      if (!workflowLead()) {
        replyAwaited = false;
        replyRun = undefined;
      }
      const typedBefore = typedInputs;
      // The signal closes the card when the run is stopped.
      const answer = await ctx.ui.select(title, labels, {
        signal,
        askUser: true,
        decisionType,
      } as ExtensionUIDialogOptions);
      if (!workflowLead()) {
        if (answer !== undefined || typedInputs !== typedBefore)
          armReply(runs, { question: question as string, option: answer, typedBefore });
        else {
          awaitedQuestion = question as string;
          replyAwaited = true;
        }
      }
      return text(
        answerText(oneLine(question as string), answer, workflowLead() ? "workflow" : "user"),
      );
    },
  });

  pi.registerTool({
    name: "join_merge_queue",
    label: "Join merge queue",
    description:
      "Put the task's open pull request in the merge queue. Use it when the user types \"merge\" or asks to merge. Only the task lead may call it, and only in the monitor stage. It records the user's approval; pi-gui tells you when the task is at the head of the queue. Do not merge before that.",
    parameters: {
      type: "object",
      properties: {
        archive: {
          type: "boolean",
          description: "Archive the thread when the task is done. Default false.",
        },
      },
    } as never,
    async execute(_id, params, _signal, _onUpdate, ctx) {
      place ??= await locate(ctx);
      if (!place?.active) return text("The task lifecycle is not active in this folder.");
      if (assignment.kind !== "role" || assignment.role !== "lead")
        return text(
          "Only the task lead joins the merge queue. Report to your parent thread instead. Nothing was changed.",
        );
      const root = place.checkout.root;
      const state = stateOf(place);
      if (state.stage !== "monitor")
        return text(
          `The merge queue is only for the monitor stage, and the stage is ${state.stage}. Nothing was changed.`,
        );
      const result = await exec("gh", ["pr", "view", "--json", "number,state,url,baseRefName"], {
        cwd: root,
        timeoutMs: 30_000,
      });
      let pr: { number?: unknown; state?: unknown; url?: unknown; baseRefName?: unknown } | null =
        null;
      try {
        pr = result.code === 0 ? JSON.parse(result.stdout) : null;
      } catch {
        pr = null;
      }
      if (!pr || pr.state !== "OPEN" || typeof pr.number !== "number")
        return text(
          "The branch has no open pull request, so there is nothing to queue. Nothing was changed.",
        );
      const latest = readState(root);
      if (latest?.stage !== "monitor")
        return text("The task left the monitor stage meanwhile. Nothing was changed.");
      const url = typeof pr.url === "string" ? pr.url : undefined;
      const base = typeof pr.baseRefName === "string" ? pr.baseRefName : undefined;
      const archive = (params as { archive?: unknown }).archive === true;
      const { mergeDeclined: _declined, ...undeclined } = latest;
      writeState(root, { ...undeclined, mergeApproval: { pr: pr.number, archive } });
      pi.events.emit(MERGE_QUEUE_JOIN_EVENT, {
        sessionId: ctx.sessionManager.getSessionId(),
        pr: pr.number,
        url: url ?? "",
        base: base ?? "",
      });
      return text(
        `PR #${pr.number} is in the merge queue for ${repositoryOf(url) ?? "its repository"} into ${base ?? "its base branch"}. Do not merge until pi-gui tells you this task is at the head.`,
      );
    },
  });

  const stageParam = { type: "string", enum: [...STAGES], description: "The stage to move to." };

  pi.registerTool({
    name: "check_gate",
    label: "Check gate",
    description:
      "Run the script checks of the gate into a stage without changing the stage. Use it to see what still fails before calling set_stage.",
    parameters: { type: "object", properties: { stage: stageParam }, required: ["stage"] } as never,
    async execute(_id, params, signal, onUpdate, ctx) {
      place ??= await locate(ctx);
      if (!place?.active) return text("The task lifecycle is not active in this folder.");
      const stage = (params as { stage?: unknown }).stage;
      if (!isStage(stage)) return text(`Unknown stage. Stages: ${STAGES.join(", ")}.`);
      const gate = await scriptGate(place, stage, stateOf(place), {
        signal,
        onProgress: progressTo(onUpdate),
      });
      if (signal?.aborted) return text("The run was stopped. The gate was not checked to the end.");
      refreshProgress(ctx);
      if (!gate) return text(`The step into ${stage} has no script gate.`);
      const waived = waiverNote(place, stage, stateOf(place));
      return text(
        `${gateText(`Gate into ${stage}`, gate)}${waived}\nThe independent checklist check and the user's approval run only in set_stage.`,
      );
    },
  });

  let setStageQueue: Promise<unknown> = Promise.resolve();
  pi.registerTool({
    name: "set_stage",
    label: "Set stage",
    description:
      "Move the task to another lifecycle stage. Runs that step's gate first and refuses when the gate fails. Only the task lead may call it. Moving to done asks the user on a Done card, unless the user already approved it with a Merge option on the merge card.",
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
          description:
            "OpenSpec change name (kebab-case folder under openspec/changes/). For Spec tasks only; a Plan task has no change.",
        },
        backlog_task: {
          type: "string",
          description:
            "ID of the backlog task this work comes from, for example TASK-77. Shown in thread titles and the sidebar. Kept on later calls.",
        },
        outcome: {
          type: "string",
          enum: ["completed", "closed"],
          description:
            'Only with stage "done", to end without a merged pull request: "completed" when the goal was reached with nothing to merge, "closed" when the task was dropped or its proof of concept failed. Needs "reason". Leave it out when the pull request was merged.',
        },
        reason: {
          type: "string",
          description:
            "Why the task ended without merging (required with an outcome), or why an approved spec is reopened (required with stage discuss or design after the user approved the design). The user sees the second kind on the next approval card.",
        },
        summary: {
          type: "string",
          description:
            'Recap for the user, shown under the pull request link on the merge card (stage "monitor") and the Done card (stage "done"): what was achieved, the backlog task, and every backlog change. Markdown, at most 800 characters. Required when entering monitor and when entering done. Any call with a summary replaces the stored one.',
        },
        understanding: {
          type: "string",
          description:
            "Required when moving from discuss to design: your understanding summary, in markdown. The user confirms it on a card; only a yes moves the task to design, and the plugin gives the confirmed text to the designer.",
        },
        lead_decisions: leadDecisionsSchema(["backlog", "understanding", "design", "done"]),
      },
      required: ["stage"],
    } as never,
    // Calls in one parallel batch run one after another, so each reads the state the last one wrote.
    execute(_id, params, signal, onUpdate, ctx) {
      const run = setStageQueue.then(() => setStage(params, signal, ctx, onUpdate));
      setStageQueue = run.catch(() => undefined);
      return run;
    },
  });

  pi.registerTool({
    name: "switch_task_kind",
    label: "Switch task kind",
    description:
      "Ask the user to switch this task to a Plan or back to a Spec, in discuss or design. Shows a confirm card with your reason. Only the user's confirmation switches the kind. The existing designer is reused. Only the task lead may call it.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["spec", "plan"], description: "The kind to switch to." },
        reason: { type: "string", description: "Why the task should switch, shown to the user." },
        lead_decisions: leadDecisionsSchema(["task_kind"]),
      },
      required: ["kind", "reason"],
    } as never,
    execute(_id, params, signal, _onUpdate, ctx) {
      const run = setStageQueue.then(() => switchTaskKind(params, signal, ctx));
      setStageQueue = run.catch(() => undefined);
      return run;
    },
  });

  pi.registerTool({
    name: "waive_checks",
    label: "Waive scenario checks",
    description:
      "Ask the user to stop running tests locally for this task, on a confirm card. Only the user's confirm records the waiver; it lasts for the rest of the task. Then no scenario check runs in any gate, in check_gate or in amend_contract, and the other gate parts still run. GitHub CI still runs. Use it only when the user asks to wrap up or to stop running tests locally. Only the task lead may call it.",
    parameters: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description: "Why the checks are waived, in the user's words. Shown to the user.",
        },
        lead_decisions: leadDecisionsSchema(["waive_checks"]),
      },
      required: ["reason"],
    } as never,
    execute(_id, params, signal, _onUpdate, ctx) {
      const run = setStageQueue.then(() => waiveChecks(params, signal, ctx));
      setStageQueue = run.catch(() => undefined);
      return run;
    },
  });

  pi.registerTool({
    name: "switch_worker_model",
    label: "Switch worker model",
    description:
      "Ask the user to switch one of your worker threads (designer, implementer, reviewer or babysitter) to another model, at any stage, with a reason. Shows a confirm card with the worker, its current model, the proposed model and the reason. Only the user's yes switches it; the worker runs on the new model from its next run and keeps its role, task and effort. Only the task lead may call it.",
    parameters: {
      type: "object",
      properties: {
        worker: {
          type: "string",
          enum: ["designer", "implementer", "reviewer", "babysitter"],
          description: "The worker's role.",
        },
        model: {
          type: "string",
          description:
            "The model to switch to, as provider/model-id, for example claude-bridge/claude-opus-5-5.",
        },
        reason: { type: "string", description: "Why the worker should switch, shown to the user." },
        lead_decisions: leadDecisionsSchema(["worker_model"]),
      },
      required: ["worker", "model", "reason"],
    } as never,
    execute(_id, params, signal, _onUpdate, ctx) {
      return switchWorkerModel(params, signal, ctx);
    },
  });

  async function switchWorkerModel(
    params: unknown,
    signal: AbortSignal | undefined,
    ctx: ExtensionContext,
  ) {
    place ??= await locate(ctx);
    if (!place?.active) return text("The task lifecycle is not active in this folder.");
    if (assignment.kind !== "role" || assignment.role !== "lead")
      return text(
        "Only the task lead switches a worker's model. Report to your parent thread instead. Nothing changed.",
      );
    const { worker, model, reason } = params as {
      worker?: unknown;
      model?: unknown;
      reason?: unknown;
    };
    const why = typeof reason === "string" ? reason.trim() : "";
    if (!why) return text('switch_worker_model needs a "reason". Nothing changed.');
    const root = place.checkout.root;
    if (typeof worker !== "string" || !(WORKER_ROLE_NAMES as readonly string[]).includes(worker))
      return text(
        `\`${String(worker)}\` is not a worker. Name one of designer, implementer, reviewer, babysitter. Nothing changed.`,
      );
    const role = worker as WorkerRole;
    const record = readWorkers(root)[role];
    if (!record) return text(`There is no ${worker} worker in this task. Nothing changed.`);
    const modelText = typeof model === "string" ? model.trim() : "";
    const ref = parseModelRef(modelText);
    if (!ref) return text("Write the model as `provider/model-id`. Nothing changed.");
    const found = ctx.modelRegistry.find(ref.provider, ref.modelId);
    if (!found) return text(`Model \`${modelText}\` is not known. Nothing changed.`);
    if (!ctx.modelRegistry.hasConfiguredAuth(found))
      return text(
        `Model \`${modelText}\` has no sign-in. The user can sign in with /login ${ref.provider}. Nothing changed.`,
      );
    const lead = await decider(ctx);
    const verdict = lead.decide("worker_model", leadInput(params));
    if ("refusal" in verdict) return text(verdict.refusal);
    const deciding = "decision" in verdict;
    if (!deciding && !ctx.hasUI)
      return text(
        "The user must confirm a model switch on a card, and no UI is available. Nothing changed.",
      );
    const label = roleLabel(role);
    const current = readWorkerModel(root, record.sessionId) ?? "unknown";
    const title = `Switch the ${label} to ${modelText}?`;
    const approved = deciding
      ? true
      : await ctx.ui.confirm(
          title,
          [
            `Worker: ${label} (session id ${record.sessionId})`,
            `Current model: ${current}`,
            `Proposed model: ${modelText}`,
            `Reason: ${why}`,
            "The worker keeps its role and task, and its effort where the new model supports it. The new model applies from its next run.",
          ].join("\n"),
          { signal, decisionType: "worker_model" } as ExtensionUIDialogOptions,
        );
    if (!approved || signal?.aborted)
      return text(
        `The user declined the switch. The ${label} stays on ${current}. Nothing changed.`,
      );
    writePendingSwitch(root, record.sessionId, { model: modelText, reason: why });
    if (deciding) lead.post("worker_model", approvedWhat(title), verdict.decision);
    return text(
      `${deciding ? "You decided to switch." : "The user confirmed."} The ${label} (session id ${record.sessionId}) runs on ${modelText} from its next run, with the same role and task, and the same effort where the new model supports it. If it is idle, send it a message with send_message_to_thread to start that run. Tell the user in this thread, and name this switch in the summary for the merge card.`,
    );
  }

  pi.registerTool({
    name: "amend_contract",
    label: "Amend contract",
    description:
      "Record a change to the approved contract during review, without leaving review. Only the task lead may call it, only in the review stage, after the implementer has pushed the fixes. In a Spec task it runs an independent check of the amendment and the checks of added and changed scenarios only, then asks the user on a card that shows only the changes since approval. In a Plan task it asks with the plan diff.",
    parameters: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description: "Why the contract changes, in one or two sentences. Shown to the user.",
        },
        lead_decisions: leadDecisionsSchema(["amendment"]),
      },
      required: ["reason"],
    } as never,
    execute(_id, params, signal, _onUpdate, ctx) {
      const run = setStageQueue.then(() => amendContract(params, signal, ctx));
      setStageQueue = run.catch(() => undefined);
      return run;
    },
  });

  async function amendContract(
    params: unknown,
    signal: AbortSignal | undefined,
    ctx: ExtensionContext,
  ) {
    place ??= await locate(ctx);
    if (!place?.active) return text("The task lifecycle is not active in this folder.");
    if (assignment.kind !== "role" || assignment.role !== "lead")
      return text("Only the task lead amends the contract. Report to your parent thread instead.");
    const reason =
      typeof (params as { reason?: unknown }).reason === "string"
        ? (params as { reason: string }).reason.trim()
        : "";
    if (!reason)
      return text('amend_contract needs a "reason": why the contract changes. Nothing changed.');
    const root = place.checkout.root;
    const state = stateOf(place);
    if (state.stage !== "review")
      return text(
        `The contract is amended only in the review stage. The stage is ${state.stage}. Nothing changed.`,
      );
    const fallback =
      'Call set_stage with stage "design" and a "reason" that tells the user why the approved contract must change, then build again.';
    const lead = await decider(ctx);
    const decided = lead.decide("amendment", leadInput(params));
    if ("refusal" in decided) return text(decided.refusal);
    const deciding = "decision" in decided;
    if (!deciding && !ctx.hasUI)
      return text("The user must approve the contract change on a card, and no UI is available.");
    const taskName = state.taskName ?? "task";

    if (state.kind === "plan") {
      const copyPath = approvedPlanPath(root);
      if (!existsSync(copyPath))
        return text(`There is no saved copy of the approved plan. ${fallback} Nothing changed.`);
      const now = readFileSync(planPath(root), "utf8");
      const before = `${withoutFixRounds(readFileSync(copyPath, "utf8")).trimEnd()}\n`;
      const after = `${withoutFixRounds(now).trimEnd()}\n`;
      if (before === after) return text("The plan matches the approved one: nothing to amend.");
      const diff = await planDiff(before, after, exec);
      const planOptions: ExtensionUIDialogOptions & { tabs: unknown; decisionType: string } = {
        signal,
        tabs: [planChangesTab(reason, before, after, diff)],
        decisionType: "amendment",
      };
      const planTitle = `Approve plan change: ${taskName}?`;
      const approvedChange = deciding
        ? true
        : await ctx.ui.confirm(planTitle, `${reason}\n\n${diff}`, planOptions);
      if (!approvedChange)
        return text(
          "The user did not approve the contract change. The stage stays review. If a reply from them follows as a message, act on it. Otherwise ask what to change.",
        );
      if (readFileSync(planPath(root), "utf8") !== now)
        return text(
          "The plan changed while the card was open. Nothing changed. Call amend_contract again.",
        );
      if (signal?.aborted) return text("The run was stopped. Nothing changed.");
      saveApprovedPlan(root, now);
      if (deciding) lead.post("amendment", approvedWhat(planTitle), decided.decision);
      return text(
        `${deciding ? "You decided to approve" : "The user approved"} the plan change. The stage stays review.`,
      );
    }

    const change = state.change;
    if (!change || state.approvedSpec === undefined)
      return text(`The task has no approved design to amend. ${fallback} Nothing changed.`);
    const snapshot = snapshotChange(root, change);
    try {
      snapshotApprovedCopy(root, change, snapshot);
      if (folderFingerprint(approvedCopyDir(snapshot, change)) !== state.approvedSpec)
        return text(
          `The saved copy of the approved specs is missing or does not match what the user approved, so the changes cannot be trusted. ${fallback} Nothing changed.`,
        );
      const shownDir = changeDir(snapshot, change);
      const shown = readContractTexts(snapshot, change);
      const fingerprint = specFingerprint(snapshot, change);
      if (fingerprint === state.approvedSpec)
        return text("The specs and the review bar match the approved ones: nothing to amend.");
      const report: string[] = [];
      const script = await designToBuild(snapshot, change, exec, { reviewBar: false });
      report.push(gateText("Script gate", script));
      if (!script.ok) return text(`${report.join("\n")}\nNothing changed.`);
      const amendment = amendmentChanges(snapshot, change, shownDir);
      const verdict = await gateAgent(
        ctx,
        "amendment",
        amendmentFiles(snapshot, change, shownDir, amendment.gateText),
      );
      report.push(verdictText("Independent amendment check", verdict));
      if (!verdict.pass) return text(`${report.join("\n")}\nNothing changed.`);
      const failures = await runChecks(root, amendment.checked, exec, {
        waived: () => readState(root)?.checksWaived !== undefined,
      });
      if (readState(root)?.checksWaived) report.push(WAIVED_LINE);
      if (failures.length)
        return text(`${report.join("\n")}\n${failures.join("\n")}\nNothing changed.`);
      const changes = designChanges(snapshot, change, reason, shownDir);
      if (!changes)
        return text(
          `The saved copy of the approved specs cannot be read. ${fallback} Nothing changed.`,
        );
      const options: ExtensionUIDialogOptions & { tabs: unknown; decisionType: string } = {
        signal,
        tabs: [changes.tab],
        decisionType: "amendment",
      };
      const amendTitle = `${DESIGN_APPROVAL_TITLE_PREFIX}${taskName} (changed since approval)`;
      const approved = deciding
        ? true
        : await ctx.ui.confirm(amendTitle, changes.tab.markdown, options);
      if (!approved)
        return text(
          `${report.join("\n")}\nThe user did not approve the contract change. The stage stays review. If a reply from them follows as a message, act on it. Otherwise ask what to change.`,
        );
      if (!sameTexts(readContractTexts(root, change), shown))
        return text(
          `${report.join("\n")}\nThe specs changed while the card was open. Nothing changed. Call amend_contract again.`,
        );
      const latest = stateOf(place);
      if (
        signal?.aborted ||
        latest.stage !== state.stage ||
        latest.change !== state.change ||
        latest.approvedSpec !== state.approvedSpec
      )
        return text(
          `${report.join("\n")}\nThe task changed or the run was stopped while this call was running. Nothing changed. Read Task state and call amend_contract again if it is still needed.`,
        );
      try {
        saveApprovedCopy(root, change, shown);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return text(
          `${report.join("\n")}\nThe approved copy of the specs could not be saved: ${message}. Nothing was written. The amendment is not recorded. Fix the cause and call amend_contract again.`,
        );
      }
      try {
        writeState(root, { ...latest, approvedSpec: fingerprint });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        let restored: string;
        try {
          restoreApprovedCopy(root);
          restored = "The earlier approved copy was put back.";
        } catch (restoreError) {
          const restoreMessage =
            restoreError instanceof Error ? restoreError.message : String(restoreError);
          restored = `The earlier approved copy could not be put back: ${restoreMessage}.`;
        }
        return text(
          `${report.join("\n")}\nThe task state could not be written: ${message}. ${restored} The amendment is not recorded. Fix the cause and call amend_contract again.`,
        );
      }
      if (deciding) lead.post("amendment", approvedWhat(amendTitle), decided.decision);
      report.push(
        `${deciding ? "You decided to approve" : "The user approved"} the contract change. The stage stays review.`,
      );
      return text(report.join("\n"));
    } finally {
      rmSync(snapshot, { recursive: true, force: true });
    }
  }

  async function switchTaskKind(
    params: unknown,
    signal: AbortSignal | undefined,
    ctx: ExtensionContext,
  ) {
    place ??= await locate(ctx);
    if (!place?.active) return text("The task lifecycle is not active in this folder.");
    if (assignment.kind !== "role" || assignment.role !== "lead")
      return text(
        "Only the task lead asks to switch the kind. Report to your parent thread instead.",
      );
    const { kind, reason } = params as { kind?: unknown; reason?: unknown };
    if (kind !== "spec" && kind !== "plan")
      return text("The kind must be `spec` or `plan`. The task state is unchanged.");
    const root = place.checkout.root;
    const current = stateOf(place);
    const toPlan = kind === "plan";
    const label = (plan: boolean) => (plan ? "Plan" : "Spec");
    if ((current.kind === "plan") === toPlan)
      return text(`The task is already a ${label(toPlan)}. The task state is unchanged.`);
    const beforeBuild = (stage: Stage) => stage === "discuss" || stage === "design";
    if (!beforeBuild(current.stage))
      return text(
        `The design is already approved (stage ${current.stage}), so the kind can no longer change. The task state is unchanged.`,
      );
    const why = typeof reason === "string" ? reason.trim() : "";
    if (!why) return text('A switch needs a "reason". The task state is unchanged.');
    const lead = await decider(ctx);
    const verdict = lead.decide("task_kind", leadInput(params));
    if ("refusal" in verdict) return text(verdict.refusal);
    const deciding = "decision" in verdict;
    if (!deciding && !ctx.hasUI)
      return text(
        "Switching the kind needs the user's confirmation in the app, and this thread has no UI. The task state is unchanged.",
      );
    const meaning = toPlan
      ? `A Plan task has no OpenSpec change and nothing goes to \`openspec/specs\`.${current.change ? ` The draft in \`openspec/changes/${current.change}/\` will be folded into the plan and deleted.` : ""}`
      : "A Spec task gets an OpenSpec change whose specs are merged into `openspec/specs`. The plan file stays on disk as input only.";
    const title = `Switch this task to a ${label(toPlan)}?`;
    const approved = deciding
      ? true
      : await ctx.ui.confirm(title, `${why}\n\n${meaning}`, {
          signal,
          decisionType: "task_kind",
        } as ExtensionUIDialogOptions);
    const stays = label(!toPlan);
    if (!approved || signal?.aborted)
      return text(
        `The user did not switch the task: it stays a ${stays}. Do not ask again unless the user asks you to.`,
      );
    // The card can stay open for a while, so the state is read again.
    const latest = stateOf(place);
    if ((latest.kind === "plan") !== !toPlan || !beforeBuild(latest.stage))
      return text("The task changed while the card was open. The task state is unchanged.");
    const {
      change: _change,
      approvedSpec: _spec,
      reworkReason: _reason,
      kind: _kind,
      ...kept
    } = latest;
    writeState(root, toPlan ? { ...kept, kind: "plan" } : kept);
    if (deciding) lead.post("task_kind", approvedWhat(title), verdict.decision);
    const designer = readWorkers(root).designer;
    const reuse = designer
      ? `The existing designer is session id ${designer.sessionId}. Send the switch to it with send_message_to_thread and do not start a second designer.`
      : "There is no designer yet; start one if the work needs it.";
    return text(
      toPlan
        ? `${deciding ? "You decided" : "The user confirmed"}: the task is now a Plan. The plan file is ${planPath(root)}. ${reuse} The designer writes the plan and deletes the draft change folder. Then call set_stage with stage build.`
        : `${deciding ? "You decided" : "The user confirmed"}: the task is now a Spec. Call set_stage at the current stage (${latest.stage}) with a \`change\` name. ${reuse} The designer writes the OpenSpec change from the plan, using the plan only as input; the plan file stays on disk and no gate uses it.`,
    );
  }

  async function waiveChecks(
    params: unknown,
    signal: AbortSignal | undefined,
    ctx: ExtensionContext,
  ) {
    place ??= await locate(ctx);
    if (!place?.active) return text("The task lifecycle is not active in this folder.");
    if (assignment.kind !== "role" || assignment.role !== "lead")
      return text(
        "Only the task lead waives the checks. Report to your parent thread instead. The task state is unchanged.",
      );
    const reason =
      typeof (params as { reason?: unknown }).reason === "string"
        ? (params as { reason: string }).reason.trim()
        : "";
    if (!reason) return text('A waiver needs a "reason". The task state is unchanged.');
    const lead = await decider(ctx);
    const verdict = lead.decide("waive_checks", leadInput(params));
    if ("refusal" in verdict) return text(verdict.refusal);
    const deciding = "decision" in verdict;
    if (!deciding && !ctx.hasUI)
      return text(
        "Waiving the checks needs the user's confirmation in the app, and this thread has no UI. The task state is unchanged.",
      );
    const root = place.checkout.root;
    const task = stateOf(place).taskName ?? assignment.task ?? "this task";
    const title = `Stop running tests locally for ${task}?`;
    const approved = deciding
      ? true
      : await ctx.ui.confirm(
          title,
          `${reason}\n\nNo scenario check will run on this machine for the rest of the task: not in the gates, not in check_gate, not in amend_contract. A check that is running now is stopped. GitHub CI still runs the tests and still has to pass before the merge.`,
          { signal, decisionType: "waive_checks" } as ExtensionUIDialogOptions,
        );
    if (!approved || signal?.aborted)
      return text(
        "The user did not waive the checks. They keep running. Do not ask again unless the user asks you to.",
      );
    // The card can stay open for a while, so the state is read again.
    const latest = stateOf(place);
    writeState(root, {
      ...latest,
      checksWaived: { by: deciding ? "lead" : "user", stage: latest.stage, at: Date.now() },
    });
    if (deciding) lead.post("waive_checks", approvedWhat(title), verdict.decision);
    return text(
      `${deciding ? "You decided" : "The user confirmed"}: the scenario checks are waived for the rest of the task. No gate, check_gate or amend_contract runs them. Tell every running worker with send_message_to_thread: run no tests locally. Then go on with the normal steps.`,
    );
  }

  async function setStage(
    params: unknown,
    signal: AbortSignal | undefined,
    ctx: ExtensionToolContext,
    onUpdate?: ProgressUpdate,
  ) {
    place ??= await locate(ctx);
    if (!place?.active) return text("The task lifecycle is not active in this folder.");
    const onProgress = progressTo(onUpdate);
    if (assignment.kind !== "role" || assignment.role !== "lead")
      return text("Only the task lead changes the stage. Report to your parent thread instead.");
    const input = params as {
      stage?: unknown;
      task_name?: unknown;
      change?: unknown;
      backlog_task?: unknown;
      outcome?: unknown;
      reason?: unknown;
      summary?: unknown;
      understanding?: unknown;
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
    if (input.change !== undefined && current.kind === "plan")
      return text(
        'A Plan task has no OpenSpec change, so "change" is not accepted. The task state is unchanged. To use an OpenSpec change, ask the user to switch the task to a Spec with switch_task_kind.',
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

    const summary = typeof input.summary === "string" ? input.summary.trim() : "";
    const entering = (target === "monitor" || target === "done") && target !== current.stage;
    if (entering && !summary)
      return text(
        `Stage "${target}" needs a "summary": what was achieved, the backlog task and the backlog changes. The task state is unchanged.`,
      );
    if (summary.length > SUMMARY_LIMIT)
      return text(
        `The summary is ${summary.length} characters long; the limit is ${SUMMARY_LIMIT}. The task state is unchanged.`,
      );
    if (summary) next.summary = summary;

    const closing = input.outcome !== undefined;
    let endingReason: string | undefined;
    if (closing) {
      if (input.outcome !== "closed" && input.outcome !== "completed")
        return text('Unknown outcome. The outcomes are "completed" and "closed".');
      if (target !== "done")
        return text('An outcome goes only with stage "done". The task state is unchanged.');
      const reason = typeof input.reason === "string" ? input.reason.trim() : "";
      if (!reason) return text('An outcome needs a "reason". The task state is unchanged.');
      endingReason = reason;
    }
    const skip = closing ? undefined : transitionError(current.stage, target);

    if (
      !closing &&
      (target === "discuss" || target === "design") &&
      current.approvedSpec !== undefined
    ) {
      const reason = typeof input.reason === "string" ? input.reason.trim() : "";
      if (!reason)
        return text(
          `The user approved this spec. Going back to ${target} needs a "reason": why the approved spec must change. The user sees it on the next approval card. The task state is unchanged.`,
        );
      next.reworkReason = reason;
    }

    // A finished task with an outcome needs the merged gate to become a merged one.
    const reopensAsMerged = !closing && target === "done" && current.outcome !== undefined;
    const forward =
      reopensAsMerged || (!closing && STAGES.indexOf(target) > STAGES.indexOf(current.stage));
    const report: string[] = [];
    let mergedNumber: number | undefined;
    let approvedChange: string | undefined;
    let approvedTexts: Map<string, string> | undefined;
    let approvedPlan: string | undefined;
    const leavingDiscuss = forward && current.stage === "discuss" && target === "design";
    const understanding = typeof input.understanding === "string" ? input.understanding.trim() : "";
    const confirmingInDiscuss =
      !closing && current.stage === "discuss" && target === "discuss" && understanding !== "";
    if (leavingDiscuss && !understanding)
      return text(
        'Leaving discuss needs an "understanding": the summary the user confirms on a card. The task state is unchanged.',
      );
    // Every decision this call needs is checked before any gate runs.
    const lead = await decider(ctx);
    const leadInputs = leadInput(params);
    const doneEnding = closing ? input.outcome : "merged";
    const doneBefore = current.stage === "done" ? (current.outcome ?? "merged") : undefined;
    const doneChoices =
      doneBefore !== undefined
        ? [CHANGE_ENDING_OPTION]
        : workflowLead()
          ? [MARK_DONE_OPTION]
          : [DONE_ARCHIVE_OPTION, DONE_KEEP_OPTION];
    const mayShowBacklogCard =
      forward &&
      current.stage === "discuss" &&
      target === "design" &&
      !next.backlogTask &&
      current.backlogOffer !== "declined" &&
      hasBacklog(place.checkout.primary);
    // A saved user merge approval may cover Done; only the merged gate knows which pull request merged, so the Done branch after the gates checks it.
    const mayShowDoneCard =
      target === "done" &&
      doneBefore !== doneEnding &&
      !(
        doneEnding === "merged" &&
        doneBefore === undefined &&
        current.mergeApproval !== undefined &&
        current.mergeApproval.by !== "lead"
      );
    const queuedRefusal = async () =>
      (await askPolicy(pi.events, ctx.sessionManager.getSessionId())).queued
        ? `A queued message waits for you in this thread. The Done card was not shown and stage stays ${current.stage}. End your turn now. Handle the queued message when it comes, then call set_stage with stage "done" again.`
        : undefined;
    const waiting = mayShowDoneCard ? await queuedRefusal() : undefined;
    if (waiting) return text(waiting);
    const needed: [DecisionType, readonly string[] | undefined][] = [];
    if (mayShowBacklogCard) needed.push(["backlog", [BACKLOG_FILE_OPTION, BACKLOG_SKIP_OPTION]]);
    if (leavingDiscuss || confirmingInDiscuss)
      needed.push(["understanding", [UNDERSTANDING_YES, UNDERSTANDING_NO]]);
    if (forward && target === "build" && (next.kind === "plan" || next.change))
      needed.push(["design", undefined]);
    if (mayShowDoneCard) needed.push(["done", doneChoices]);
    for (const [type, options] of needed) {
      const verdict = lead.decide(type, leadInputs, options);
      if ("refusal" in verdict) return text(verdict.refusal);
    }
    if (
      (leavingDiscuss || confirmingInDiscuss) &&
      !ctx.hasUI &&
      "ask" in lead.decide("understanding", leadInputs)
    )
      return text(
        "Leaving discuss needs the user's confirmation of the understanding in the app, and this thread has no UI. The task state is unchanged.",
      );
    // The close and merged gates run only once every decision this call needs is known.
    if (closing) {
      const gate = await closable(root, exec);
      if (!gate.ok) return text(`${gateText("Close gate", gate)}\nStage stays ${current.stage}.`);
      if (signal?.aborted) return text(`The run was stopped. Stage stays ${current.stage}.`);
      next.outcome = input.outcome as "closed" | "completed";
      next.reason = endingReason;
    } else {
      const mergedEarly =
        skip !== undefined &&
        target === "done" &&
        (current.stage === "review" || current.stage === "pr") &&
        (await merged(root, exec)).ok;
      if (skip && !mergedEarly) return text(skip);
      delete next.outcome;
      delete next.reason;
    }
    /** The decisions taken in this call; they are posted once the stage has changed. */
    const taken: (() => void)[] = [];
    const checkout = place;
    const confirmUnderstanding = async (): Promise<ReturnType<typeof text> | undefined> => {
      const understandingTitle = "Does this capture what you want?";
      const decided = lead.decide("understanding", leadInputs, [
        UNDERSTANDING_YES,
        UNDERSTANDING_NO,
      ]);
      const answer =
        "decision" in decided
          ? decided.decision.choice
          : await ctx.ui.select(
              questionTitle(understandingTitle, understanding),
              [UNDERSTANDING_YES, UNDERSTANDING_NO],
              { signal, decisionType: "understanding" } as ExtensionUIDialogOptions,
            );
      if ("decision" in decided) {
        const post = () =>
          lead.post("understanding", picked(answer, understandingTitle), decided.decision);
        if (answer === UNDERSTANDING_YES) taken.push(post);
        else post();
      }
      if (answer !== UNDERSTANDING_YES) {
        for (const post of taken) post();
        const latest = stateOf(checkout);
        if (
          next.backlogOffer === "declined" &&
          current.backlogOffer !== "declined" &&
          !signal?.aborted &&
          latest.stage === current.stage &&
          latest.kind === current.kind &&
          latest.change === current.change &&
          latest.backlogTask === current.backlogTask &&
          latest.approvedSpec === current.approvedSpec
        )
          writeState(root, { ...latest, backlogOffer: "declined" });
        return text(
          `${report.join("\n")}\n${"decision" in decided ? "You decided that the understanding needs changes." : "The user did not confirm the understanding."} Stage stays ${current.stage}. If a reply from them follows as a message, act on it. Revise the summary with what they said and call set_stage again with the new "understanding".`,
        );
      }
      next.understanding = understanding;
      report.push(
        "decision" in decided
          ? "You decided that the understanding is right."
          : "The user confirmed the understanding.",
      );
      return undefined;
    };
    if (confirmingInDiscuss) {
      const refused = await confirmUnderstanding();
      if (refused) return refused;
    }
    if (forward) {
      const gate = await scriptGate(place, target, next, { signal, onProgress });
      if (signal?.aborted) return text(`The run was stopped. Stage stays ${current.stage}.`);
      try {
        const tried = stateOf(place);
        if (tried.stage === current.stage && tried.stageEnteredAt === current.stageEnteredAt)
          writeState(root, { ...tried, gateTries: [...(tried.gateTries ?? []), Date.now()] });
      } catch {
        // A gate try that cannot be counted must not fail the call.
      }
      refreshProgress(ctx);
      if (gate) {
        mergedNumber = (gate as MergedResult).number;
        report.push(gateText(`Script gate into ${target}`, gate));
        if (gate.ok) {
          const waived = waiverNote(place, target, next).trim();
          if (waived) report.push(waived);
        }
        if (!gate.ok) return text(`${report.join("\n")}\nStage stays ${current.stage}.`);
      }
      if (mayShowBacklogCard) {
        const backlogTitle = `File a backlog task for "${next.taskName}"?`;
        const backlogOptions = [BACKLOG_FILE_OPTION, BACKLOG_SKIP_OPTION];
        const decided = lead.decide("backlog", leadInputs, backlogOptions);
        const answer =
          "decision" in decided
            ? decided.decision.choice
            : await ctx.ui.select(
                questionTitle(
                  backlogTitle,
                  "This work has no backlog task. If you file one, the lead creates it with the context from the conversation and links it to related tasks.",
                ),
                backlogOptions,
                { signal, decisionType: "backlog" } as ExtensionUIDialogOptions,
              );
        if ("decision" in decided) {
          const post = () => lead.post("backlog", picked(answer, backlogTitle), decided.decision);
          if (answer === BACKLOG_FILE_OPTION) post();
          else taken.push(post);
        }
        if (answer === undefined)
          return text(
            `${report.join("\n")}\nThe user closed the backlog task card without an answer. Stage stays ${current.stage}. If a reply from them follows as a message, act on that reply. If none follows, end your turn and wait for them.`,
          );
        if (answer === BACKLOG_FILE_OPTION)
          return text(
            [
              ...report,
              `The user wants a backlog task for this work. Stage stays ${current.stage}. Nothing was written.`,
              "1. Search the backlog for related tasks with `task_search` / `task_list`.",
              "2. Create the task with `task_create`, with the full context from the conversation: what, why, the decisions made, and the scope.",
              "3. Link it. If this work unblocks a task X, add the new task's ID to X's `dependencies` with `task_edit` (keep X's existing dependencies). Name every other related task in a `Related tasks:` line in the new task's description.",
              "4. Tell the user the new task's ID and its links.",
              `5. Call set_stage again with stage "design" and \`backlog_task\` set to the new ID.`,
            ].join("\n"),
          );
        next.backlogOffer = "declined";
        report.push(
          "decision" in decided
            ? "You decided to continue without a backlog task."
            : "The user continued without a backlog task.",
        );
      }
      if (leavingDiscuss) {
        const refused = await confirmUnderstanding();
        if (refused) return refused;
      }
      if (target === "build" && next.kind === "plan") {
        // The whole plan is the card's message; the card scrolls, so no tabs and no model check.
        const shown = readFileSync(planPath(root), "utf8");
        const planTitle = `Execute this plan: ${next.taskName}?`;
        const decided = lead.decide("design", leadInputs);
        const approved =
          "decision" in decided
            ? true
            : await ctx.ui.confirm(planTitle, shown, {
                signal,
                decisionType: "design",
              } as ExtensionUIDialogOptions);
        if ("decision" in decided)
          taken.push(() => lead.post("design", approvedWhat(planTitle), decided.decision));
        if (!approved)
          return text(
            `${report.join("\n")}\nThe user did not approve the plan. Stage stays ${current.stage}. If a reply from them follows as a message, act on it. Otherwise ask what to change.`,
          );
        approvedPlan = shown;
        report.push(
          "decision" in decided ? "You approved the plan." : "The user approved the plan.",
        );
      } else if (target === "build" && next.change) {
        // One reading of the change feeds the fingerprint, the design check, the card and the
        // saved copy, so what the user approves is exactly what was checked and what is kept.
        const snapshot = snapshotChange(root, next.change);
        const shownDir = changeDir(snapshot, next.change);
        try {
          const fingerprint = specFingerprint(snapshot, next.change);
          const shown = readContractTexts(snapshot, next.change);
          onProgress("Independent design check");
          const verdict = await gateAgent(ctx, "design", readTree(shownDir, snapshot), signal);
          if (signal?.aborted) return text(`The run was stopped. Stage stays ${current.stage}.`);
          report.push(verdictText("Independent design check", verdict));
          if (!verdict.pass) return text(`${report.join("\n")}\nStage stays ${current.stage}.`);
          // The signal closes the card when the run is stopped. pi passes the options through to
          // the host as they are, so pi-gui draws the tabs and the terminal shows the summary.
          const changes = designChanges(root, next.change, next.reworkReason, shownDir);
          const tabs = designTabs(shownDir);
          const options: ExtensionUIDialogOptions & { tabs: unknown; decisionType: string } = {
            signal,
            tabs: changes ? [changes.tab, ...tabs] : tabs,
            decisionType: "design",
          };
          const designTitle = changes
            ? `${DESIGN_APPROVAL_TITLE_PREFIX}${next.taskName} (changed since approval)`
            : `${DESIGN_APPROVAL_TITLE_PREFIX}${next.taskName}`;
          const decided = lead.decide("design", leadInputs);
          const approved =
            "decision" in decided
              ? true
              : await ctx.ui.confirm(
                  designTitle,
                  changes ? changes.message : designSummary(shownDir, next.change),
                  options,
                );
          if ("decision" in decided)
            taken.push(() => lead.post("design", approvedWhat(designTitle), decided.decision));
          if (!approved)
            return text(
              `${report.join("\n")}\nThe user did not approve the design. Stage stays ${current.stage}. If a reply from them follows as a message, act on it. Otherwise ask what to change.`,
            );
          if (!sameTexts(readContractTexts(root, next.change), shown))
            return text(
              `${report.join("\n")}\nThe specs changed while the design was being approved. Stage stays ${current.stage}. Call set_stage again.`,
            );
          next.approvedSpec = fingerprint;
          delete next.reworkReason;
          approvedChange = next.change;
          approvedTexts = shown;
          report.push(
            "decision" in decided ? "You approved the design." : "The user approved the design.",
          );
        } finally {
          rmSync(snapshot, { recursive: true, force: true });
        }
      }
      if (target === "pr" && next.kind !== "plan" && next.change) {
        const diff = await exec(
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
        onProgress("Independent scope check");
        const verdict = await gateAgent(ctx, "scope", files, signal);
        if (signal?.aborted) return text(`The run was stopped. Stage stays ${current.stage}.`);
        report.push(verdictText("Independent scope check", verdict));
        if (!verdict.pass) return text(`${report.join("\n")}\nStage stays ${current.stage}.`);
      }
    }
    // Back in discuss or design the spec is open again, so the old approval no longer stands.
    if (target === "discuss" || target === "design") delete next.approvedSpec;
    // The queue drops a task that left monitor, so its approval would never be offered or queued again.
    if (current.stage === "monitor" && target !== "monitor" && target !== "done")
      delete next.mergeApproval;
    let archiveOnSettle = false;
    if (target === "done") {
      const ending = next.outcome ?? "merged";
      const before = current.stage === "done" ? (current.outcome ?? "merged") : undefined;
      const approval = current.mergeApproval;
      const noticePr =
        before === undefined &&
        ending === "merged" &&
        mergedNumber !== undefined &&
        approval?.pr === mergedNumber &&
        (approval.by === "lead" || workflowLead())
          ? mergedNumber
          : undefined;
      const claimMergeNotice = (): boolean => {
        if (noticePr === undefined || !place) return false;
        const saved = stateOf(place);
        if (
          saved.stage !== current.stage ||
          saved.mergeApproval?.pr !== noticePr ||
          saved.mergeApproval.by !== approval?.by ||
          saved.mergeNoticeSent === noticePr
        )
          return false;
        try {
          writeState(place.checkout.root, { ...saved, mergeNoticeSent: noticePr });
        } catch {
          // A failed write must not fail the call.
        }
        return true;
      };
      const mergeText = (doneTask?: string) =>
        mergeLine({
          pr: noticePr ?? 0,
          base: place?.base ?? "the base branch",
          workflow: workflowLead(),
          summary: next.summary,
          doneTask,
        });
      const emitMergeNotice = () => {
        if (claimMergeNotice())
          pi.events.emit(MERGE_NOTICE_EVENT, {
            sessionId: ctx.sessionManager.getSessionId(),
            body: mergeText(),
          });
      };
      if (before === ending) {
        // The same ending again: the summary or the reason is updated.
      } else if (
        ending === "merged" &&
        before === undefined &&
        approval !== undefined &&
        approval.by !== "lead" &&
        approval.pr === mergedNumber
      ) {
        archiveOnSettle = approval.archive;
        report.push("Done was approved on the merge card.");
        emitMergeNotice();
      } else {
        // A message can be queued while the gates run.
        const queuedSince = await queuedRefusal();
        if (queuedSince) return text([...report, queuedSince].join("\n"));
        const task = next.taskName;
        const choices = doneChoices;
        const decided = lead.decide("done", leadInputs, choices);
        if ("refusal" in decided) return text(decided.refusal);
        let combined = false;
        if ("decision" in decided) emitMergeNotice();
        else combined = claimMergeNotice();
        const heading =
          before !== undefined
            ? `Change how ${task} ended?`
            : ending === "completed"
              ? `End ${task} as completed?`
              : ending === "closed"
                ? `Close ${task}?`
                : combined
                  ? mergeText(task)
                  : mergedNumber !== undefined
                    ? `PR #${mergedNumber} merged. Mark ${task} done?`
                    : `The pull request is merged. Mark ${task} done?`;
        const cardText =
          before !== undefined
            ? [`From ${before} to ${ending}.`, endingReason].filter(Boolean).join("\n\n")
            : ending === "merged"
              ? cardBody(pushedPrs, next.summary, mergedNumber, stateOf(place).checksWaived?.stage)
              : [endingReason, next.summary].filter(Boolean).join("\n\n");
        const answer =
          "decision" in decided
            ? decided.decision.choice
            : await ctx.ui.select(cardText ? questionTitle(heading, cardText) : heading, choices, {
                signal,
                decisionType: "done",
                ...(combined ? { alwaysNotify: true } : {}),
              } as ExtensionUIDialogOptions);
        if ("decision" in decided)
          taken.push(() => lead.post("done", picked(answer, heading), decided.decision));
        if (answer === undefined || !choices.includes(answer))
          return text(
            `${report.join("\n")}\nThe user did not approve moving the task to done. Stage stays ${current.stage}. Nothing was written. If a reply from them follows as a message, act on it. Otherwise end your turn and wait for them.`.trimStart(),
          );
        archiveOnSettle = answer === DONE_ARCHIVE_OPTION && !workflowLead();
        report.push("decision" in decided ? "You approved Done." : "The user approved Done.");
      }
      delete next.mergeApproval;
    }
    if (signal?.aborted) return text(`The run was stopped. Stage stays ${current.stage}.`);
    // Another session may have changed the task while a gate or card was open.
    const latest = stateOf(place);
    if (
      latest.stage !== current.stage ||
      latest.kind !== current.kind ||
      latest.change !== current.change ||
      latest.backlogTask !== current.backlogTask ||
      latest.approvedSpec !== current.approvedSpec ||
      (target === "done" &&
        (latest.outcome !== current.outcome ||
          latest.mergeApproval?.pr !== current.mergeApproval?.pr ||
          latest.mergeApproval?.archive !== current.mergeApproval?.archive))
    )
      return text(
        `The task changed while this call was running (stage ${latest.stage}, kind ${kindLabel(latest)}). Nothing was written. Stage stays ${latest.stage}. Read Task state and call set_stage again if it is still needed.`,
      );
    if (approvedChange) {
      try {
        saveApprovedCopy(root, approvedChange, approvedTexts);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return text(
          `${report.join("\n")}\nThe approved copy of the specs could not be saved: ${message}. Nothing was written. Stage stays ${current.stage}. Fix the cause and call set_stage again; the user is asked again.`,
        );
      }
    }
    if (approvedPlan !== undefined) {
      try {
        rmSync(approvedPlanPath(root), { force: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return text(
          `${report.join("\n")}\nThe old approved copy of the plan could not be removed: ${message}. Nothing was written. Stage stays ${current.stage}. Fix the cause and call set_stage again; the user is asked again.`,
        );
      }
    }
    try {
      const { gateTries: _tries, stageEnteredAt: _entered, ...kept } = next;
      // A waiver the user gave while the gate ran is not in `next`.
      const rest =
        kept.checksWaived || !latest.checksWaived
          ? kept
          : { ...kept, checksWaived: latest.checksWaived };
      writeState(
        root,
        target !== current.stage
          ? { ...rest, stage: target, stageEnteredAt: Date.now() }
          : {
              ...rest,
              stage: target,
              ...(latest.stageEnteredAt !== undefined
                ? { stageEnteredAt: latest.stageEnteredAt }
                : {}),
              ...(latest.gateTries ? { gateTries: latest.gateTries } : {}),
            },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      let restored = "";
      if (approvedChange) {
        try {
          restoreApprovedCopy(root);
          restored = " The earlier approved copy was put back.";
        } catch (restoreError) {
          const restoreMessage =
            restoreError instanceof Error ? restoreError.message : String(restoreError);
          restored = ` The earlier approved copy could not be put back: ${restoreMessage}.`;
        }
      }
      return text(
        `${report.join("\n")}\nThe task state could not be written: ${message}.${restored} Stage stays ${current.stage}. Fix the cause and call set_stage again; the user is asked again.`,
      );
    }
    if (approvedPlan !== undefined) {
      try {
        saveApprovedPlan(root, approvedPlan);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        report.push(
          `The approved copy of the plan could not be saved: ${message}. amend_contract refuses in review until the plan is approved again.`,
        );
      }
    }
    if (archiveOnSettle) {
      archiveAfterRun = true;
      pi.events.emit(ARCHIVE_PENDING_EVENT, { sessionId: ctx.sessionManager.getSessionId() });
    }
    for (const post of taken) post();
    nameLead(place, lead.policy.workflowThread);
    showStage(ctx, target);
    report.push(`Stage is now ${target}.`);
    if (endingReason) report.push(`Ended as ${next.outcome}: ${endingReason}`);
    if (target === "done") {
      report.push(
        next.backlogTask
          ? await finishBacklogTask(
              {
                backlogDir: place.checkout.primary,
                worktree: root,
                id: next.backlogTask,
                ending: next.outcome ?? "merged",
                reason: endingReason,
                taskName: next.taskName,
              },
              ctx,
              exec,
              signal,
            )
          : "No backlog task is linked, so no backlog task was changed.",
      );
    }
    if (signalsTaskDone(assignment, current.stage, target)) {
      // pi-gui stops the threads this lead started and completes their scheduled tasks.
      pi.events.emit(TASK_DONE_EVENT, { sessionId: ctx.sessionManager.getSessionId() });
      report.push("pi-gui stops the threads you started and completes their scheduled tasks.");
    }
    return text(report.join("\n"));
  }
}

const ARCHIVE_PENDING_EVENT = "pi-gui:archive-task-pending";
const MERGE_QUEUE_JOIN_EVENT = "pi-gui:merge-queue-join";
const MERGE_NOTICE_EVENT = "pi-gui:merge-notice";
const DONE_ARCHIVE_OPTION = "Done and archive";
const DONE_KEEP_OPTION = "Done, keep open";
const MARK_DONE_OPTION = "Mark done";
const CHANGE_ENDING_OPTION = "Change ending";
const BACKLOG_FILE_OPTION = "File a backlog task";
const BACKLOG_SKIP_OPTION = "Continue without one";
const UNDERSTANDING_YES = "Yes, that's right";
const UNDERSTANDING_NO = "No, needs changes";
function sameTexts(a: Map<string, string>, b: Map<string, string>): boolean {
  return JSON.stringify([...a]) === JSON.stringify([...b]);
}

/** Creates the lifecycle extension reading its prompts and roles table from `root`. */
export function createLifecycle(root: string, options: LifecycleOptions = {}) {
  const base = options.setupExec ?? nodeExec;
  const exec = options.tools ? withTools(base, options.tools) : base;
  return (pi: ExtensionAPI) => lifecycle(pi, loadAssets(root), exec, options.tools);
}

function customMessageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (part?.type === "text" && typeof part.text === "string" ? part.text : ""))
    .join("");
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
