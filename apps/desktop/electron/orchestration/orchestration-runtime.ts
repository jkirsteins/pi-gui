import type { ThreadProcess } from "../../contracts/new-thread";
import type { SessionPicks } from "../../contracts/extension-flags";
import type {
  AgentToolResult,
  ExtensionAPI,
  ExtensionContext,
  ExtensionFactory,
  ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import type { LeadDecisionType, LeadDecisionValue } from "../../contracts/lead-decisions";
import type { PullRequestRecord } from "../../contracts/pull-requests";
import { leadDecisionsSchema } from "../../../../plugins/lifecycle/src/decisions";
import { EFFORTS } from "../../../../plugins/lifecycle/src/roles";

export const createChildThreadToolName = "create_child_thread";
export const createChildThreadAction = "pi_gui_create_child_thread";
export const listThreadsToolName = "list_threads";
export const listThreadsAction = "pi_gui_list_threads";
export const readThreadToolName = "read_thread";
export const readThreadAction = "pi_gui_read_thread";
export const sendMessageToThreadToolName = "send_message_to_thread";
export const sendMessageToThreadAction = "pi_gui_send_message_to_thread";
export const archiveChildThreadsToolName = "archive_child_threads";
export const archiveChildThreadsAction = "pi_gui_archive_child_threads";
export const stopChildThreadToolName = "stop_child_thread";
export const stopChildThreadAction = "pi_gui_stop_child_thread";
export const startThreadToolName = "start_thread";
export const startThreadAction = "pi_gui_start_thread";

/** Every pi-gui thread tool. Their names are not file or search tools, whatever they contain. */
export const orchestrationToolNames: ReadonlySet<string> = new Set([
  createChildThreadToolName,
  listThreadsToolName,
  readThreadToolName,
  sendMessageToThreadToolName,
  archiveChildThreadsToolName,
  stopChildThreadToolName,
  startThreadToolName,
]);

export interface StopChildThreadToolDetails {
  readonly action: typeof stopChildThreadAction;
  readonly threadId: string;
  readonly reason: string;
  /** Whether the child had a run or queued messages to stop. */
  readonly stopped?: boolean;
  /** Set when the child was a helper and was archived after the stop. */
  readonly archived?: boolean;
  readonly error?: string;
}

export interface StartThreadToolDetails {
  readonly action: typeof startThreadAction;
  readonly title: string;
  readonly prompt: string;
  /** "<workspaceId>:<sessionId>" */
  readonly threadId?: string;
  readonly workspaceId?: string;
  readonly sessionId?: string;
  readonly environment?: "worktree" | "local";
  readonly error?: string;
}

export interface ArchiveChildThreadsToolDetails {
  readonly action: typeof archiveChildThreadsAction;
  readonly archived: readonly string[];
  readonly skipped: readonly { readonly threadId: string; readonly reason: string }[];
  readonly error?: string;
}

export interface CreateChildThreadToolDetails {
  readonly action: typeof createChildThreadAction;
  readonly prompt: string;
  readonly childThreadId?: string;
  readonly childWorkspaceId?: string;
  readonly childSessionId?: string;
  readonly title?: string;
  readonly deliveryStatus?: "running" | "responded" | "waiting" | "starting";
  readonly error?: string;
}

export interface OrchestrationThreadListEntry {
  readonly threadId: string;
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly title: string;
  readonly status: string;
  /**
   * `workspace` threads share the caller's worktree; `other_worktree` threads live in another
   * worktree of the caller's project; `other_project` threads live in another project.
   */
  readonly relationship: "current" | "child" | "workspace" | "other_worktree" | "other_project";
  /** Name of the thread's worktree, set only for `other_worktree` threads. */
  readonly worktree?: string;
  /** Display name of the thread's project, set only for `other_project` threads. */
  readonly project?: string;
  readonly updatedAt: string;
  readonly preview: string;
  readonly childThreadId?: string;
  readonly supervisionGate?: "continue" | "wake" | "stop";
  readonly supervisionReason?: string;
  readonly nextSupervisionRunAt?: string;
}

export interface OrchestrationThreadTranscriptMessage {
  readonly id: string;
  readonly role: "parent" | "child" | "system";
  readonly text: string;
  readonly createdAt: string;
}

export interface ListThreadsToolDetails {
  readonly action: typeof listThreadsAction;
  /** The `workspace` argument, when the call named another project or `*`. */
  readonly workspace?: string;
  readonly threads?: readonly OrchestrationThreadListEntry[];
  /** Threads a `*` listing left out past its cap; name a project to see them. */
  readonly omittedThreadCount?: number;
  readonly error?: string;
}

export interface ReadThreadToolDetails {
  readonly action: typeof readThreadAction;
  readonly threadId: string;
  readonly workspaceId?: string;
  readonly sessionId?: string;
  readonly title?: string;
  readonly status?: string;
  readonly childThreadId?: string;
  readonly goal?: string;
  readonly messages?: readonly OrchestrationThreadTranscriptMessage[];
  readonly error?: string;
}

export interface SendMessageToThreadToolDetails {
  readonly action: typeof sendMessageToThreadAction;
  readonly threadId: string;
  readonly message: string;
  readonly workspaceId?: string;
  readonly sessionId?: string;
  readonly status?: "queued" | "sent" | "waiting" | "starting";
  /** Set when the receiver is a child of the sender, which gets a notice when the run ends. */
  readonly noticeFollows?: boolean;
  readonly queuedMessageCount?: number;
  /** Display name of the receiving project, set only when it is not the sender's project. */
  readonly project?: string;
  readonly error?: string;
}

/**
 * Event on the bus: an extension asks for an extension command (`{ sessionId, command }`) to run
 * in the parent of the thread it runs in, with no model turn there.
 */
export const parentCommandEvent = "pi-gui:parent-command";

/** Event on pi's extension event bus: an extension asks for the thread it runs in to be archived. */
export const archiveTaskEvent = "pi-gui:archive-task";

/**
 * Event on the bus: an extension says the thread it runs in will be archived when its run ends,
 * so the thread leaves the lists now.
 */
export const archiveTaskPendingEvent = "pi-gui:archive-task-pending";

/**
 * Event on the bus: the lifecycle plugin says a lead's merge approval is recorded
 * (`{ sessionId, pr, url, base }`), so the merge queue takes the task in.
 */
export const mergeQueueJoinEvent = "pi-gui:merge-queue-join";

/** Event on the bus: an extension announces a merge, `{ sessionId, body }`, to the user. */
export const mergeNoticeEvent = "pi-gui:merge-notice";

/**
 * Event on pi's extension event bus: the lifecycle plugin asks for the thread's lead decision
 * settings, `{ sessionId, reply }`. The handler calls `reply` with a promise of the answer.
 */
export const decisionPolicyEvent = "pi-gui:decision-policy";

/** The settings the plugin decides by. */
export interface DecisionPolicy {
  readonly values: Readonly<Record<LeadDecisionType, LeadDecisionValue>>;
  /** The thread runs an epic workflow. */
  readonly workflowThread: boolean;
  /** The thread's queue holds a message. */
  readonly queued: boolean;
  /** The values the user picked for the thread, as they are now. */
  readonly picks: SessionPicks;
}

/** Event on the bus: an extension says the thread it runs in must send no notifications. */
export const notificationsMutedEvent = "pi-gui:notifications-muted";

/**
 * Event on pi's extension event bus: a lead's task entered the done stage, so the threads it
 * started and their scheduled tasks stand down.
 */
export const taskDoneEvent = "pi-gui:task-done";
/**
 * Pushed by this extension at session start and at the end of each run: the thread folder's pull
 * requests, `{ sessionId, pullRequests }`, for extensions such as the lifecycle plugin's cards.
 */
export const pullRequestsEvent = "pi-gui:pull-requests";

/**
 * Event on the bus: the lifecycle plugin says a `create_child_thread` call may start its helper on
 * these settings, `{ sessionId, toolCallId, settings }`.
 */
export const helperSettingsEvent = "pi-gui:helper-settings";

export interface HelperSettings {
  readonly model?: { readonly provider: string; readonly modelId: string };
  readonly effort?: string;
}

export interface OrchestrationRuntimeBridge {
  readonly muteNotifications: (ctx: ExtensionContext) => void;
  /** The lead decision settings of the thread `ctx` belongs to. */
  readonly decisionPolicy: (ctx: ExtensionContext) => Promise<DecisionPolicy>;
  /** Archives the thread `ctx` belongs to, with the threads it started, like the sidebar's Archive. */
  readonly archiveTask: (ctx: ExtensionContext) => Promise<void>;
  /** Runs the extension command `command` in the parent of the thread `ctx` belongs to; a thread with no parent runs nothing. */
  readonly runParentCommand: (ctx: ExtensionContext, command: string) => Promise<void>;
  /** The lead `ctx` belongs to has a merge approval for this pull request: the merge queue takes it in. */
  readonly joinMergeQueue: (
    ctx: ExtensionContext,
    input: { readonly pr: number; readonly url: string; readonly base: string },
  ) => Promise<void>;
  /** Marks the thread `ctx` belongs to, and the threads it started, as waiting for their archive. */
  readonly archiveTaskPending: (ctx: ExtensionContext) => Promise<void>;
  /** Tells the user, on the Mac and the phone, that the thread `ctx` belongs to merged a pull request. */
  readonly mergeNotice: (ctx: ExtensionContext, body: string) => void;
  /**
   * The lead `ctx` belongs to entered done: stops every thread it started, directly or further
   * down, and completes the scheduled tasks created by or targeting it or them.
   */
  readonly standDownTask: (ctx: ExtensionContext) => Promise<void>;
  /** The pull requests main knows for the thread's folder; undefined when it knows none yet. */
  readonly pullRequests: (
    ctx: ExtensionContext,
    signal: AbortSignal,
  ) => Promise<readonly PullRequestRecord[] | undefined>;
  readonly archiveChildThreads: (
    ctx: ExtensionContext,
    threadIds: readonly string[],
  ) => Promise<AgentToolResult<ArchiveChildThreadsToolDetails>>;
  readonly createChildThread: (
    ctx: ExtensionContext,
    input: {
      readonly prompt: string;
      readonly toolCallId: string;
      readonly settings?: HelperSettings;
    },
  ) => Promise<AgentToolResult<CreateChildThreadToolDetails>>;
  readonly listThreads: (
    ctx: ExtensionContext,
    input: { readonly workspace?: string },
  ) => Promise<AgentToolResult<ListThreadsToolDetails>>;
  readonly readThread: (
    ctx: ExtensionContext,
    threadId: string,
  ) => Promise<AgentToolResult<ReadThreadToolDetails>>;
  readonly sendMessageToThread: (
    ctx: ExtensionContext,
    input: { readonly threadId: string; readonly message: string },
  ) => Promise<AgentToolResult<SendMessageToThreadToolDetails>>;
  readonly startThread: (
    ctx: ExtensionContext,
    input: { readonly title: string; readonly prompt: string; readonly process?: ThreadProcess },
  ) => Promise<AgentToolResult<StartThreadToolDetails>>;
  readonly stopChildThread: (
    ctx: ExtensionContext,
    input: { readonly threadId: string; readonly reason: string },
  ) => Promise<AgentToolResult<StopChildThreadToolDetails>>;
}

type OrchestrationToolDetails =
  | ArchiveChildThreadsToolDetails
  | CreateChildThreadToolDetails
  | ListThreadsToolDetails
  | ReadThreadToolDetails
  | SendMessageToThreadToolDetails
  | StartThreadToolDetails
  | StopChildThreadToolDetails;

function createCreateChildThreadTool(
  bridge: OrchestrationRuntimeBridge,
  approvals: Map<string, HelperSettings>,
): ToolDefinition<any, OrchestrationToolDetails> {
  return {
    name: createChildThreadToolName,
    label: "Create child thread",
    description:
      "Start a separate pi-gui child thread for a delegated investigation or implementation task.",
    promptSnippet: "create_child_thread: start a separate pi-gui child thread for delegated work.",
    promptGuidelines: [
      "Use create_child_thread when the user asks you to spin up, delegate to, or run a separate child thread.",
      "Keep the child prompt concrete and self-contained so the user can inspect the resulting thread.",
      "A child whose prompt has no Role: header is archived once its report reaches you. For more work, start a new child thread.",
    ],
    parameters: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description: "Concrete instructions for the child thread.",
        },
        model: {
          type: "string",
          description:
            "Only for a helper that a task lead starts: the model it runs on, as provider/model-id. Leave it out for the user's default.",
        },
        effort: {
          type: "string",
          description: `Only for a helper that a task lead starts: its effort, one of ${EFFORTS.join(", ")}. Leave it out for the user's default.`,
        },
        lead_decisions: leadDecisionsSchema(["worker_model"]),
      },
      required: ["prompt"],
    },
    async execute(toolCallId, params, _signal, _onUpdate, ctx) {
      const prompt = createChildThreadPromptFromParams(params);
      if (!prompt) {
        throw new Error("create_child_thread requires a non-empty prompt.");
      }
      const settings = approvals.get(toolCallId);
      approvals.delete(toolCallId);
      const asked = isRecord(params) && (params.model !== undefined || params.effort !== undefined);
      if (asked && !settings) {
        throw new Error(
          "Only a task lead sets a model or an effort, and only for a helper in a task worktree. No thread was created.",
        );
      }
      return bridge.createChildThread(ctx, {
        prompt,
        toolCallId,
        ...(settings ? { settings } : {}),
      });
    },
  };
}

