import {
  createContext,
  forwardRef,
  Fragment,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
} from "react";
import { LimitStatusStrip } from "./limit-status-strip";
import type { ProviderLimitStatus } from "../../../contracts/limit-status";
import { useRenderSection } from "../../lib/lag-probe";
import { useRenderCount } from "../../lib/render-counts";
import { RelativeTime } from "../../lib/relative-time";
import { useStableList, useStableProps } from "../../lib/stable-props";
import { ModelMarkBadge } from "./model-mark-glyph";
import { modelMark } from "./model-mark";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type {
  AppView,
  SessionRecord,
  ThreadGrouping,
  WorkspaceRecord,
  WorktreeRecord,
} from "../../../contracts/desktop-state";
import {
  ArchiveIcon,
  CheckIcon,
  MoonIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  BacklogIcon,
  ClockIcon,
  CustomizeSidebarIcon,
  FolderIcon,
  PinIcon,
  FolderPlusIcon,
  MergeQueueIcon,
  PlusIcon,
  RestoreIcon,
  SettingsIcon,
  WarningIcon,
  TaskProgressLoop,
  WorktreeIcon,
} from "../../ui/icons";
import { useTranslation } from "../../i18n";
import { activityRows } from "../../../contracts/thread-activity-rows";
import { describedBy, taskProgressRows } from "../../../contracts/task-progress";
import {
  claudeCodeNeedsAttention,
  useClaudeCodeStatus,
} from "../claude-code/use-claude-code-status";
import { useMcpStatus } from "../mcp/use-mcp-status";
import { WorkspaceProjectIcon, type ProjectIconState } from "./workspace-project-icon";
import { usePupSkillsStatus } from "../skills/pup-skills";
import type { SettingsSection } from "../settings/settings-sections";
import {
  isFinishedStage,
  shownStage,
  splitStageTitle,
  type ShownStage,
} from "../../../contracts/stage-title";
import {
  getDesktopShortcutLabel,
  THREAD_SHORTCUT_SLOT_COUNT,
  type PiDesktopApi,
} from "../../../contracts/ipc";
import { RunMenuButton } from "../project-runs/run-menu";
import { archiveAsks, question, stageBadgeView } from "../../../contracts/client-core";
import { rowButton } from "../../../contracts/thread-action-facts";
import { MergeQueueSection } from "../merge-queue/merge-queue-section";
import type {
  MergeQueueLaneView,
  MergeQueuePlace,
  MergeQueueMergedRecord,
} from "../../../contracts/merge-queue";
import {
  ScriptRunActionsContext,
  ScriptRunRow,
  type ScriptRunActions,
} from "../project-runs/run-row";
import {
  ThreadStartActionsContext,
  ThreadStartRow,
  type ThreadStartActions,
} from "./thread-start-row";
import {
  PAUSE_ALL_KEY,
  RESUME_ALL_KEY,
  scriptRunKey,
  threadStartKey,
} from "../../app/actions/action-keys";
import { threadGroupingRequest, workspaceCollapsedRequest } from "../../app/actions/layout-toggles";
import { earlyPatch } from "../../app/actions/state-patches";
import { PaneResizeHandle, type PaneWidthBounds } from "../../ui/pane-resize-handle";
import { usePersistedPaneWidth } from "../../ui/use-persisted-pane-width";
import { sessionLastInteractedAt } from "../../../contracts/thread-recency";
import type { WorkspaceMenuState } from "./hooks/use-workspace-menu";
import type { ThreadMenuState } from "./hooks/use-thread-actions";
import { archiveThreadShortcut, ThreadActionsMenu } from "./thread-actions";
import {
  recencyHistoryExpansionKey,
  flattenThreadTrees,
  folderActivity,
  sessionThreadKey,
  sidebarRowKey,
  threadIndicator,
  runningSource,
  ciSource,
  quietMark,
  threadHistoryPreview,
  visibleThreadShortcutOrder,
  workspaceHistoryExpansionKey,
  listedThreadKeys,
  rolledUpWorkers,
  type RecencyThreadSection,
  type ScriptRunListEntry,
  type SidebarListRow,
  type ThreadSidebarModel,
  type ThreadListEntry,
  type WorkspaceThreadGroup,
} from "../../../contracts/thread-groups";
import { quietMarkTitle } from "../../../contracts/quiet-mark-title";
import { useFolderActivity } from "./folder-activity-preference";
import {
  quickAnswerProgressText,
  splitQuestionTitle,
  type QuickAnswerDialog,
} from "../../../contracts/question-dialogs";
import { useThreadShortcutHintsVisible } from "./thread-shortcut-hints";
import type { Dispatch, SetStateAction } from "react";
import type { ScriptRunRecord } from "../../../contracts/project-runs";
import type { DesktopAppState, StartupDiagnostic } from "../../../contracts/desktop-state";
import { StartupProblemsDialog } from "../startup-problems/startup-problems-dialog";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import {
  quickAnswerKey,
  threadRowActionKeys,
  PICK_WORKSPACE_KEY,
  SIDEBAR_REORDER_KEY,
  THREAD_GROUPING_KEY,
  threadArchiveKey,
  threadPinKey,
  workspaceActionKeys,
  workspaceIconKey,
  workspaceCollapseKey,
  workspaceRemoveKey,
  workspaceRenameKey,
  worktreeRemoveKey,
} from "../../app/actions/action-keys";
import {
  useActionStatuses,
  useActiveActionKeys,
  logUnexpectedActionError,
  usePendingKeys,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";

interface SidebarProps {
  readonly activeView: AppView;
  readonly selectedRunId: string;
  readonly selectedStartId: string;
  readonly scriptRuns: readonly ScriptRunRecord[];
  readonly startupDiagnostics: readonly StartupDiagnostic[];
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly selectedSession: SessionRecord | undefined;
  readonly visibleWorkspaces: readonly WorkspaceRecord[];
  readonly threadSidebarModel: ThreadSidebarModel;
  readonly threadGrouping: ThreadGrouping;
  readonly quickAnswers: boolean;
  readonly pausedThreadCount: number;
  /** The merge queue's lanes and its last merges, newest first. */
  readonly mergeQueue: {
    readonly lanes: readonly MergeQueueLaneView[];
    readonly merged: readonly MergeQueueMergedRecord[];
  };
  readonly providerLimits: readonly ProviderLimitStatus[];
  readonly pauseAllAvailable: boolean;
  readonly collapsedWorkspaceIds: readonly string[];
  readonly linkedWorktreeByWorkspaceId: ReadonlyMap<string, WorktreeRecord>;
  readonly wsMenu: WorkspaceMenuState;
  readonly threadMenu: ThreadMenuState;
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
  readonly onNewThread: (workspaceId?: string) => void;
  readonly onSetActiveView: (view: AppView) => void;
  readonly backlog: {
    /** Some registered repository has a Backlog.md backlog. */
    readonly available: boolean;
    /** Repository discovery has answered, so `available` is final for these workspaces. */
    readonly discovered: boolean;
    /** Workspaces (repositories and their worktrees) whose repository has a backlog. */
    readonly workspaceIds: ReadonlySet<string>;
    readonly openTask: (workspaceId: string, taskId: string) => void;
  };
  readonly onOpenSkills: (workspaceId?: string) => void;
  readonly onOpenSettings: (workspaceId?: string, section?: SettingsSection) => void;
  readonly onArchiveSession: (target: { workspaceId: string; sessionId: string }) => void;
  readonly onSelectSession: (target: { workspaceId: string; sessionId: string }) => void;
  readonly onSetSessionPinned: (
    target: { workspaceId: string; sessionId: string },
    pinned: boolean,
  ) => void;
  readonly onUnarchiveSession: (target: { workspaceId: string; sessionId: string }) => void;
  readonly threadShortcutOrderRef: MutableRefObject<readonly ThreadListEntry[] | null>;
  readonly expandedThreads: ExpandedThreadsState;
}

type ExpandedThreadsState = readonly [
  ReadonlySet<string>,
  Dispatch<SetStateAction<ReadonlySet<string>>>,
];

type PausedMarkKey =
  | "turnSlots.pausedHighLoad"
  | "turnSlots.pausedLowDisk"
  | "turnSlots.pausedDiskFull"
  | "turnSlots.childPausedHighLoad"
  | "turnSlots.childPausedLowDisk"
  | "turnSlots.childPausedDiskFull";

/** The title of the paused mark: the row's own reason, else the first nested child's. */
function pausedMarkTitle(thread: ThreadListEntry): PausedMarkKey {
  const reasonOf = (entry: ThreadListEntry) =>
    entry.session.turnWait ?? (entry.session.pause?.cause === "disk" ? "disk-critical" : undefined);
  const named = (reason: string | undefined, child: boolean): PausedMarkKey | undefined =>
    reason === "disk-low"
      ? child
        ? "turnSlots.childPausedLowDisk"
        : "turnSlots.pausedLowDisk"
      : reason === "disk-critical"
        ? child
          ? "turnSlots.childPausedDiskFull"
          : "turnSlots.pausedDiskFull"
        : reason === "load"
          ? child
            ? "turnSlots.childPausedHighLoad"
            : "turnSlots.pausedHighLoad"
          : undefined;
  const own = named(reasonOf(thread), false);
  if (own) return own;
  const visit = (entries: readonly ThreadListEntry[]): PausedMarkKey | undefined => {
    for (const entry of entries) {
      const found = named(reasonOf(entry), true) ?? visit(entry.children ?? []);
      if (found) return found;
    }
    return undefined;
  };
  return visit(thread.children ?? []) ?? "turnSlots.childPausedHighLoad";
}

/**
 * The parents the user opened; every parent starts collapsed on launch. The caller owns it
 * so it survives the full-screen settings views, which unmount the sidebar.
 */
export function useExpandedThreads(): ExpandedThreadsState {
  return useState<ReadonlySet<string>>(() => new Set());
}

const SIDEBAR_WIDTH_RANGE = { min: 200, max: 520 } as const;

function sidebarWidthBounds(_sidebar: HTMLElement, shell: HTMLElement): PaneWidthBounds {
  return {
    min: SIDEBAR_WIDTH_RANGE.min,
    max: Math.floor(Math.min(SIDEBAR_WIDTH_RANGE.max, shell.clientWidth * 0.45)),
  };
}

const IS_MAC = typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent);

interface ThreadShortcutBadge {
  readonly slot: number;
  readonly label: string;
}

const NO_SHORTCUT_KEYS: readonly string[] = [];

type SessionTarget = { workspaceId: string; sessionId: string };

/** A sidebar answer that was sent and has no outcome yet: the row keeps showing it. */
interface AnsweringQuickAnswer {
  readonly dialog: QuickAnswerDialog;
  readonly option: string;
}

