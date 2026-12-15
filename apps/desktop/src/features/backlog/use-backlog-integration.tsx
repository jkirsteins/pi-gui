import { useStableList } from "../../lib/stable-props";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type {
  DesktopAppState,
  WorkspaceRecord,
  SessionRecord,
} from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { sessionLastInteractedAt } from "../../../contracts/thread-recency";
import { splitStageTitle } from "../../../contracts/stage-title";
import type { useNewThreadController } from "../threads/hooks/use-new-thread-controller";
import type { BacklogThread } from "./backlog-detail";
import { BacklogView, type BacklogOpenRequest } from "./backlog-view";
import { useBacklogRepositories } from "./use-backlog-data";

interface BacklogIntegrationInput {
  readonly newThread: Pick<ReturnType<typeof useNewThreadController>, "openSurface" | "setPrompt">;
  readonly flushComposerDraft: () => void;
  readonly setActiveView: (view: "backlog") => void;
  readonly openThread: (target: { workspaceId: string; sessionId: string }) => void;
}

/** Everything the app shell needs to offer the Backlog view: its surface, the sidebar's links and the top bar chip. */
export function useBacklogIntegration(
  api: PiDesktopApi | undefined,
  snapshot: DesktopAppState | null,
  selectedWorkspace: WorkspaceRecord | undefined,
  selectedSession: SessionRecord | undefined,
  { newThread, flushComposerDraft, setActiveView, openThread }: BacklogIntegrationInput,
): {
  /** What the sidebar needs: whether to show the item and which rows link to a backlog. */
  readonly sidebar: {
    readonly available: boolean;
    readonly discovered: boolean;
    readonly workspaceIds: ReadonlySet<string>;
  };
  readonly openTask: (workspaceId: string, taskId: string) => void;
  readonly view: ReactNode;
  readonly taskChip: ReactNode;
} {
  const selectedRootWorkspaceId = selectedWorkspace?.rootWorkspaceId ?? selectedWorkspace?.id;
  const [request, setRequest] = useState<BacklogOpenRequest | undefined>();
  const signature = (snapshot?.workspaces ?? [])
    .filter((workspace) => workspace.kind === "primary")
    .map((workspace) => `${workspace.id}:${workspace.path}`)
    .join("|");
  const { repositories, ready: discovered, refresh } = useBacklogRepositories(api, signature);
  const available = repositories.some((repository) => repository.hasBacklog);
  const withBacklog = new Set(
    repositories.filter((repository) => repository.hasBacklog).map((entry) => entry.id),
  );
  // Same ids keep the same Set, so sidebar rows skip pushes that change other workspace fields.
  const backlogWorkspaceIds = useStableList(
    (snapshot?.workspaces ?? [])
      .filter((workspace) => withBacklog.has(workspace.rootWorkspaceId ?? workspace.id))
      .map((workspace) => workspace.id),
  );
  const workspaceIds = useMemo(() => new Set(backlogWorkspaceIds), [backlogWorkspaceIds]);
  const threads = useMemo<readonly BacklogThread[]>(
    () =>
      snapshot?.activeView === "backlog"
        ? snapshot.workspaces.flatMap((workspace) =>
            workspace.sessions
              .filter((session) => !session.archivedAt)
              .map((session) => ({
                repositoryId: workspace.rootWorkspaceId ?? workspace.id,
                workspaceId: workspace.id,
                sessionId: session.id,
                title: session.title,
                lastActiveAt: sessionLastInteractedAt(session),
              })),
          )
        : [],
    [snapshot?.activeView, snapshot?.workspaces],
  );
  useEffect(() => {
    if (snapshot?.activeView !== "backlog") setRequest(undefined);
  }, [snapshot?.activeView]);

  const openTask = (workspaceId: string, taskId: string) => {
    flushComposerDraft();
    const workspace = snapshot?.workspaces.find((entry) => entry.id === workspaceId);
    setRequest((current) => ({
      repositoryId: workspace?.rootWorkspaceId ?? workspaceId,
      taskId,
      nonce: (current?.nonce ?? 0) + 1,
    }));
    setActiveView("backlog");
  };

  const view = api ? (
    <BacklogView
      api={api}
      repositories={repositories}
      onRefreshRepositories={refresh}
      defaultRepositoryId={selectedRootWorkspaceId}
      request={request}
      threads={threads}
      onOpenThread={openThread}
      onStartThread={(repositoryId, prompt) => {
        newThread.openSurface(repositoryId);
        newThread.setPrompt(prompt);
      }}
    />
  ) : null;

  const chipTaskId =
    snapshot?.activeView === "threads" &&
    selectedWorkspace &&
    selectedSession &&
    workspaceIds.has(selectedWorkspace.id)
      ? splitStageTitle(selectedSession.title).backlogTask
      : undefined;
  const taskChip =
    chipTaskId && selectedWorkspace ? (
      <button
        className="topbar__task-chip"
        type="button"
        data-testid="topbar-task-chip"
        title={`Open ${chipTaskId} in Backlog`}
        onClick={() => openTask(selectedWorkspace.id, chipTaskId)}
      >
        {chipTaskId}
      </button>
    ) : null;

  return {
    sidebar: { available, discovered, workspaceIds },
    openTask,
    view,
    taskChip,
  };
}