function createStartThreadTool(
  bridge: OrchestrationRuntimeBridge,
): ToolDefinition<any, OrchestrationToolDetails> {
  return {
    name: startThreadToolName,
    label: "Start thread",
    description:
      "Start a new, independent pi-gui thread in this project, as if the user clicked New thread: in a new git worktree (in the folder itself when the project is not a git repository). It is not a child: it runs on its own and does not report back. Child threads cannot use it.",
    promptSnippet:
      "start_thread: start an independent new thread in this project for separate work.",
    promptGuidelines: [
      "Use start_thread only when the user chose to start a new thread for a piece of work, for example on an out-of-scope card.",
      "Write the prompt so the new thread can work without this one: what you found, where (files, commands, errors), why it matters, and what is out of scope. The app adds a line that names this thread.",
      "State the problem and quote the user's own words about it. A solution you add is a proposal: only the problem and the user's words bind the new thread.",
    ],
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short thread title, shown in the sidebar." },
        prompt: {
          type: "string",
          description: "What the new thread should do, with all the context it needs.",
        },
        process: {
          type: "string",
          enum: ["lifecycle", "freeform"],
          description:
            "Process in a project that uses the task lifecycle. Default lifecycle. Choose freeform only when the user asked for a Freeform thread.",
        },
      },
      required: ["title", "prompt"],
    },
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const record = isRecord(params) ? params : {};
      const title = stringParam(record, "title") ?? "";
      const prompt = stringParam(record, "prompt") ?? "";
      const process = record["process"];
      const fail = (error: string): AgentToolResult<StartThreadToolDetails> => ({
        content: [{ type: "text", text: error }],
        details: { action: startThreadAction, title, prompt, error },
      });
      if (!title || !prompt) return fail("start_thread requires a title and a prompt.");
      if (process !== undefined && process !== "lifecycle" && process !== "freeform")
        return fail("process must be lifecycle or freeform.");
      return bridge.startThread(ctx, { title, prompt, ...(process ? { process } : {}) });
    },
  };
}