const ThreadListContext = createContext<
  | {
      readonly shortcuts: ReadonlyMap<string, ThreadShortcutBadge> | undefined;
      readonly expanded: ReadonlySet<string>;
      readonly toggle: (key: string) => void;
      readonly threadsViewActive: boolean;
      readonly quickAnswersOn: boolean;
      readonly answering: ReadonlyMap<string, AnsweringQuickAnswer>;
      readonly sendQuickAnswer: (
        thread: ThreadListEntry,
        dialog: QuickAnswerDialog,
        option: string,
      ) => void;
      readonly backlogWorkspaceIds: ReadonlySet<string>;
      readonly openBacklogTask: (workspaceId: string, taskId: string) => void;
      readonly selectedKey: string;
      readonly threadMenu: ThreadMenuState;
      readonly onSelectSession: (target: SessionTarget) => void;
      readonly onSetSessionPinned: (target: SessionTarget, pinned: boolean) => void;
      readonly onArchiveSession: (target: SessionTarget) => void;
    }
  | undefined
>(undefined);

type SidebarBodyProps = Omit<
  SidebarProps,
  "expandedThreads" | "wsMenu" | "threadMenu" | "backlog"
> & {
  readonly wsMenu: WorkspaceMenuState;
  readonly threadMenu: ThreadMenuState;
  readonly backlog: SidebarProps["backlog"];
  readonly expanded: ReadonlySet<string>;
  readonly setExpanded: Dispatch<SetStateAction<ReadonlySet<string>>>;
};

/**
 * App rebuilds most of these props on every render (a key press in the composer), so the body
 * sees forwarders for functions and re-renders only when data changes.
 */
export function Sidebar(props: SidebarProps) {
  const wsMenu = useStableProps(props.wsMenu);
  const threadMenu = useStableProps(props.threadMenu);
  const backlog = useStableProps(props.backlog);
  const mergeQueue = useStableProps(props.mergeQueue);
  const {
    expandedThreads: [expanded, setExpanded],
    ...rest
  } = props;
  const stable = useStableProps({
    ...rest,
    wsMenu,
    threadMenu,
    backlog,
    mergeQueue,
    expanded,
    setExpanded,
  });
  return <SidebarBody {...stable} />;
}