function createListThreadsTool(
  bridge: OrchestrationRuntimeBridge,
): ToolDefinition<any, OrchestrationToolDetails> {
  return {
    name: listThreadsToolName,
    label: "List threads",
    description:
      "List pi-gui threads in the current project and parent thread, or in another project.",
    promptSnippet:
      "list_threads: list pi-gui threads for the current project, another project, or every project.",
    promptGuidelines: [
      "Use list_threads before reading or messaging another pi-gui thread when you need the exact thread id.",
      'Pass workspace with a project name, path or id to list that project\'s threads, or "*" for every project.',
      "Use the returned thread id with read_thread or send_message_to_thread.",
    ],
    parameters: {
      type: "object",
      properties: {
        workspace: {
          type: "string",
          description:
            'Optional project name, path or id to list instead of the current project, or "*" for every project.',
        },
      },
    },
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const workspace = isRecord(params) ? stringParam(params, "workspace") : undefined;
      return bridge.listThreads(ctx, workspace ? { workspace } : {});
    },
  };
}

function createReadThreadTool(
  bridge: OrchestrationRuntimeBridge,
): ToolDefinition<any, OrchestrationToolDetails> {
  return {
    name: readThreadToolName,
    label: "Read thread",
    description: "Read a pi-gui thread transcript or child thread summary by id.",
    promptSnippet: "read_thread: read a pi-gui thread transcript by id.",
    promptGuidelines: [
      "Use read_thread with a thread id returned by list_threads or create_child_thread.",
      "Prefer reading a child thread before summarizing its status back to the parent.",
    ],
    parameters: {
      type: "object",
      properties: {
        thread_id: {
          type: "string",
          description: "Thread id, child thread id, or session id to read.",
        },
      },
      required: ["thread_id"],
    },
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const threadId = threadIdFromParams(params);
      if (!threadId) {
        return {
          content: [{ type: "text", text: "read_thread requires a thread_id." }],
          details: {
            action: readThreadAction,
            threadId: "",
            error: "read_thread requires a thread_id.",
          },
        };
      }
      return bridge.readThread(ctx, threadId);
    },
  };
}

function createSendMessageToThreadTool(
  bridge: OrchestrationRuntimeBridge,
): ToolDefinition<any, OrchestrationToolDetails> {
  return {
    name: sendMessageToThreadToolName,
    label: "Send message to thread",
    description:
      "Send a follow-up message to an existing pi-gui thread in this project or another project.",
    promptSnippet: "send_message_to_thread: send a follow-up to an existing pi-gui thread.",
    promptGuidelines: [
      "Use send_message_to_thread to follow up with an existing child, sibling, or other-project pi-gui thread.",
      "Use a thread id returned by list_threads or create_child_thread.",
    ],
    parameters: {
      type: "object",
      properties: {
        thread_id: {
          type: "string",
          description: "Thread id, child thread id, or session id to message.",
        },
        message: {
          type: "string",
          description: "Follow-up message to send.",
        },
      },
      required: ["thread_id", "message"],
    },
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const threadId = threadIdFromParams(params);
      const message = messageFromParams(params);
      if (!threadId || !message) {
        return {
          content: [
            { type: "text", text: "send_message_to_thread requires thread_id and message." },
          ],
          details: {
            action: sendMessageToThreadAction,
            threadId: threadId ?? "",
            message: message ?? "",
            error: "send_message_to_thread requires thread_id and message.",
          },
        };
      }
      return bridge.sendMessageToThread(ctx, { threadId, message });
    },
  };
}