const SidebarBody = memo(function SidebarBody(props: SidebarBodyProps) {
  useRenderSection("render:sidebar");
  useRenderCount("sidebar");
  const {
    activeView,
    selectedRunId,
    selectedStartId,
    scriptRuns,
    startupDiagnostics,
    selectedWorkspace,
    selectedSession,
    visibleWorkspaces,
    threadSidebarModel,
    threadGrouping,
    quickAnswers,
    pausedThreadCount,
    mergeQueue,
    providerLimits,
    pauseAllAvailable,
    collapsedWorkspaceIds,
    linkedWorktreeByWorkspaceId,
    wsMenu,
    threadMenu,
    api,
    onNewThread,
    onSetActiveView,
    onOpenSkills,
    onOpenSettings,
    onArchiveSession,
    onSelectSession,
    onSetSessionPinned,
    onUnarchiveSession,
    threadShortcutOrderRef,
    expanded: expandedThreads,
    setExpanded: setExpandedThreads,
    runStateAction,
    backlog,
  } = props;

  const threadStartActions: ThreadStartActions = {
    activeView,
    selectedStartId,
    select: (startId) => {
      runStateAction({
        key: threadStartKey(startId),
        label: "Opening thread...",
        run: () => api.selectThreadStart(startId),
      }).catch(logUnexpectedActionError);
    },
  };

  const scriptRunActions: ScriptRunActions = {
    api,
    runStateAction,
    runs: scriptRuns,
    activeView,
    selectedRunId,
    select: (runId) => {
      runStateAction({
        key: scriptRunKey(runId),
        label: "Opening run...",
        run: () => api.selectScriptRun(runId),
      }).catch(logUnexpectedActionError);
    },
    stop: (runId) => {
      runStateAction({
        key: scriptRunKey(runId),
        label: "Stopping...",
        run: () => api.stopScriptRun(runId),
      }).catch(logUnexpectedActionError);
    },
    setArchived: (runId, archived) => {
      runStateAction({
        key: scriptRunKey(runId),
        label: archived ? "Archiving..." : "Restoring...",
        quiet: true,
        optimistic: earlyPatch({ kind: "archiveRun", run: runId, archived }),
        run: () => api.setScriptRunArchived(runId, archived),
      }).catch(logUnexpectedActionError);
    },
  };

  const { t } = useTranslation();
  const mcpWorkspaceId = selectedWorkspace?.rootWorkspaceId ?? selectedWorkspace?.id;
  const { status: mcpStatus } = useMcpStatus(mcpWorkspaceId, { isSelectedFolder: true });
  const mcpAttentionCount =
    mcpStatus?.servers?.filter(
      (server) => server.state === "needs-auth" || server.state === "failed",
    ).length ?? 0;
  const pupSkillsStatus = usePupSkillsStatus();
  const pupNeedsAttention = pupSkillsStatus !== undefined && pupSkillsStatus.state !== "ok";
  // The sidebar mounts again on every return from Settings, and both states arrive over IPC after
  // it does, so these say when its badges reflect a loaded state (tests wait on them).
  const mcpBadgeState =
    mcpStatus?.servers === undefined ? "loading" : mcpStatus.checking ? "checking" : "ready";
  const { status: claudeCodeStatus } = useClaudeCodeStatus();
  const claudeCodeAttention = claudeCodeNeedsAttention(claudeCodeStatus);
  const [sidebarWidth, setSidebarWidth] = usePersistedPaneWidth(
    "pi-gui.sidebar-width",
    SIDEBAR_WIDTH_RANGE,
  );
  const sidebarWidthStyle: (CSSProperties & { "--sidebar-width": string }) | undefined =
    sidebarWidth === undefined ? undefined : { "--sidebar-width": `${sidebarWidth}px` };
  const [activeId, setActiveId] = useState<string | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [startupProblemsOpen, setStartupProblemsOpen] = useState(false);
  const [expandedHistory, setExpandedHistory] = useState<ReadonlySet<string>>(() => new Set());
  const toggleThread = useCallback(
    (key: string) =>
      setExpandedThreads((current) => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    [setExpandedThreads],
  );
  const commandHeld = useThreadShortcutHintsVisible(api.platform);
  const collapsedFolderIds = new Set(collapsedWorkspaceIds);
  const groupingStatuses = useActionStatuses([THREAD_GROUPING_KEY]);
  const reorderStatuses = useActionStatuses([SIDEBAR_REORDER_KEY]);
  const pickFolderStatuses = useActionStatuses([PICK_WORKSPACE_KEY]);
  const groupingBusy = isActionBusy(groupingStatuses);
  const pickFolderBusy = isActionBusy(pickFolderStatuses);
  const threadsHeaderStatuses = useActionStatuses([
    THREAD_GROUPING_KEY,
    PICK_WORKSPACE_KEY,
    SIDEBAR_REORDER_KEY,
  ]);
  const pickFolder = () => {
    void runStateAction({
      key: PICK_WORKSPACE_KEY,
      label: "Opening folder...",
      run: () => api.pickWorkspace(),
    }).catch(logUnexpectedActionError);
  };
  const setFolderCollapsed = (workspaceId: string, collapsed: boolean) => {
    void runStateAction(workspaceCollapsedRequest(api, workspaceId, collapsed)).catch(
      logUnexpectedActionError,
    );
  };
  const shortcutOrder = visibleThreadShortcutOrder({
    grouping: threadGrouping,
    model: threadSidebarModel,
    expandedHistory,
    archivedOpen,
    collapsedWorkspaceIds,
    expandedThreadKeys: expandedThreads,
  });
  threadShortcutOrderRef.current = shortcutOrder;
  const shortcutKeys = useStableList(
    commandHeld
      ? shortcutOrder.slice(0, THREAD_SHORTCUT_SLOT_COUNT).map(sessionThreadKey)
      : NO_SHORTCUT_KEYS,
  );
  const shortcutByKey = useMemo(
    () =>
      commandHeld
        ? new Map(
            shortcutKeys.map((key, index) => {
              const slot = index + 1;
              return [
                key,
                { slot, label: getDesktopShortcutLabel(api.platform, String(slot)) },
              ] as const;
            }),
          )
        : undefined,
    [commandHeld, shortcutKeys, api.platform],
  );
  const selectedKey = `${selectedWorkspace?.id}:${selectedSession?.id}`;
  const [answering, setAnswering] = useState<ReadonlyMap<string, AnsweringQuickAnswer>>(
    () => new Map(),
  );
  const sendQuickAnswer = useCallback(
    (thread: ThreadListEntry, dialog: QuickAnswerDialog, option: string) => {
      const threadKey = sessionThreadKey(thread);
      setAnswering((current) => new Map(current).set(threadKey, { dialog, option }));
      void runStateAction({
        key: quickAnswerKey(thread.workspaceId, thread.session.id),
        label: quickAnswerProgressText(dialog, option) ?? "Answering...",
        run: () =>
          api.answerQuestionCard(thread.workspaceId, thread.session.id, {
            requestId: dialog.requestId,
            option,
            untilOutcome: true,
          }),
      })
        .catch(logUnexpectedActionError)
        .finally(() =>
          setAnswering((current) => {
            const next = new Map(current);
            next.delete(threadKey);
            return next;
          }),
        );
    },
    [api, runStateAction],
  );
  const listedThreads = useMemo(() => listedThreadKeys(threadSidebarModel), [threadSidebarModel]);
  const threadListContext = useMemo(
    () => ({
      shortcuts: shortcutByKey,
      expanded: expandedThreads,
      toggle: toggleThread,
      threadsViewActive: activeView === "threads",
      quickAnswersOn: quickAnswers,
      answering,
      sendQuickAnswer,
      backlogWorkspaceIds: backlog.workspaceIds,
      openBacklogTask: backlog.openTask,
      selectedKey,
      threadMenu,
      onSelectSession,
      onSetSessionPinned,
      onArchiveSession,
    }),
    [
      shortcutByKey,
      expandedThreads,
      toggleThread,
      activeView,
      quickAnswers,
      answering,
      sendQuickAnswer,
      backlog.workspaceIds,
      backlog.openTask,
      selectedKey,
      threadMenu,
      onSelectSession,
      onSetSessionPinned,
      onArchiveSession,
    ],
  );

  useEffect(() => {
    return () => {
      threadShortcutOrderRef.current = null;
    };
  }, [threadShortcutOrderRef]);

  // Rename can start from the header, Cmd-K or its shortcut, so reveal the
  // row that holds the rename field when it sits in a collapsed group.
  const renameSessionId = threadMenu.renameSessionId;
  useEffect(() => {
    if (!renameSessionId) return;
    const holds = (threads: readonly ThreadListEntry[]) =>
      flattenThreadTrees(threads).some((thread) => thread.session.id === renameSessionId);
    if (holds(threadSidebarModel.archivedThreads)) {
      setArchivedOpen(true);
      return;
    }
    const keys = [
      ...threadSidebarModel.recencySections
        .filter((section) => holds(section.threads))
        .map((section) => recencyHistoryExpansionKey(section.bucket)),
      ...threadSidebarModel.workspaceGroups
        .filter((group) => holds(group.threads))
        .map((group) => workspaceHistoryExpansionKey(group.workspace.id)),
    ];
    setExpandedHistory((current) =>
      keys.every((key) => current.has(key)) ? current : new Set([...current, ...keys]),
    );
    // A folded folder hides the rename field; open it so the input is reachable.
    // Time grouping shows no folder threads, so leave the folded set alone there.
    for (const group of threadGrouping === "workspace" ? threadSidebarModel.workspaceGroups : []) {
      if (holds(group.threads) && collapsedFolderIds.has(group.workspace.id)) {
        setFolderCollapsed(group.workspace.id, false);
      }
    }
    // Reveal once per rename; later list changes should not reopen groups.
  }, [renameSessionId]);

  // Reveal ancestors when another surface selects or renames a nested thread. It runs
  // once per target and ancestor path, so a parent the user collapses stays collapsed
  // through later state pushes; a path that changes (links arriving late) reveals again.
  const revealedPathRef = useRef<{ select?: string; rename?: string }>({});
  useEffect(() => {
    const entries = new Map(
      threadSidebarModel.recencyOrder.map((entry) => [sessionThreadKey(entry), entry]),
    );
    let entry = renameSessionId
      ? threadSidebarModel.recencyOrder.find((item) => item.session.id === renameSessionId)
      : entries.get(`${selectedWorkspace?.id}:${selectedSession?.id}`);
    const target = entry ? sessionThreadKey(entry) : "";
    const ancestors = new Set<string>();
    while (entry?.parentKey && !ancestors.has(entry.parentKey)) {
      ancestors.add(entry.parentKey);
      entry = entries.get(entry.parentKey);
    }
    // Rename and selection reveal separately: renaming the selected thread needs its row
    // mounted, and ending a rename must not reopen what the user collapsed since.
    const path = [target, ...ancestors].join("\n");
    const kind = renameSessionId ? "rename" : "select";
    // Each rename is its own reveal, even of the same thread.
    if (!renameSessionId) revealedPathRef.current = { select: revealedPathRef.current.select };
    if (revealedPathRef.current[kind] === path) return;
    revealedPathRef.current = { ...revealedPathRef.current, [kind]: path };
    setExpandedThreads((current) => {
      if ([...ancestors].every((key) => current.has(key))) return current;
      return new Set([...current, ...ancestors]);
    });
  }, [
    selectedWorkspace?.id,
    selectedSession?.id,
    renameSessionId,
    threadSidebarModel.recencyOrder,
  ]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const pinnedSortableId = (thread: ThreadListEntry) => `pinned:${sessionThreadKey(thread)}`;
  const pinnedSessionKeyFromSortableId = (id: string) =>
    id.startsWith("pinned:") ? id.slice("pinned:".length) : id;

  // Collision detection based on workspace row headers only (~30px top of each group),
  // not the full group height including all sessions.
  const headerCollision: CollisionDetection = (args) => {
    if (String(args.active.id).startsWith("pinned:")) {
      const pointerY = args.pointerCoordinates?.y;
      if (pointerY == null) return [];
      let closest: { id: string; distance: number } | null = null;
      for (const container of args.droppableContainers) {
        const containerId = String(container.id);
        if (!containerId.startsWith("pinned:") || containerId === String(args.active.id)) {
          continue;
        }
        const rect = container.rect.current;
        if (!rect) continue;
        const rowCenter = rect.top + rect.height / 2;
        const distance = Math.abs(pointerY - rowCenter);
        if (!closest || distance < closest.distance) {
          closest = { id: containerId, distance };
        }
      }
      return closest
        ? [
            {
              id: closest.id,
              data: {
                droppableContainer: args.droppableContainers.find(
                  (c) => String(c.id) === closest!.id,
                )!,
              },
            },
          ]
        : [];
    }
    const pointerY = args.pointerCoordinates?.y;
    if (pointerY == null) return [];

    let closest: { id: string; distance: number } | null = null;
    for (const container of args.droppableContainers) {
      if (String(container.id).startsWith("pinned:")) {
        continue;
      }
      const rect = container.rect.current;
      if (!rect) continue;
      const headerCenter = rect.top + 15; // center of the ~30px workspace row header
      const distance = Math.abs(pointerY - headerCenter);
      if (!closest || distance < closest.distance) {
        closest = { id: String(container.id), distance };
      }
    }
    return closest
      ? [
          {
            id: closest.id,
            data: {
              droppableContainer: args.droppableContainers.find(
                (c) => String(c.id) === closest!.id,
              )!,
            },
          },
        ]
      : [];
  };

  // recencyOrder holds every unarchived thread, including children nested under another folder's parent.
  const folderHasThreads = (folderId: string) =>
    threadSidebarModel.recencyOrder.some((thread) => thread.folderId === folderId) ||
    threadSidebarModel.archivedThreads.some((thread) => thread.folderId === folderId);
  const showFolderRow = (group: WorkspaceThreadGroup) =>
    threadGrouping === "workspace" || !folderHasThreads(group.workspace.id);
  const rootGroups = threadSidebarModel.workspaceGroups.filter(
    (group) => group.workspace.kind === "primary" && showFolderRow(group),
  );
  const orphanGroups = threadSidebarModel.workspaceGroups.filter(
    (group) => group.workspace.kind !== "primary" && showFolderRow(group),
  );
  const pinnedThreads = threadSidebarModel.pinnedThreads;
  const pinnedSortableIds = pinnedThreads.map(pinnedSortableId);
  const rootGroupIds = rootGroups.map((group) => group.workspace.id);
  const canDrag = rootGroups.length > 1;

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    if (String(active.id).startsWith("pinned:")) {
      const oldIndex = pinnedSortableIds.indexOf(String(active.id));
      const newIndex = pinnedSortableIds.indexOf(String(over.id));
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;

      const newOrder = arrayMove(pinnedSortableIds, oldIndex, newIndex).map(
        pinnedSessionKeyFromSortableId,
      );
      void runStateAction({
        ...reorder("pinnedSessionOrder", newOrder),
        run: () => api.reorderPinnedSessions(newOrder),
      }).catch(logUnexpectedActionError);
      return;
    }

    const oldIndex = rootGroupIds.indexOf(String(active.id));
    const newIndex = rootGroupIds.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;

    const newOrder = arrayMove(rootGroupIds, oldIndex, newIndex);
    void runStateAction({
      ...reorder("workspaceOrder", newOrder),
      run: () => api.reorderWorkspaces(newOrder),
    }).catch(logUnexpectedActionError);
  }

  // The optimistic order keeps the row in place until main answers; a failure drops only this patch.
  function reorder(field: "workspaceOrder" | "pinnedSessionOrder", order: readonly string[]) {
    return {
      key: SIDEBAR_REORDER_KEY,
      label: "Saving order...",
      replacePending: true,
      optimistic: (state: DesktopAppState) => ({ ...state, [field]: order }),
    };
  }

  const activeFolder = activeId
    ? rootGroups.find((group) => group.workspace.id === activeId)?.workspace
    : undefined;
  const activePinnedThread = activeId?.startsWith("pinned:")
    ? pinnedThreads.find((thread) => pinnedSortableId(thread) === activeId)
    : undefined;

  function toggleHistoryExpanded(key: string) {
    setExpandedHistory((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  return (
    <aside
      className="sidebar"
      data-mcp-status={mcpBadgeState}
      data-pup-state={pupSkillsStatus?.state ?? "loading"}
      id="primary-sidebar"
      style={sidebarWidthStyle}
    >
      <PaneResizeHandle
        className="sidebar__resize-handle"
        label="Sidebar width"
        controls="primary-sidebar"
        edge="right"
        bounds={sidebarWidthBounds}
        onResize={setSidebarWidth}
        onReset={() => setSidebarWidth(undefined)}
      />
      <div className="sidebar__top">
        <button
          className="sidebar__new"
          type="button"
          disabled={!selectedWorkspace}
          onClick={() => onNewThread()}
        >
          <PlusIcon />
          <span>New thread</span>
        </button>
        <button
          className="sidebar__new-project"
          type="button"
          onClick={() => onSetActiveView("new-project")}
        >
          <FolderPlusIcon />
          <span>New project</span>
        </button>

        <div
          className="sidebar__nav"
          data-backlog-state={props.backlog.discovered ? "ready" : "loading"}
        >
          <button
            className={`sidebar__nav-item ${activeView === "scheduled" ? "sidebar__nav-item--active" : ""}`}
            type="button"
            data-testid="sidebar-scheduled"
            onClick={() => onSetActiveView("scheduled")}
          >
            <ClockIcon />
            <span>Scheduled</span>
          </button>
          {props.backlog.available ? (
            <button
              className={`sidebar__nav-item ${activeView === "backlog" ? "sidebar__nav-item--active" : ""}`}
              type="button"
              data-testid="sidebar-backlog"
              onClick={() => onSetActiveView("backlog")}
            >
              <BacklogIcon />
              <span>Backlog</span>
            </button>
          ) : null}
          <button
            className="sidebar__nav-item"
            type="button"
            onClick={() =>
              onOpenSettings(selectedWorkspace?.rootWorkspaceId ?? selectedWorkspace?.id)
            }
          >
            <SettingsIcon />
            <span>Settings</span>
          </button>
          {startupDiagnostics.length > 0 ? (
            <button
              className="sidebar__nav-item sidebar__nav-item--warning"
              type="button"
              data-testid="sidebar-startup-problems"
              onClick={() => setStartupProblemsOpen(true)}
            >
              <WarningIcon />
              <span>{t("startupProblems.entry", { count: startupDiagnostics.length })}</span>
            </button>
          ) : null}
          {startupProblemsOpen && startupDiagnostics.length > 0
            ? createPortal(
                <StartupProblemsDialog
                  diagnostics={startupDiagnostics}
                  onClose={() => setStartupProblemsOpen(false)}
                />,
                document.body,
              )
            : null}
        </div>
      </div>

      <div className="sidebar__section">
        <div className="section__head">
          <span>Threads</span>
          <div className="section__tools">
            {pauseAllAvailable ? (
              <button
                className="paused-threads__button"
                data-testid="pause-all"
                type="button"
                onClick={() => {
                  void runStateAction({
                    key: PAUSE_ALL_KEY,
                    label: t("threadPause.pauseAll"),
                    run: () => api.pauseAllThreads(),
                  }).catch(logUnexpectedActionError);
                }}
              >
                {t("threadPause.pauseAll")}
              </button>
            ) : null}
            <ActionPendingIndicator statuses={reorderStatuses} />
            <ActionPendingIndicator statuses={groupingStatuses} />
            <ThreadGroupingControl
              grouping={threadGrouping}
              busy={groupingBusy}
              onChange={(grouping) => {
                void runStateAction(threadGroupingRequest(api, grouping)).catch(
                  logUnexpectedActionError,
                );
              }}
            />
            <ActionPendingIndicator statuses={pickFolderStatuses} />
            <button
              aria-label="Open folder"
              aria-busy={pickFolderBusy ? true : undefined}
              className="icon-button"
              disabled={pickFolderBusy}
              type="button"
              onClick={pickFolder}
            >
              <FolderIcon />
            </button>
          </div>
        </div>
        <ActionErrorAlert className="action-error--section" statuses={threadsHeaderStatuses} />
        <LimitStatusStrip statuses={providerLimits} />
        {pausedThreadCount > 0 ? (
          <div className="paused-threads" data-testid="paused-threads">
            <span>{t("threadPause.count", { count: pausedThreadCount })}</span>
            <button
              className="paused-threads__button"
              data-testid="resume-all"
              type="button"
              onClick={() => {
                void runStateAction({
                  key: RESUME_ALL_KEY,
                  label: t("threadPause.resumeAll"),
                  run: () => api.resumeAllThreads(),
                }).catch(logUnexpectedActionError);
              }}
            >
              {t("threadPause.resumeAll")}
            </button>
          </div>
        ) : null}

        {visibleWorkspaces.length === 0 ? (
          <div className="empty-state" data-testid="empty-state">
            <h2>No folders yet</h2>
            <p>Open a project folder to start building a workspace and session list.</p>
            <button
              aria-busy={pickFolderBusy ? true : undefined}
              className="button button--primary"
              disabled={pickFolderBusy}
              type="button"
              onClick={pickFolder}
            >
              Open first folder
            </button>
            <ActionPendingIndicator statuses={pickFolderStatuses} />
          </div>
        ) : (
          <ThreadStartActionsContext.Provider value={threadStartActions}>
            <ScriptRunActionsContext.Provider value={scriptRunActions}>
              <DndContext
                sensors={sensors}
                collisionDetection={headerCollision}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
              >
                <ThreadListContext.Provider value={threadListContext}>
                  <div className="workspace-list" data-testid="workspace-list">
                    <MergeQueueSection
                      lanes={mergeQueue.lanes}
                      merged={mergeQueue.merged}
                      listedThreads={listedThreads}
                      api={api}
                      runStateAction={runStateAction}
                      onSelectSession={onSelectSession}
                    />
                    <SortableContext items={rootGroupIds} strategy={verticalListSortingStrategy}>
                      {rootGroups.map((group) => (
                        <SortableWorkspaceFolder
                          key={group.workspace.id}
                          workspace={group.workspace}
                          rows={threadGrouping === "workspace" ? group.rows : undefined}
                          historyExpanded={expandedHistory.has(
                            workspaceHistoryExpansionKey(group.workspace.id),
                          )}
                          onToggleHistory={() =>
                            toggleHistoryExpanded(workspaceHistoryExpansionKey(group.workspace.id))
                          }
                          collapsed={collapsedFolderIds.has(group.workspace.id)}
                          onToggleCollapsed={() =>
                            setFolderCollapsed(
                              group.workspace.id,
                              !collapsedFolderIds.has(group.workspace.id),
                            )
                          }
                          canDrag={canDrag}
                          selectedWorkspace={selectedWorkspace}
                          selectedSession={selectedSession}
                          linkedWorktreeByWorkspaceId={linkedWorktreeByWorkspaceId}
                          wsMenu={wsMenu}
                          api={api}
                          threadMenu={threadMenu}
                          onNewThread={onNewThread}
                          onArchiveSession={onArchiveSession}
                          onSelectSession={onSelectSession}
                          onSetSessionPinned={onSetSessionPinned}
                        />
                      ))}
                    </SortableContext>
                    {orphanGroups.map((group) => (
                      <section
                        key={group.workspace.id}
                        className="workspace-group"
                        data-workspace-id={group.workspace.id}
                      >
                        <WorkspaceFolderContent
                          workspace={group.workspace}
                          rows={threadGrouping === "workspace" ? group.rows : undefined}
                          historyExpanded={expandedHistory.has(
                            workspaceHistoryExpansionKey(group.workspace.id),
                          )}
                          onToggleHistory={() =>
                            toggleHistoryExpanded(workspaceHistoryExpansionKey(group.workspace.id))
                          }
                          collapsed={collapsedFolderIds.has(group.workspace.id)}
                          onToggleCollapsed={() =>
                            setFolderCollapsed(
                              group.workspace.id,
                              !collapsedFolderIds.has(group.workspace.id),
                            )
                          }
                          canDrag={false}
                          selectedWorkspace={selectedWorkspace}
                          selectedSession={selectedSession}
                          linkedWorktreeByWorkspaceId={linkedWorktreeByWorkspaceId}
                          wsMenu={wsMenu}
                          api={api}
                          threadMenu={threadMenu}
                          onNewThread={onNewThread}
                          onArchiveSession={onArchiveSession}
                          onSelectSession={onSelectSession}
                          onSetSessionPinned={onSetSessionPinned}
                        />
                      </section>
                    ))}
                    {pinnedThreads.length > 0 ? (
                      <PinnedThreadsSection
                        pinnedThreads={pinnedThreads}
                        sortableIds={pinnedSortableIds}
                        sortableIdForThread={pinnedSortableId}
                        selectedWorkspace={selectedWorkspace}
                        selectedSession={selectedSession}
                        threadMenu={threadMenu}
                        onArchiveSession={onArchiveSession}
                        onSelectSession={onSelectSession}
                        onSetSessionPinned={onSetSessionPinned}
                      />
                    ) : null}
                    {threadGrouping === "time"
                      ? threadSidebarModel.recencySections.map((section) => (
                          <RecencyThreadSectionView
                            key={section.bucket}
                            section={section}
                            historyExpanded={expandedHistory.has(
                              recencyHistoryExpansionKey(section.bucket),
                            )}
                            onToggleHistory={() =>
                              toggleHistoryExpanded(recencyHistoryExpansionKey(section.bucket))
                            }
                            selectedWorkspace={selectedWorkspace}
                            selectedSession={selectedSession}
                            threadMenu={threadMenu}
                            onArchiveSession={onArchiveSession}
                            onSelectSession={onSelectSession}
                            onSetSessionPinned={onSetSessionPinned}
                          />
                        ))
                      : null}
                    {threadSidebarModel.archivedThreads.length > 0 ||
                    threadSidebarModel.archivedRuns.length > 0 ? (
                      <ArchivedThreadsSection
                        archivedThreads={threadSidebarModel.archivedThreads}
                        archivedRuns={threadSidebarModel.archivedRuns}
                        open={archivedOpen}
                        onToggle={() => setArchivedOpen((current) => !current)}
                        selectedWorkspace={selectedWorkspace}
                        selectedSession={selectedSession}
                        threadMenu={threadMenu}
                        onUnarchiveSession={onUnarchiveSession}
                        onSelectSession={onSelectSession}
                        onSetSessionPinned={onSetSessionPinned}
                      />
                    ) : null}
                  </div>
                  <DragOverlay>
                    {activePinnedThread ? (
                      <ThreadSessionRow
                        active={
                          activePinnedThread.workspaceId === selectedWorkspace?.id &&
                          activePinnedThread.session.id === selectedSession?.id
                        }
                        thread={activePinnedThread}
                        showContext
                        overlay
                      />
                    ) : activeFolder ? (
                      <div className="workspace-group workspace-group--overlay">
                        <WorkspaceFolderContent
                          workspace={activeFolder}
                          canDrag={false}
                          selectedWorkspace={selectedWorkspace}
                          linkedWorktreeByWorkspaceId={linkedWorktreeByWorkspaceId}
                          wsMenu={wsMenu}
                          api={api}
                        />
                      </div>
                    ) : null}
                  </DragOverlay>
                </ThreadListContext.Provider>
              </DndContext>
            </ScriptRunActionsContext.Provider>
          </ThreadStartActionsContext.Provider>
        )}
      </div>
      {mcpAttentionCount > 0 || pupNeedsAttention || claudeCodeAttention ? (
        <div className="sidebar__footer">
          {claudeCodeAttention ? (
            <button
              className="sidebar__mcp-attention"
              type="button"
              data-testid="claude-code-attention-badge"
              onClick={() => onOpenSettings(mcpWorkspaceId, "providers")}
            >
              <span className="sidebar__mcp-attention-dot" aria-hidden="true" />
              <span>{t("claudeCode.attention")}</span>
            </button>
          ) : null}
          {mcpAttentionCount > 0 ? (
            <button
              className="sidebar__mcp-attention"
              type="button"
              data-testid="mcp-attention-badge"
              onClick={() => onOpenSettings(mcpWorkspaceId, "mcp")}
            >
              <span className="sidebar__mcp-attention-dot" aria-hidden="true" />
              <span>{t("mcp.attention", { count: mcpAttentionCount })}</span>
            </button>
          ) : null}
          {pupNeedsAttention ? (
            <button
              className="sidebar__mcp-attention"
              type="button"
              data-testid="pup-attention-badge"
              onClick={() => onOpenSkills(mcpWorkspaceId)}
            >
              <span className="sidebar__mcp-attention-dot" aria-hidden="true" />
              <span>{t("pup.attention")}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
});

/* ── Sortable workspace folder ─────────────────────────── */

interface WorkspaceFolderProps {
  readonly workspace: WorkspaceRecord;
  readonly rows?: readonly SidebarListRow[];
  readonly historyExpanded?: boolean;
  readonly onToggleHistory?: () => void;
  readonly collapsed?: boolean;
  readonly onToggleCollapsed?: () => void;
  readonly canDrag: boolean;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly selectedSession?: SessionRecord;
  readonly linkedWorktreeByWorkspaceId: ReadonlyMap<string, WorktreeRecord>;
  readonly wsMenu: WorkspaceMenuState;
  readonly api: PiDesktopApi;
  readonly threadMenu?: ThreadMenuState;
  readonly onNewThread?: (workspaceId: string) => void;
  readonly onArchiveSession?: (target: { workspaceId: string; sessionId: string }) => void;
  readonly onSelectSession?: (target: { workspaceId: string; sessionId: string }) => void;
  readonly onSetSessionPinned?: (
    target: { workspaceId: string; sessionId: string },
    pinned: boolean,
  ) => void;
}

function SortableWorkspaceFolder(props: WorkspaceFolderProps) {
  const { workspace, wsMenu } = props;
  const isRenaming = wsMenu.workspaceRenameId === workspace.id;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: workspace.id,
    disabled: isRenaming,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : undefined,
  };

  return (
    <section
      ref={setNodeRef}
      style={style}
      className={`workspace-group ${isDragging ? "workspace-group--dragging" : ""}`}
      data-workspace-id={workspace.id}
    >
      <WorkspaceFolderContent
        {...props}
        dragHandleProps={props.canDrag && !isRenaming ? { attributes, listeners } : undefined}
      />
    </section>
  );
}

interface DragHandleProps {
  readonly attributes: DraggableAttributes;
  readonly listeners: DraggableSyntheticListeners;
}

function WorkspaceFolderContent(
  props: WorkspaceFolderProps & { readonly dragHandleProps?: DragHandleProps },
) {
  const {
    workspace,
    rows,
    historyExpanded = false,
    onToggleHistory,
    collapsed = false,
    onToggleCollapsed,
    selectedWorkspace,
    selectedSession,
    linkedWorktreeByWorkspaceId,
    wsMenu,
    api,
    threadMenu,
    onNewThread,
    onArchiveSession,
    onSelectSession,
    onSetSessionPinned,
    dragHandleProps,
  } = props;
  // Folder grouping lists threads under each folder, so the row folds them
  // like Codex; with no threads to fold, the row just selects the folder.
  const toggleCollapsed = rows?.length ? onToggleCollapsed : undefined;
  const collapsible = toggleCollapsed !== undefined;
  // A thread whose action shows progress or an error stays listed, even in a collapsed folder
  // or beyond the history preview, so its feedback row is reachable.
  const activeActionKeys = useActiveActionKeys();
  const hasActionFeedback = (row: SidebarListRow) =>
    row.kind === "thread" &&
    threadRowActionKeys(row.entry.workspaceId, row.entry.session.id).some((key) =>
      activeActionKeys.has(key),
    );
  const history = rows
    ? (() => {
        const preview = collapsed
          ? { visible: [] as readonly SidebarListRow[], overflow: false }
          : threadHistoryPreview(rows, historyExpanded);
        const shown = new Set(preview.visible);
        const extra = rows.filter((row) => !shown.has(row) && hasActionFeedback(row));
        if (collapsed && extra.length === 0) return undefined;
        const visible =
          extra.length === 0
            ? preview.visible
            : rows.filter((row) => shown.has(row) || extra.includes(row));
        return { visible, overflow: preview.overflow };
      })()
    : undefined;

  const workspaceActive =
    workspace.id === selectedWorkspace?.id || workspace.id === selectedWorkspace?.rootWorkspaceId;
  const linkedWorktree = linkedWorktreeByWorkspaceId.get(workspace.id);
  const [iconState, setIconState] = useState<{ url: string; state: ProjectIconState } | null>(null);
  const projectIconState =
    workspace.iconUrl && iconState?.url === workspace.iconUrl ? iconState.state : undefined;
  const folderActionKeys = workspaceActionKeys(workspace.id, linkedWorktree?.id);
  const folderStatuses = useActionStatuses(folderActionKeys);
  const collapseStatuses = useActionStatuses([workspaceCollapseKey(workspace.id)]);
  const pendingFolderActions = usePendingKeys(folderActionKeys);
  const folderActivityOn = useFolderActivity();
  const activity =
    folderActivityOn && collapsed && rows !== undefined
      ? folderActivity(rows.flatMap((row) => (row.kind === "thread" ? [row.entry] : [])))
      : undefined;

  return (
    <>
      <div
        className={`workspace-row ${workspaceActive ? "workspace-row--active" : ""}`}
        data-project-icon={projectIconState}
        data-folder-waiting={activity?.waiting ? "true" : undefined}
        data-folder-running={activity?.running ? "true" : undefined}
        aria-busy={isActionBusy(folderStatuses) ? true : undefined}
      >
        <button
          className={`workspace-row__select ${dragHandleProps ? "workspace-row__select--draggable" : ""}`}
          onClick={() => {
            if (toggleCollapsed) toggleCollapsed();
            else wsMenu.selectWorkspace(workspace.id);
          }}
          type="button"
          {...(dragHandleProps
            ? { ...dragHandleProps.attributes, ...dragHandleProps.listeners }
            : {})}
          aria-expanded={collapsible ? !collapsed : undefined}
        >
          <span
            className="workspace-row__icon"
            aria-hidden="true"
            data-state={collapsible ? (collapsed ? "collapsed" : "expanded") : undefined}
          >
            <span className="workspace-row__icon-folder">
              <FolderIcon />
            </span>
            {collapsible ? (
              <span className="workspace-row__icon-chevron">
                {collapsed ? <ChevronRightIcon /> : <ChevronDownIcon />}
              </span>
            ) : null}
          </span>
          {workspace.iconUrl ? (
            <WorkspaceProjectIcon
              className="workspace-row__project-icon"
              url={workspace.iconUrl}
              onStateChange={(url, state) => setIconState({ url, state })}
            />
          ) : null}
          <span className="workspace-row__name">{workspace.name}</span>
          {activity && activity.count > 0 ? (
            <span className="workspace-row__activity-count">{activity.count}</span>
          ) : null}
        </button>
        <span className="workspace-row__actions">
          <ActionPendingIndicator statuses={folderStatuses} showLabel />
          {onNewThread && workspace.kind === "primary" ? (
            <RunMenuButton workspace={workspace} />
          ) : null}
          {onNewThread ? (
            <button
              aria-label={`New thread in ${workspace.name}`}
              className="icon-button workspace-row__action-button"
              title="New thread"
              type="button"
              onClick={() => {
                // The new thread lands in this folder, so open it to keep the row in view.
                // Gate on folder grouping, not on toggleCollapsed: a folder saved as
                // folded may be empty now, and its new thread would land hidden.
                if (collapsed && rows) onToggleCollapsed?.();
                onNewThread(workspace.id);
              }}
            >
              <PlusIcon />
            </button>
          ) : null}
          <span
            className="workspace-row__menu-wrap"
            ref={wsMenu.workspaceMenuId === workspace.id ? wsMenu.workspaceMenuWrapRef : undefined}
          >
            <button
              aria-label={`Workspace actions for ${workspace.name}`}
              aria-haspopup="menu"
              className="icon-button workspace-row__menu-button"
              aria-expanded={wsMenu.workspaceMenuId === workspace.id}
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                wsMenu.openWorkspaceMenu(workspace.id);
              }}
            >
              …
            </button>
            {wsMenu.workspaceMenuId === workspace.id ? (
              <div className="workspace-menu">
                <button
                  className="workspace-menu__item"
                  type="button"
                  onClick={(event) =>
                    wsMenu.runWorkspaceMenuAction(event, () => {
                      void api.openWorkspaceInFinder(workspace.id).catch((error: unknown) => {
                        console.error("[renderer] openWorkspaceInFinder failed", error);
                      });
                    })
                  }
                >
                  Open folder
                </button>
                {linkedWorktree ? (
                  <button
                    className="workspace-menu__item workspace-menu__item--danger"
                    disabled={pendingFolderActions.has(worktreeRemoveKey(linkedWorktree.id))}
                    type="button"
                    onClick={(event) =>
                      wsMenu.runWorkspaceMenuAction(event, () =>
                        wsMenu.removeWorktree(
                          linkedWorktree.rootWorkspaceId || workspace.id,
                          linkedWorktree,
                        ),
                      )
                    }
                  >
                    Remove worktree
                  </button>
                ) : null}
                <button
                  className="workspace-menu__item"
                  disabled={pendingFolderActions.has(workspaceRenameKey(workspace.id))}
                  type="button"
                  onClick={(event) =>
                    wsMenu.runWorkspaceMenuAction(event, () => wsMenu.startRename(workspace))
                  }
                >
                  Edit name
                </button>
                {workspace.iconUrl ? (
                  <button
                    className="workspace-menu__item"
                    disabled={pendingFolderActions.has(workspaceIconKey(workspace.id))}
                    type="button"
                    onClick={(event) =>
                      wsMenu.runWorkspaceMenuAction(event, () => wsMenu.hideIcon(workspace))
                    }
                  >
                    Hide icon
                  </button>
                ) : null}
                <button
                  className="workspace-menu__item"
                  disabled={pendingFolderActions.has(workspaceIconKey(workspace.id))}
                  type="button"
                  onClick={(event) =>
                    wsMenu.runWorkspaceMenuAction(event, () => wsMenu.detectIcon(workspace))
                  }
                >
                  Detect icon again
                </button>
                <button
                  className="workspace-menu__item workspace-menu__item--danger"
                  disabled={pendingFolderActions.has(workspaceRemoveKey(workspace.id))}
                  type="button"
                  onClick={(event) =>
                    wsMenu.runWorkspaceMenuAction(event, () => wsMenu.removeWorkspace(workspace))
                  }
                >
                  Remove
                </button>
              </div>
            ) : null}
          </span>
        </span>
      </div>
      <ActionErrorAlert statuses={[...collapseStatuses, ...folderStatuses]} />
      {wsMenu.workspaceRenameId === workspace.id ? (
        <form
          className="workspace-rename"
          ref={wsMenu.workspaceRenamePanelRef}
          onSubmit={(event) => {
            event.preventDefault();
            wsMenu.submitRename(workspace);
          }}
        >
          <input
            aria-label={`Rename ${workspace.name}`}
            className="workspace-rename__input"
            ref={wsMenu.workspaceRenameInputRef}
            value={wsMenu.workspaceRenameDraft}
            onChange={(event) => {
              wsMenu.setWorkspaceRenameDraft(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                wsMenu.cancelRename();
              }
            }}
          />
          <div className="workspace-rename__actions">
            <button
              className="workspace-rename__button"
              type="button"
              onClick={wsMenu.cancelRename}
            >
              Cancel
            </button>
            <button
              className="workspace-rename__button workspace-rename__button--primary"
              type="submit"
            >
              Save
            </button>
          </div>
        </form>
      ) : null}
      {history && onSelectSession && onArchiveSession && onSetSessionPinned ? (
        <>
          <div className="session-list session-list--history">
            {history.visible.map((row) =>
              row.kind === "start" ? (
                <ThreadStartRow key={sidebarRowKey(row)} start={row.start} />
              ) : row.kind === "run" ? (
                <ScriptRunRow key={sidebarRowKey(row)} run={row.run} />
              ) : (
                <HistoryThreadRow
                  key={sidebarRowKey(row)}
                  thread={row.entry}
                  hideQuickAnswer={collapsed}
                  active={isSelectedThread(row.entry, selectedWorkspace, selectedSession)}
                  threadMenu={threadMenu}
                  onArchiveSession={onArchiveSession}
                  onSelectSession={onSelectSession}
                  onSetSessionPinned={onSetSessionPinned}
                />
              ),
            )}
          </div>
          {history.overflow && onToggleHistory ? (
            <HistoryToggle
              expanded={historyExpanded}
              label={workspace.name}
              onToggle={onToggleHistory}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}

function RecencyThreadSectionView({
  section,
  historyExpanded,
  onToggleHistory,
  selectedWorkspace,
  selectedSession,
  threadMenu,
  onArchiveSession,
  onSelectSession,
  onSetSessionPinned,
}: {
  readonly section: RecencyThreadSection;
  readonly historyExpanded: boolean;
  readonly onToggleHistory: () => void;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly selectedSession: SessionRecord | undefined;
  readonly threadMenu: ThreadMenuState;
  readonly onArchiveSession: (target: { workspaceId: string; sessionId: string }) => void;
  readonly onSelectSession: (target: { workspaceId: string; sessionId: string }) => void;
  readonly onSetSessionPinned: (
    target: { workspaceId: string; sessionId: string },
    pinned: boolean,
  ) => void;
}) {
  const history = threadHistoryPreview(section.rows, historyExpanded);
  return (
    <section
      className="recency-thread-group"
      aria-label={section.label}
      data-recency-bucket={section.bucket}
    >
      <div className="recency-thread-group__head">{section.label}</div>
      <div className="session-list session-list--history">
        {history.visible.map((row) =>
          row.kind === "start" ? (
            <ThreadStartRow key={sidebarRowKey(row)} start={row.start} />
          ) : row.kind === "run" ? (
            <ScriptRunRow key={sidebarRowKey(row)} run={row.run} />
          ) : (
            <HistoryThreadRow
              key={sidebarRowKey(row)}
              showContext
              thread={row.entry}
              active={isSelectedThread(row.entry, selectedWorkspace, selectedSession)}
              threadMenu={threadMenu}
              onArchiveSession={onArchiveSession}
              onSelectSession={onSelectSession}
              onSetSessionPinned={onSetSessionPinned}
            />
          ),
        )}
      </div>
      {history.overflow ? (
        <HistoryToggle
          expanded={historyExpanded}
          label={section.label}
          onToggle={onToggleHistory}
        />
      ) : null}
    </section>
  );
}

function isSelectedThread(
  thread: ThreadListEntry,
  selectedWorkspace: WorkspaceRecord | undefined,
  selectedSession: SessionRecord | undefined,
): boolean {
  return thread.workspaceId === selectedWorkspace?.id && thread.session.id === selectedSession?.id;
}

function HistoryThreadRow({
  thread,
  showContext = false,
  hideQuickAnswer = false,
  active,
  threadMenu,
  onArchiveSession,
  onSelectSession,
  onSetSessionPinned,
}: {
  readonly thread: ThreadListEntry;
  readonly showContext?: boolean;
  readonly hideQuickAnswer?: boolean;
  readonly active: boolean;
  readonly threadMenu: ThreadMenuState | undefined;
  readonly onArchiveSession: (target: SessionTarget) => void;
  readonly onSelectSession: (target: SessionTarget) => void;
  readonly onSetSessionPinned: (target: SessionTarget, pinned: boolean) => void;
}) {
  return (
    <ThreadSessionRow
      active={active}
      showContext={showContext}
      hideQuickAnswer={hideQuickAnswer}
      thread={thread}
      threadMenu={threadMenu}
      onAction={onArchiveSession}
      onSelectSession={onSelectSession}
      onSetSessionPinned={onSetSessionPinned}
    />
  );
}

function HistoryToggle({
  expanded,
  label,
  onToggle,
}: {
  readonly expanded: boolean;
  readonly label: string;
  readonly onToggle: () => void;
}) {
  const text = expanded ? "Show less" : "Show more";
  return (
    <button
      aria-expanded={expanded}
      aria-label={`${text} ${label}`}
      className="thread-history-toggle"
      type="button"
      onClick={onToggle}
    >
      {text}
    </button>
  );
}

function ThreadGroupingControl({
  grouping,
  busy,
  onChange,
}: {
  readonly grouping: ThreadGrouping;
  readonly busy: boolean;
  readonly onChange: (grouping: ThreadGrouping) => void;
}) {
  const [open, setOpen] = useState(false);
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const [submenuStyle, setSubmenuStyle] = useState<CSSProperties>({});
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const groupingRef = useRef<HTMLButtonElement | null>(null);
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const submenuTimer = useRef<number | null>(null);

  const closeSubmenuSoon = () => {
    if (submenuTimer.current !== null) {
      window.clearTimeout(submenuTimer.current);
    }
    submenuTimer.current = window.setTimeout(() => {
      submenuTimer.current = null;
      setSubmenuOpen(false);
    }, 140);
  };

  const keepSubmenu = () => {
    if (submenuTimer.current !== null) {
      window.clearTimeout(submenuTimer.current);
      submenuTimer.current = null;
    }
    setSubmenuOpen(true);
  };

  const closeMenu = () => {
    if (submenuTimer.current !== null) {
      window.clearTimeout(submenuTimer.current);
      submenuTimer.current = null;
    }
    setSubmenuOpen(false);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (wrapRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu();
      }
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(
    () => () => {
      if (submenuTimer.current !== null) {
        window.clearTimeout(submenuTimer.current);
      }
    },
    [],
  );

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) {
      return;
    }
    const rect = buttonRef.current.getBoundingClientRect();
    setMenuStyle({
      top: rect.bottom + 6,
      left: rect.right,
      right: "auto",
      width: "max-content",
      transform: "translateX(-100%)",
    });
  }, [open]);

  useLayoutEffect(() => {
    if (!submenuOpen || !groupingRef.current) {
      return;
    }
    const rect = groupingRef.current.getBoundingClientRect();
    const gap = 6;
    const width = submenuRef.current?.offsetWidth ?? 0;
    const openRight = rect.right + gap;
    const left =
      width > 0 && openRight + width > window.innerWidth - 8
        ? Math.max(8, rect.left - gap - width)
        : openRight;
    setSubmenuStyle({
      top: rect.top - 6,
      left,
      right: "auto",
      width: "max-content",
    });
  }, [submenuOpen]);

  return (
    <span className="shortcut-tooltip-wrap thread-grouping" ref={wrapRef}>
      <button
        ref={buttonRef}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Customize Sidebar"
        aria-busy={busy ? true : undefined}
        className="icon-button"
        disabled={busy}
        type="button"
        onClick={() => {
          if (open) {
            closeMenu();
            return;
          }
          setOpen(true);
        }}
      >
        <CustomizeSidebarIcon />
      </button>
      {open ? null : (
        <span className="shortcut-tooltip" role="tooltip">
          Customize Sidebar
        </span>
      )}
      {open
        ? createPortal(
            <div ref={menuRef}>
              <div
                aria-label="Customize Sidebar"
                className="workspace-menu thread-grouping__menu"
                role="menu"
                style={menuStyle}
              >
                <button
                  ref={groupingRef}
                  aria-expanded={submenuOpen}
                  aria-haspopup="menu"
                  className={`workspace-menu__item${submenuOpen ? " thread-grouping__parent--open" : ""}`}
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    keepSubmenu();
                  }}
                  onMouseEnter={keepSubmenu}
                  onMouseLeave={closeSubmenuSoon}
                >
                  <span>Grouping</span>
                  <ChevronRightIcon />
                </button>
              </div>
              {submenuOpen ? (
                <div
                  ref={submenuRef}
                  aria-label="Grouping"
                  className="workspace-menu thread-grouping__submenu"
                  role="menu"
                  style={submenuStyle}
                  onMouseEnter={keepSubmenu}
                  onMouseLeave={closeSubmenuSoon}
                >
                  {(
                    [
                      ["time", "Time"],
                      ["workspace", "Workspace"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      aria-checked={grouping === value}
                      className="workspace-menu__item thread-grouping__option"
                      role="menuitemradio"
                      type="button"
                      onClick={() => {
                        closeMenu();
                        if (value !== grouping) {
                          onChange(value);
                        }
                      }}
                    >
                      <span aria-hidden="true" className="thread-grouping__check">
                        {grouping === value ? <CheckIcon /> : null}
                      </span>
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}

function ArchivedThreadsSection({
  archivedThreads,
  archivedRuns,
  open,
  onToggle,
  selectedWorkspace,
  selectedSession,
  threadMenu,
  onUnarchiveSession,
  onSelectSession,
  onSetSessionPinned,
}: {
  readonly archivedThreads: readonly ThreadListEntry[];
  readonly archivedRuns: readonly ScriptRunListEntry[];
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly selectedSession: SessionRecord | undefined;
  readonly threadMenu: ThreadMenuState;
  readonly onUnarchiveSession: (target: { workspaceId: string; sessionId: string }) => void;
  readonly onSelectSession: (target: { workspaceId: string; sessionId: string }) => void;
  readonly onSetSessionPinned: (
    target: { workspaceId: string; sessionId: string },
    pinned: boolean,
  ) => void;
}) {
  return (
    <div className="archived-thread-group">
      <button
        aria-expanded={open}
        className="archived-thread-group__toggle"
        type="button"
        onClick={onToggle}
      >
        <span
          aria-hidden="true"
          className={`archived-thread-group__chevron ${open ? "archived-thread-group__chevron--open" : ""}`}
        >
          <ChevronDownIcon />
        </span>
        <span>Archived</span>
        <span className="archived-thread-group__count">
          {archivedThreads.length + archivedRuns.length}
        </span>
      </button>
      {open ? (
        <div className="session-list session-list--archived">
          {archivedRuns.map((entry) => (
            <ScriptRunRow key={sidebarRowKey(entry)} run={entry.run} archived />
          ))}
          {archivedThreads.map((thread) => (
            <ThreadSessionRow
              key={`${thread.workspaceId}:${thread.session.id}`}
              active={isSelectedThread(thread, selectedWorkspace, selectedSession)}
              archived
              thread={thread}
              showContext
              threadMenu={threadMenu}
              onAction={onUnarchiveSession}
              onSelectSession={onSelectSession}
              onSetSessionPinned={onSetSessionPinned}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PinnedThreadsSection({
  pinnedThreads,
  sortableIds,
  sortableIdForThread,
  selectedWorkspace,
  selectedSession,
  threadMenu,
  onArchiveSession,
  onSelectSession,
  onSetSessionPinned,
}: {
  readonly pinnedThreads: readonly ThreadListEntry[];
  readonly sortableIds: readonly string[];
  readonly sortableIdForThread: (thread: ThreadListEntry) => string;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly selectedSession: SessionRecord | undefined;
  readonly threadMenu: ThreadMenuState;
  readonly onArchiveSession: (target: { workspaceId: string; sessionId: string }) => void;
  readonly onSelectSession: (target: { workspaceId: string; sessionId: string }) => void;
  readonly onSetSessionPinned: (
    target: { workspaceId: string; sessionId: string },
    pinned: boolean,
  ) => void;
}) {
  return (
    <section className="pinned-thread-group" aria-label="Pinned threads">
      <div className="pinned-thread-group__head">
        <PinIcon filled />
        <span>Pinned</span>
      </div>
      <SortableContext items={[...sortableIds]} strategy={verticalListSortingStrategy}>
        <div className="session-list session-list--pinned">
          {pinnedThreads.map((thread) => (
            <SortablePinnedThreadRow
              key={`${thread.workspaceId}:${thread.session.id}`}
              id={sortableIdForThread(thread)}
              active={isSelectedThread(thread, selectedWorkspace, selectedSession)}
              thread={thread}
              threadMenu={threadMenu}
              onAction={onArchiveSession}
              onSelectSession={onSelectSession}
              onSetSessionPinned={onSetSessionPinned}
            />
          ))}
        </div>
      </SortableContext>
    </section>
  );
}

/* ── Thread session row ────────────────────────────────── */

function SortablePinnedThreadRow({
  id,
  active,
  thread,
  threadMenu,
  onAction,
  onSelectSession,
  onSetSessionPinned,
}: {
  readonly id: string;
  readonly active: boolean;
  readonly thread: ThreadListEntry;
  readonly threadMenu: ThreadMenuState;
  readonly onAction: (target: SessionTarget) => void;
  readonly onSelectSession: (target: SessionTarget) => void;
  readonly onSetSessionPinned: (target: SessionTarget, pinned: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const style = useMemo(
    () => ({
      transform: CSS.Transform.toString(transform),
      transition,
      opacity: isDragging ? 0.3 : undefined,
    }),
    [transform, transition, isDragging],
  );
  return (
    <ThreadSessionRow
      ref={setNodeRef}
      style={style}
      active={active}
      thread={thread}
      threadMenu={threadMenu}
      showContext
      dragging={isDragging}
      dragAttributes={attributes}
      dragListeners={listeners}
      onAction={onAction}
      onSelectSession={onSelectSession}
      onSetSessionPinned={onSetSessionPinned}
    />
  );
}

interface ThreadSessionRowProps {
  readonly active: boolean;
  readonly archived?: boolean;
  readonly showContext?: boolean;
  readonly hideQuickAnswer?: boolean;
  readonly overlay?: boolean;
  readonly dragging?: boolean;
  readonly style?: CSSProperties;
  readonly dragAttributes?: DraggableAttributes;
  readonly dragListeners?: DraggableSyntheticListeners;
  readonly thread: ThreadListEntry;
  readonly threadMenu?: ThreadMenuState;
  readonly onAction?: (target: SessionTarget) => void;
  readonly onSelectSession?: (target: SessionTarget) => void;
  readonly onSetSessionPinned?: (target: SessionTarget, pinned: boolean) => void;
}

const ThreadSessionRow = memo(
  forwardRef<HTMLDivElement, ThreadSessionRowProps>(function ThreadSessionRow(
    {
      active,
      archived = false,
      showContext = false,
      hideQuickAnswer = false,
      overlay = false,
      dragging = false,
      style,
      dragAttributes,
      dragListeners,
      thread,
      threadMenu,
      onAction,
      onSelectSession,
      onSetSessionPinned,
    },
    ref,
  ) {
    useRenderCount(overlay ? "row-overlay" : `row:${thread.workspaceId}:${thread.session.id}`);
    const { t } = useTranslation();
    const indicatorVariant = threadIndicator(thread);
    const source = runningSource(thread);
    const ciFrom = ciSource(thread);
    const quiet = quietMark(thread);
    const tree = useContext(ThreadListContext);
    const target = { workspaceId: thread.workspaceId, sessionId: thread.session.id };
    const onSelect = () => onSelectSession?.(target);
    const rowActive = active && Boolean(tree?.threadsViewActive);
    const actionStatuses = useActionStatuses(
      threadRowActionKeys(thread.workspaceId, thread.session.id),
    );
    const pendingActions = usePendingKeys([
      threadPinKey(thread.workspaceId, thread.session.id),
      threadArchiveKey(thread.workspaceId, thread.session.id),
    ]);
    const showActionFeedback = !overlay;
    const progressRows = taskProgressRows(thread.session, overlay);
    const stageTitle = splitStageTitle(thread.session.title);
    const workers = rolledUpWorkers(thread);
    const workersElement = workers ? (
      <span className="session-row__running-workers" title={workers}>
        {workers}
      </span>
    ) : null;
    const stage = shownStage(
      stageTitle.stage,
      thread.session.pullRequests,
      thread.mergeStatus !== undefined,
    );
    const quickAnswerShown =
      tree?.quickAnswersOn &&
      !overlay &&
      !archived &&
      !hideQuickAnswer &&
      !(tree?.threadsViewActive && active);
    const answeringEntry = quickAnswerShown
      ? tree?.answering.get(sessionThreadKey(thread))
      : undefined;
    const quickAnswer = quickAnswerShown
      ? (answeringEntry?.dialog ?? thread.quickAnswer)
      : undefined;
    const quickAnswerStatuses = useActionStatuses([
      quickAnswerKey(thread.workspaceId, thread.session.id),
    ]);
    const backlogLinked = Boolean(tree?.backlogWorkspaceIds.has(thread.workspaceId));
    const backlogAnchorStyle = {
      "--backlog-anchor": `--backlog-${thread.session.id.replace(/[^\w-]/g, "_")}`,
    } as CSSProperties;
    const threadKey = sessionThreadKey(thread);
    const children = (thread.children ?? []).filter((child) => !child.taskMember);
    const childrenOpen = Boolean(tree?.expanded.has(threadKey));
    const pinned = Boolean(thread.session.pinnedAt);
    const actionContext = showContext ? ` in ${thread.contextLabel}` : "";
    const shortcut = tree?.shortcuts?.get(sessionThreadKey(thread));
    const shortcutBadge = overlay ? undefined : shortcut;
    const mark = thread.parentKey
      ? modelMark(thread.session.config?.provider ?? thread.session.modelProvider)
      : undefined;
    const menuOpen =
      !overlay &&
      threadMenu?.openMenu?.surface === "sidebar" &&
      threadMenu.openMenu.sessionId === thread.session.id;
    const classes = [
      "session-row",
      rowActive ? "session-row--active" : "",
      pinned ? "session-row--pinned" : "",
      dragging ? "session-row--dragging" : "",
      overlay ? "session-row--overlay" : "",
      shortcutBadge ? "session-row--shortcut" : "",
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <>
        <div
          ref={ref}
          style={style}
          className={classes}
          data-sidebar-indicator={indicatorVariant}
          data-running-source={source}
          data-ci-source={ciFrom}
          data-session-pinned={pinned ? "true" : "false"}
          aria-busy={showActionFeedback && isActionBusy(actionStatuses) ? true : undefined}
          data-session-id={thread.session.id}
          data-parent-thread={thread.parentKey}
          data-thread-shortcut={shortcutBadge ? String(shortcutBadge.slot) : undefined}
          aria-keyshortcuts={
            shortcutBadge ? `${IS_MAC ? "Meta" : "Control"}+${shortcutBadge.slot}` : undefined
          }
          onClick={() => {
            if (!dragging) onSelect();
          }}
          onContextMenu={(event) => {
            if (!threadMenu || overlay) return;
            event.preventDefault();
            event.stopPropagation();
            threadMenu.openSidebarMenu(thread.session.id);
          }}
        >
          {children.length > 0 && !overlay ? (
            <button
              type="button"
              className="session-row__tree-toggle"
              aria-label={`${childrenOpen ? "Collapse" : "Expand"} children of ${thread.session.title}`}
              aria-expanded={childrenOpen}
              onClick={(event) => {
                event.stopPropagation();
                tree?.toggle(threadKey);
              }}
            >
              {childrenOpen ? <ChevronDownIcon /> : <ChevronRightIcon />}
            </button>
          ) : null}
          <button
            aria-describedby={describedBy(
              thread.workflowProgress ? `workflow-progress-${thread.session.id}` : undefined,
              progressRows,
            )}
            className="session-row__select"
            onClick={(event) => {
              event.stopPropagation();
              onSelect();
            }}
            type="button"
            {...dragAttributes}
            {...dragListeners}
          >
            <span className="session-row__leading" aria-hidden="true">
              {indicatorVariant === "waiting" ? (
                <span
                  className="session-row__status session-row__status--waiting"
                  title="Waiting for your answer"
                />
              ) : null}
              {indicatorVariant === "pausing" ? (
                <span
                  className="session-row__status session-row__status--pausing"
                  title={t("threadPause.pausing")}
                />
              ) : null}
              {indicatorVariant === "user-paused" ? (
                <span
                  className="session-row__status session-row__status--user-paused"
                  title={t(
                    thread.session.pause?.cause === "disk-cleared"
                      ? "threadPause.pausedDiskWasFull"
                      : "threadPause.paused",
                  )}
                />
              ) : null}
              {indicatorVariant === "stalled" ? (
                <span
                  className="session-row__status session-row__status--stalled"
                  title="Task stalled: no activity"
                />
              ) : null}
              {indicatorVariant === "running" ? (
                <span
                  className={`session-row__status session-row__status--running${source === "rolled-up" ? " session-row__status--rolled-up" : ""}`}
                />
              ) : null}
              {indicatorVariant === "ci" ? (
                <span
                  className={`session-row__status session-row__status--ci${ciFrom === "rolled-up" ? " session-row__status--rolled-up" : ""}`}
                  title={quiet ? quietMarkTitle(quiet) : undefined}
                />
              ) : null}
              {indicatorVariant === "sleeping" ? (
                <span
                  className={`session-row__status session-row__status--sleeping${quiet?.source === "rolled-up" ? " session-row__status--rolled-up" : ""}`}
                  title={quiet ? quietMarkTitle(quiet) : undefined}
                >
                  <MoonIcon />
                </span>
              ) : null}
              {indicatorVariant === "slot" ? (
                <span
                  className="session-row__status session-row__status--slot"
                  title={t(
                    thread.session.turnWait
                      ? "turnSlots.waitingForSlot"
                      : "turnSlots.childWaitingForSlot",
                  )}
                />
              ) : null}
              {indicatorVariant === "paused" ? (
                <span
                  className="session-row__status session-row__status--paused"
                  title={t(pausedMarkTitle(thread))}
                />
              ) : null}
              {indicatorVariant === "ready" ? (
                <span
                  className="session-row__status session-row__status--ready"
                  title="Ready to merge"
                >
                  <CheckIcon />
                </span>
              ) : null}
              {indicatorVariant === "failed" ? (
                <span className="session-row__status session-row__status--failed" />
              ) : null}
              {indicatorVariant === "unseen" ? (
                <span className="session-row__status session-row__status--unseen" />
              ) : null}
            </span>
            <span className="session-row__body">
              <span className="session-row__title-line">
                <span
                  className="session-row__title"
                  title={
                    stageTitle.stage || stageTitle.backlogTask ? thread.session.title : undefined
                  }
                >
                  {stageTitle.title}
                </span>
              </span>
              {(() => {
                const line = stageTitle.backlogTask ? (
                  backlogLinked ? (
                    <span
                      className="session-row__backlog-spacer"
                      aria-hidden="true"
                      style={backlogAnchorStyle}
                    >
                      {stageTitle.backlogTask}
                    </span>
                  ) : (
                    <span className="session-row__backlog-task">{stageTitle.backlogTask}</span>
                  )
                ) : showContext ? (
                  <span className="session-row__context">{thread.contextLabel}</span>
                ) : null;
                const subtitleOwnsWorkers = !thread.workflowProgress;
                if (line && subtitleOwnsWorkers) {
                  return (
                    <span className="session-row__subtitle">
                      {line}
                      {workersElement ? " - " : null}
                      {workersElement}
                    </span>
                  );
                }
                if (line) return line;
                return subtitleOwnsWorkers && workersElement ? (
                  <span className="session-row__subtitle">{workersElement}</span>
                ) : null;
              })()}
              {stageTitle.backlogTask && showContext ? (
                <span className="session-row__context">{thread.contextLabel}</span>
              ) : null}
            </span>
            {thread.isWorkflow ? <span className="session-row__workflow">Workflow</span> : null}
            {stage ? (
              <StageBadge stage={stage} status={thread.mergeStatus} place={thread.mergePlace} />
            ) : null}
            {mark ? <ModelMarkBadge mark={mark} className="session-row__model-mark" /> : null}
          </button>
          {thread.workflowProgress ? (
            <span className="session-row__subtitle session-row__workflow-line">
              <span
                id={`workflow-progress-${thread.session.id}`}
                className="session-row__workflow-progress"
                data-testid="workflow-progress"
                title={thread.workflowProgress}
              >
                {thread.workflowProgress}
              </span>
              {workersElement ? " - " : null}
              {workersElement}
            </span>
          ) : null}
          {activityRows(thread.session, overlay).map((activity) => (
            <span
              key="activity"
              className="session-row__activity"
              data-testid="thread-activity"
              data-activity-source={activity.source}
              title={activity.text}
            >
              {activity.text}
            </span>
          ))}
          {progressRows.map((row) => (
            <Fragment key={row.id}>
              <span
                className="session-row__task-progress"
                data-testid="task-progress"
                title={row.line}
              >
                {row.loops.map((text) => (
                  <TaskProgressLoop key={text} text={text} testId="task-progress-loop" />
                ))}
                <span className="session-row__task-progress-text">{row.short}</span>
              </span>
              <span id={row.id} hidden>
                {row.line}
              </span>
            </Fragment>
          ))}
          {stageTitle.backlogTask && backlogLinked ? (
            <button
              className="session-row__backlog-task session-row__backlog-task--button"
              type="button"
              style={backlogAnchorStyle}
              aria-label={`Open ${stageTitle.backlogTask} in Backlog`}
              onClick={(event) => {
                event.stopPropagation();
                tree?.openBacklogTask(thread.workspaceId, stageTitle.backlogTask!);
              }}
            >
              {stageTitle.backlogTask}
            </button>
          ) : null}
          <span className="session-row__trailing">
            {thread.environment.kind === "worktree" ? (
              <span className="session-row__workspace-icon" aria-hidden="true" title="Worktree">
                <WorktreeIcon />
              </span>
            ) : null}
            {shortcutBadge ? (
              <span className="session-row__shortcut" aria-hidden="true">
                {shortcutBadge.label}
              </span>
            ) : showActionFeedback &&
              actionStatuses.some(
                (status) => status.phase === "pending" && status.indicatorVisible,
              ) ? null : (
              <span className="session-row__time">
                <RelativeTime value={sessionLastInteractedAt(thread.session)} />
              </span>
            )}
            {showActionFeedback ? (
              <ActionPendingIndicator statuses={actionStatuses} showLabel />
            ) : null}
            <span className="session-row__action-cluster">
              {!archived ? (
                <button
                  aria-label={`${pinned ? "Unpin" : "Pin"} ${thread.session.title}${actionContext}`}
                  aria-pressed={pinned}
                  disabled={pendingActions.has(threadPinKey(thread.workspaceId, thread.session.id))}
                  className="icon-button session-row__action session-row__pin-action"
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSetSessionPinned?.(target, !pinned);
                  }}
                >
                  <PinIcon filled={pinned} />
                </button>
              ) : null}
              {rowButton(archived, thread.worktreeRemoved) ? (
                <span className="shortcut-tooltip-wrap session-row__tooltip-wrap">
                  <button
                    aria-label={`${archived ? "Restore" : "Archive"} ${thread.session.title}${actionContext}`}
                    className="icon-button session-row__action"
                    disabled={pendingActions.has(
                      threadArchiveKey(thread.workspaceId, thread.session.id),
                    )}
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      if (
                        !archived &&
                        archiveAsks(isFinishedStage(stageTitle.stage)) &&
                        !window.confirm(question("archive", stageTitle.title))
                      ) {
                        return;
                      }
                      onAction?.(target);
                    }}
                  >
                    {archived ? <RestoreIcon /> : <ArchiveIcon />}
                  </button>
                  {threadMenu && !overlay && !menuOpen ? (
                    <span className="shortcut-tooltip session-row__tooltip" role="tooltip">
                      <span>{archived ? "Restore thread" : "Archive thread"}</span>
                      {archived ? null : <kbd>{archiveThreadShortcut(threadMenu.platform)}</kbd>}
                    </span>
                  ) : null}
                </span>
              ) : null}
            </span>
            {threadMenu && menuOpen ? (
              <div className="session-row__menu-wrap" ref={threadMenu.menuWrapRef}>
                <ThreadActionsMenu
                  actions={threadMenu.actionsFor(thread)}
                  className="session-row__menu"
                />
              </div>
            ) : null}
          </span>
          {quickAnswer ? (
            <QuickAnswer
              key={quickAnswer.requestId}
              thread={thread}
              dialog={quickAnswer}
              answering={answeringEntry}
            />
          ) : null}
          {quickAnswerShown ? (
            <ActionErrorAlert
              statuses={quickAnswerStatuses}
              className="session-row__quick-answer-alert"
            />
          ) : null}
        </div>
        {threadMenu?.renameSessionId === thread.session.id ? (
          <form
            className="workspace-rename session-rename"
            ref={threadMenu.renamePanelRef}
            onSubmit={(event) => {
              event.preventDefault();
              threadMenu.submitRename(thread);
            }}
          >
            <input
              aria-label={`Rename thread ${thread.session.title}`}
              className="workspace-rename__input"
              // Mounts when a rename starts, including after the sidebar or a
              // collapsed group opens to reveal the row.
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              value={threadMenu.renameDraft}
              onChange={(event) => threadMenu.setRenameDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  threadMenu.cancelRename();
                }
              }}
            />
            <div className="workspace-rename__actions">
              <button
                className="workspace-rename__button"
                type="button"
                onClick={threadMenu.cancelRename}
              >
                Cancel
              </button>
              <button
                className="workspace-rename__button workspace-rename__button--primary"
                type="submit"
              >
                Save
              </button>
            </div>
          </form>
        ) : null}
        {showActionFeedback ? <ActionErrorAlert statuses={actionStatuses} /> : null}
        {tree && !overlay && childrenOpen && children.length > 0 ? (
          <div
            className="session-tree__children"
            data-parent-session-id={thread.session.id}
            role="group"
            aria-label={`Children of ${thread.session.title}`}
          >
            {children.map((child) => (
              <HistoryThreadRow
                key={sessionThreadKey(child)}
                thread={child}
                showContext={showContext}
                hideQuickAnswer={hideQuickAnswer}
                active={tree.selectedKey === sessionThreadKey(child)}
                threadMenu={tree.threadMenu}
                onArchiveSession={tree.onArchiveSession}
                onSelectSession={tree.onSelectSession}
                onSetSessionPinned={tree.onSetSessionPinned}
              />
            ))}
          </div>
        ) : null}
      </>
    );
  }),
);

function QuickAnswer({
  thread,
  dialog,
  answering,
}: {
  readonly thread: ThreadListEntry;
  readonly dialog: QuickAnswerDialog;
  readonly answering: AnsweringQuickAnswer | undefined;
}) {
  const tree = useContext(ThreadListContext);
  const { heading } = splitQuestionTitle(dialog.title);
  const label = answering
    ? (quickAnswerProgressText(answering.dialog, answering.option) ?? "Answering...")
    : undefined;
  return (
    <div
      className="session-row__quick-answer"
      role="group"
      aria-label={label ? `${heading} ${label}` : heading}
      aria-busy={label ? true : undefined}
      data-request-id={dialog.requestId}
    >
      <span className="session-row__quick-answer-question" title={dialog.title}>
        {heading}
      </span>
      <span className="session-row__quick-answer-options">
        {dialog.options.map((option) => (
          <button
            key={option}
            type="button"
            className="button button--secondary session-row__quick-answer-option"
            disabled={answering !== undefined}
            aria-pressed={answering ? answering.option === option : undefined}
            onClick={(event) => {
              event.stopPropagation();
              tree?.sendQuickAnswer(thread, dialog, option);
            }}
          >
            {option}
          </button>
        ))}
        {label ? (
          <span
            className="action-indicator action-indicator--labelled"
            role="status"
            aria-label={label}
            title={label}
          >
            <span className="action-indicator__spinner" aria-hidden="true" />
            <span className="action-indicator__label" aria-hidden="true">
              {label}
            </span>
          </span>
        ) : null}
      </span>
    </div>
  );
}

/**
 * A lead thread's stage drawn as a badge. For a task in the merge queue it also carries the queue
 * mark: an icon with the place, "Head" or "Fixing".
 */
export function StageBadge({
  stage,
  status,
  place,
}: {
  readonly stage: ShownStage;
  readonly status?: string | undefined;
  readonly place?: MergeQueuePlace | undefined;
}) {
  const badge = stageBadgeView(stage, status, place);
  return (
    <span
      aria-label={badge.label}
      className={`session-row__stage session-row__stage--${stage.toLowerCase()}`}
      title={badge.label}
    >
      {stage}
      {badge.mark ? (
        <span
          aria-label={badge.mark.status}
          className="session-row__merge-mark"
          data-attention={String(badge.mark.attention)}
          data-testid="merge-status"
          title={badge.mark.status}
        >
          <MergeQueueIcon />
          {badge.mark.text}
        </span>
      ) : null}
    </span>
  );
}