function createArchiveChildThreadsTool(
  bridge: OrchestrationRuntimeBridge,
): ToolDefinition<any, OrchestrationToolDetails> {
  return {
    name: archiveChildThreadsToolName,
    label: "Archive idle child threads",
    description:
      "Archive idle threads under the current thread (its child threads, their children, and the subtask leads of the epic workflow it runs), with every thread under them, whatever their last run outcome, preserving their history and drafts. A target with a running or queued thread anywhere under it is skipped whole. Running, queued, not-started and unrelated threads are skipped. Archived threads can be restored from the sidebar.",
    promptSnippet:
      "archive_child_threads: archive idle child threads only when the user requests it.",
    promptGuidelines: [
      "Only use archive_child_threads after the user explicitly asks to archive idle child threads; never archive proactively.",
      "Use list_threads and read_thread to identify your own children and confirm their requested work is finished. A stopped model turn alone does not prove the task is done.",
      "Pass exact thread ids and report the archived and skipped results. Never stop tasks or discard queued messages to make them eligible.",
    ],
    parameters: {
      type: "object",
      properties: {
        thread_ids: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: 100,
          description: "Exact ids of idle threads under this thread, as list_threads returns them.",
        },
      },
      required: ["thread_ids"],
    },
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (
        !isRecord(params) ||
        !Array.isArray(params.thread_ids) ||
        params.thread_ids.length < 1 ||
        params.thread_ids.length > 100 ||
        !params.thread_ids.every(
          (id): id is string => typeof id === "string" && id.trim().length > 0,
        )
      ) {
        return {
          content: [
            { type: "text", text: "archive_child_threads requires 1–100 exact thread_ids." },
          ],
          details: {
            action: archiveChildThreadsAction,
            archived: [],
            skipped: [],
            error: "Invalid thread_ids",
          },
        };
      }
      return bridge.archiveChildThreads(
        ctx,
        params.thread_ids.map((id: string) => id.trim()),
      );
    },
  };
}

function createStopChildThreadTool(
  bridge: OrchestrationRuntimeBridge,
): ToolDefinition<any, OrchestrationToolDetails> {
  return {
    name: stopChildThreadToolName,
    label: "Stop child thread",
    description:
      "Stop a direct child thread whose work must end now, for example because its pull request was merged: its run ends, its queued messages are dropped, and its transcript notes who stopped it and why.",
    promptSnippet: "stop_child_thread: stop a direct child thread whose work must end now.",
    promptGuidelines: [
      "Use stop_child_thread only when a child's work must end now, for example because its pull request was merged. An idle child needs no stop before archive_child_threads.",
      "Always give the reason; the child's transcript shows it.",
    ],
    parameters: {
      type: "object",
      properties: {
        thread_id: {
          type: "string",
          description: "Direct child thread id returned by create_child_thread or list_threads.",
        },
        reason: {
          type: "string",
          description: "Why the child is stopped, shown in its transcript.",
        },
      },
      required: ["thread_id", "reason"],
    },
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const threadId = threadIdFromParams(params);
      const reason = isRecord(params) ? stringParam(params, "reason") : undefined;
      if (!threadId || !reason) {
        const error = "stop_child_thread requires thread_id and reason.";
        return {
          content: [{ type: "text", text: error }],
          details: {
            action: stopChildThreadAction,
            threadId: threadId ?? "",
            reason: reason ?? "",
            error,
          },
        };
      }
      return bridge.stopChildThread(ctx, { threadId, reason });
    },
  };
}

export function createOrchestrationRuntimeTools(
  bridge: OrchestrationRuntimeBridge,
  approvals: Map<string, HelperSettings> = new Map(),
): readonly ToolDefinition<any, OrchestrationToolDetails>[] {
  return [
    createCreateChildThreadTool(bridge, approvals),
    createStartThreadTool(bridge),
    createListThreadsTool(bridge),
    createReadThreadTool(bridge),
    createSendMessageToThreadTool(bridge),
    createArchiveChildThreadsTool(bridge),
    createStopChildThreadTool(bridge),
  ];
}

export const MERMAID_DIAGRAM_GUIDELINE =
  "When a diagram helps (flowcharts, sequence diagrams, state machines, architecture or data flow), write it as a fenced code block with the language mermaid. pi-gui renders it as a diagram. Do not draw diagrams with ASCII art.";

export function createOrchestrationRuntimeExtension(
  bridge: OrchestrationRuntimeBridge,
): ExtensionFactory {
  return (pi: ExtensionAPI) => {
    const helperSettings = new Map<string, HelperSettings>();
    for (const tool of createOrchestrationRuntimeTools(bridge, helperSettings)) {
      pi.registerTool(tool);
    }
    pi.on("before_agent_start", (event) => {
      event.systemPromptOptions.promptGuidelines.push(MERMAID_DIAGRAM_GUIDELINE);
    });
    let threadContext: ExtensionContext | undefined;
    const pushPullRequests = async (ctx: ExtensionContext): Promise<void> => {
      try {
        const pullRequests = await bridge.pullRequests(ctx, AbortSignal.timeout(2_000));
        if (pullRequests)
          pi.events.emit(pullRequestsEvent, {
            sessionId: ctx.sessionManager.getSessionId(),
            pullRequests,
          });
      } catch {
        // No list: the cards show no pull request line.
      }
    };
    pi.on("session_start", (_event, ctx) => {
      threadContext = ctx;
      pushPullRequests(ctx).catch(() => undefined);
    });
    // pi awaits this before `agent_settled`, so the cards raised then see the latest list.
    pi.on("agent_end", (_event, ctx) => pushPullRequests(ctx));
    // The bus is shared by the session's extensions; only this thread's own requests count.
    const ownContext = (data: unknown) => {
      const ctx = threadContext;
      return ctx && isRecord(data) && data.sessionId === ctx.sessionManager.getSessionId()
        ? ctx
        : undefined;
    };
    pi.events.on(helperSettingsEvent, (data) => {
      if (
        !ownContext(data) ||
        !isRecord(data) ||
        typeof data.toolCallId !== "string" ||
        !isRecord(data.settings)
      )
        return;
      helperSettings.set(data.toolCallId, data.settings as HelperSettings);
    });
    // A call stopped before it runs never takes its approval, and a later call may reuse its id.
    pi.on("tool_execution_end", (event) => {
      helperSettings.delete(event.toolCallId);
    });
    pi.events.on(decisionPolicyEvent, (data) => {
      const ctx = ownContext(data);
      if (!ctx || !isRecord(data) || typeof data.reply !== "function") return;
      (data.reply as (answer: Promise<DecisionPolicy>) => void)(bridge.decisionPolicy(ctx));
    });
    pi.events.on(archiveTaskEvent, (data) => {
      const ctx = ownContext(data);
      if (!ctx) return;
      bridge.archiveTask(ctx).catch((error: unknown) => {
        console.error("[orchestration] archive request failed:", error);
      });
    });
    pi.events.on(parentCommandEvent, (data) => {
      const ctx = ownContext(data);
      if (!ctx || !isRecord(data) || typeof data.command !== "string" || data.command === "")
        return;
      bridge.runParentCommand(ctx, data.command).catch((error: unknown) => {
        console.error("[orchestration] parent command failed:", error);
      });
    });
    pi.events.on(archiveTaskPendingEvent, (data) => {
      const ctx = ownContext(data);
      if (!ctx) return;
      bridge.archiveTaskPending(ctx).catch((error: unknown) => {
        console.error("[orchestration] archive pending request failed:", error);
      });
    });
    pi.events.on(mergeQueueJoinEvent, (data) => {
      const ctx = ownContext(data);
      if (
        !ctx ||
        !isRecord(data) ||
        typeof data.pr !== "number" ||
        typeof data.url !== "string" ||
        typeof data.base !== "string"
      )
        return;
      bridge
        .joinMergeQueue(ctx, { pr: data.pr, url: data.url, base: data.base })
        .catch((error: unknown) => {
          console.error("[orchestration] merge queue join failed:", error);
        });
    });
    pi.events.on(mergeNoticeEvent, (data) => {
      const ctx = ownContext(data);
      if (!ctx || !isRecord(data) || typeof data.body !== "string" || data.body === "") return;
      bridge.mergeNotice(ctx, data.body);
    });
    pi.events.on(notificationsMutedEvent, (data) => {
      const ctx = ownContext(data);
      if (!ctx) return;
      bridge.muteNotifications(ctx);
    });
    pi.events.on(taskDoneEvent, (data) => {
      const ctx = ownContext(data);
      if (!ctx) return;
      bridge.standDownTask(ctx).catch((error: unknown) => {
        console.error("[orchestration] task stand-down failed:", error);
      });
    });
  };
}

export function createChildThreadPromptFromParams(params: unknown): string | undefined {
  if (!isRecord(params)) {
    return undefined;
  }
  const prompt = typeof params.prompt === "string" ? params.prompt.trim() : "";
  return prompt || undefined;
}

export function createChildThreadPromptFromToolOutput(output: unknown): string | undefined {
  if (!isRecord(output) || !isRecord(output.details)) {
    return undefined;
  }
  if (output.details.action !== createChildThreadAction) {
    return undefined;
  }
  return createChildThreadPromptFromParams(output.details);
}

export function listThreadsRequestedFromToolOutput(output: unknown): boolean {
  return toolOutputDetails(output)?.action === listThreadsAction;
}

export function readThreadIdFromToolOutput(output: unknown): string | undefined {
  const details = toolOutputDetails(output);
  if (details?.action !== readThreadAction) {
    return undefined;
  }
  return threadIdFromParams(details);
}

export function sendMessageToThreadFromToolOutput(
  output: unknown,
): { readonly threadId: string; readonly message: string } | undefined {
  const details = toolOutputDetails(output);
  if (details?.action !== sendMessageToThreadAction) {
    return undefined;
  }
  const threadId = threadIdFromParams(details);
  const message = messageFromParams(details);
  if (!threadId || !message) {
    return undefined;
  }
  return { threadId, message };
}

function toolOutputDetails(output: unknown): Record<string, unknown> | undefined {
  if (!isRecord(output) || !isRecord(output.details)) {
    return undefined;
  }
  return output.details;
}

function threadIdFromParams(params: unknown): string | undefined {
  if (!isRecord(params)) {
    return undefined;
  }
  const threadId =
    stringParam(params, "thread_id") ??
    stringParam(params, "threadId") ??
    stringParam(params, "id");
  return threadId || undefined;
}

function messageFromParams(params: unknown): string | undefined {
  if (!isRecord(params)) {
    return undefined;
  }
  const message = stringParam(params, "message") ?? stringParam(params, "text");
  return message || undefined;
}

function stringParam(params: Record<string, unknown>, key: string): string | undefined {
  const value = params[key];
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed || undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
