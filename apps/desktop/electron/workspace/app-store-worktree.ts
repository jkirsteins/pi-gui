import type { SessionModelSelection } from "@pi-gui/session-driver";
import { markFreeform } from "../../../../plugins/lifecycle/src/freeform";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { performance } from "node:perf_hooks";
import type { WorktreeCatalogEntry } from "@pi-gui/catalogs";
import { parseShellCommand, sessionKey } from "@pi-gui/session-driver";
import type { ExtensionFlagValues, SessionRef, WorkspaceRef } from "@pi-gui/session-driver";
import type {
  DesktopAppState,
  ForkThreadInput,
  RemoveWorktreeInput,
  StartThreadInput,
} from "../../contracts/desktop-state";
import type { ThreadStartRecord, ThreadStartStepId } from "../../contracts/thread-start";
import { canonicalAppPath } from "../platform/worktrees/app-worktree-roots";
import {
  confirmPathMissing,
  resolveWorktreeProjectRoot,
  type CreateWorktreeOptions,
} from "../platform/worktrees/worktree-manager";
import {
  fallbackSelectionAfterWorkspaceRemoval,
  type WorkspaceOwnerHost,
} from "./app-store-workspace";
import { runWithoutLease } from "../application/action-queue-lease";
import { withoutWorkflowLeadFlag } from "../orchestration/child-parent-flag";
import { MODEL_PICKED_FLAG, withoutPicks } from "../../contracts/extension-flags";
import {
  NEW_THREAD_PLACEHOLDER_TITLE,
  PLACEHOLDER_TITLES,
} from "../conversation/thread-title-constants";

/* ── Public methods ─────────────────────────────────────── */

export async function removeWorktree(
  store: WorkspaceOwnerHost,
  input: RemoveWorktreeInput,
): Promise<DesktopAppState> {
  await store.initialize();
  const projectInApp = store.workspaceRefFromState(input.workspaceId);
  const known = await store.catalogStore.worktrees.getWorktree(input.worktreeId);
  // An orphan worktree's project was removed from the app; the worktree's own repository is the source of truth.
  const orphanOf =
    !projectInApp && known?.kind === "linked" && known.workspaceId === input.workspaceId;
  if (!projectInApp && !orphanOf) {
    return store.withError(`Unknown workspace: ${input.workspaceId}`);
  }

  return store.withErrorHandling(async () => {
    const worktree = known;
    await store.runSlowStep(input.worktreeId, async () => {
      const rootWorkspace: WorkspaceRef = projectInApp ?? {
        workspaceId: input.workspaceId,
        // The catalog keys a worktree by its project's workspace id, which is the project path
        // today; every candidate is validated against the worktree's own repository.
        path: await resolveWorktreeProjectRoot(known!.path, [
          input.workspaceId,
          ...(await store.catalogStore.worktrees.listWorktrees(input.workspaceId)).worktrees
            .filter((entry) => entry.kind === "primary")
            .map((entry) => entry.path),
        ]),
      };
      await store.worktreeManager.removeWorktree(
        rootWorkspace,
        input.worktreeId,
        orphanOf ? { projectPath: input.workspaceId } : {},
      );
      if (worktree?.path) {
        const { sessions } = await store.catalogStore.sessions.listSessions();
        for (const session of sessions) {
          if (session.workspaceId !== worktree.path) continue;
          await store.driver.closeSession(session.sessionRef).catch(() => undefined);
        }
      }
    });

    const state = store.workspaceState();
    if (state.selectedWorkspaceId === input.worktreeId && !projectInApp) {
      return store.refreshState({
        ...fallbackSelectionAfterWorkspaceRemoval(store.workspaceState(), input.worktreeId),
        refreshWorktrees: false,
      });
    }
    const selectedWorkspaceId =
      state.selectedWorkspaceId === input.worktreeId
        ? input.workspaceId
        : state.selectedWorkspaceId;
    const selectedSessionId =
      state.selectedWorkspaceId === input.worktreeId ? "" : state.selectedSessionId;
    return store.refreshState({
      selectedWorkspaceId,
      selectedSessionId,
      ...(state.selectedWorkspaceId === input.worktreeId ? { composerDraft: "" } : {}),
      clearLastError: true,
      refreshWorktrees: false,
    });
  });
}

interface ThreadSessionInput extends Omit<StartThreadInput, "attachments"> {
  /** The worktree starts here instead of at the root checkout's HEAD. */
  readonly startPoint?: string;
  /** Replaces the placeholder title. */
  readonly sessionTitle?: string;
  /** Flags the app sets itself. They reach pi and the saved session flags, never the project's remembered choices. */
  readonly appFlags?: ExtensionFlagValues;
  /** The pi session's id, chosen before setup. */
  readonly sessionId?: string;
  /** The planned worktree; its path is the thread's workspace id. */
  readonly worktreeOptions?: CreateWorktreeOptions;
  /** Runs one named part of the setup. Without it the part just runs. */
  readonly step?: RunStep;
}

type RunStep = <T>(id: ThreadStartStepId, work: () => Promise<T>) => Promise<T>;

/** Creates a thread's worktree and loads it; a failed load leaves no worktree or branch. */
async function addWorktree(
  store: WorkspaceOwnerHost,
  rootWorkspace: WorkspaceRef,
  options: CreateWorktreeOptions,
  step: RunStep,
  load: { readonly planned: boolean; readonly freeform?: boolean | undefined },
): Promise<{ readonly workspace: WorkspaceRef; readonly rollback: () => Promise<void> }> {
  const created = await step("worktree", () =>
    store.worktreeManager.createWorktree(rootWorkspace, options),
  );
  const rollback = () => rollbackCreatedWorktree(store, rootWorkspace, options);
  try {
    const workspace = await step("load", async () => {
      const synced = await store.driver.syncWorkspace(created.path, created.displayName);
      if (load.planned && synced.workspace.workspaceId !== options.path) {
        throw new Error("The worktree's path changed while it was created");
      }
      if (load.freeform) markFreeform(created.path);
      return synced.workspace;
    });
    return { workspace, rollback };
  } catch (error) {
    await rollback();
    throw error;
  }
}

/** Creates the thread's worktree (for the Worktree environment) and its pi session. Selection is untouched. */
async function createThreadSession(
  store: WorkspaceOwnerHost,
  rootWorkspace: WorkspaceRef,
  input: ThreadSessionInput,
) {
  const step = input.step ?? ((_id, work) => work());
  // Checked against the folder the user chose the flags in; a new worktree has the
  // same committed extensions.
  const extensionFlags = await step("flags", () =>
    store.resolveExtensionFlags(input.rootWorkspaceId, input.extensionFlags),
  );
  let targetWorkspace = rootWorkspace;
  let rollbackWorktree: (() => Promise<void>) | undefined;
  const worktreeOptions =
    input.environment === "worktree"
      ? (input.worktreeOptions ??
        buildWorktreeOptions(
          store,
          rootWorkspace,
          undefined,
          undefined,
          input.prompt,
          input.startPoint,
        ))
      : undefined;
  if (worktreeOptions) {
    const added = await addWorktree(store, rootWorkspace, worktreeOptions, step, {
      planned: Boolean(input.worktreeOptions),
      freeform: input.freeform,
    });
    targetWorkspace = added.workspace;
    rollbackWorktree = added.rollback;
  }

  let session: Awaited<ReturnType<typeof store.driver.createSession>>;
  let titleModel: SessionModelSelection | undefined;
  let initialThinkingLevel: string | undefined;
  await step("session", async () => {
    try {
      const { billing: defaultBilling, ...createOptions } =
        // The root folder: a new worktree is not in state yet, so it has no settings owner.
        (await store.buildCreateSessionOptions(input.rootWorkspaceId, targetWorkspace.path)) ?? {};
      // New thread sends the default as a model too, so only the flag tells a user's pick.
      const role = extensionFlags.applied[MODEL_PICKED_FLAG]
        ? undefined
        : await store.roleStartModel(
            input.rootWorkspaceId,
            // A new worktree is not in state yet.
            store
              .workspaceState()
              .workspaces.find((entry) => entry.id === targetWorkspace.workspaceId) ?? {
              kind: "worktree" as const,
              usesOpenSpec: existsSync(join(targetWorkspace.path, "openspec", "config.yaml")),
              ...(input.freeform ? { freeform: true as const } : {}),
            },
            targetWorkspace.path,
          );
      const asked =
        input.provider && input.modelId
          ? {
              provider: input.provider,
              modelId: input.modelId,
              ...(input.billing ? { billing: input.billing } : {}),
            }
          : undefined;
      const named = role ?? asked;
      // A named model never takes the default's billing type.
      const billing = named ? named.billing : defaultBilling;
      const initialModel = named ?? createOptions.initialModel;
      // The title session cannot run every role model, so the title keeps the start's own model.
      titleModel = asked ?? (role ? undefined : createOptions.initialModel);
      initialThinkingLevel = input.thinkingLevel ?? createOptions.initialThinkingLevel;
      session = await store.driver.createSession(targetWorkspace, {
        ...createOptions,
        ...(input.sessionId ? { sessionId: input.sessionId } : {}),
        title: input.sessionTitle ?? NEW_THREAD_PLACEHOLDER_TITLE,
        ...(initialModel ? { initialModel } : {}),
        ...(billing ? { billing } : {}),
        ...(initialThinkingLevel ? { initialThinkingLevel } : {}),
        extensionFlagValues: { ...withoutPicks(extensionFlags.applied), ...input.appFlags },
      });
    } catch (error) {
      if (rollbackWorktree) {
        await rollbackWorktree();
      }
      throw error;
    }
    if (worktreeOptions) {
      await store.recordWorktree({
        path: targetWorkspace.path,
        branchName: worktreeOptions.branchName!,
        projectPath: rootWorkspace.path,
        owner: session.ref,
      });
    }
    store.seedSession(session);
    // Only a start that chose flags (New thread) replaces the workspace's defaults.
    store.recordExtensionFlags(
      session.ref,
      { ...extensionFlags.applied, ...input.appFlags },
      input.extensionFlags === undefined
        ? undefined
        : { workspaceId: input.rootWorkspaceId, chosen: extensionFlags.chosen },
    );
  });
  return { session: session!, targetWorkspace, titleModel, initialThinkingLevel };
}

/** Starts a thread in a new worktree branched from `startPoint` (HEAD by default), or locally, without selecting it. */
export async function startWorktreeThread(
  store: WorkspaceOwnerHost,
  input: {
    readonly rootWorkspaceId: string;
    readonly title: string;
    readonly environment?: "worktree" | "local";
    readonly startPoint?: string;
    readonly appFlags?: ExtensionFlagValues;
    readonly freeform?: boolean;
    /** Called as soon as the session exists, before the state is published. */
    readonly onCreated?: (ref: SessionRef) => void;
  },
): Promise<{ readonly ref: SessionRef; readonly path: string }> {
  await store.initialize();
  const rootWorkspace = store.workspaceRefFromState(input.rootWorkspaceId);
  if (!rootWorkspace) throw new Error(`Unknown workspace: ${input.rootWorkspaceId}`);
  const environment = input.environment ?? "worktree";
  const { session, targetWorkspace } = await createThreadSession(store, rootWorkspace, {
    rootWorkspaceId: input.rootWorkspaceId,
    environment,
    prompt: input.title,
    ...(input.startPoint ? { startPoint: input.startPoint } : {}),
    sessionTitle: input.title,
    ...(input.freeform ? { freeform: true } : {}),
    ...(input.appFlags ? { appFlags: input.appFlags } : {}),
  });
  input.onCreated?.(session.ref);
  try {
    await store.refreshState({ refreshWorktrees: environment === "worktree" });
  } catch (error) {
    // The caller gets no thread, so nothing would ever use or close this one: archive it,
    // which removes its worktree.
    await store.driver
      .archiveSession(session.ref)
      .then(() => store.retireOwnedWorktree(session.ref))
      .catch((archiveError: unknown) => {
        console.error("[app-store-worktree] closing a thread whose start failed", archiveError);
      });
    throw error;
  }
  return { ref: session.ref, path: targetWorkspace.path };
}

/**
 * Lists a starting thread and returns at once. `setup` runs in `done`, which never rejects: a
 * failure stays in the record. When it ends, the windows that show the record get the thread.
 */
function runThreadStart<Created extends { readonly session: { readonly ref: SessionRef } }>(
  store: WorkspaceOwnerHost,
  input: {
    readonly begunAt: number;
    readonly record: Omit<ThreadStartRecord, "id" | "createdAt" | "status" | "steps">;
    readonly setup: (step: RunStep) => Promise<Created>;
    /** Undoes a setup whose thread could not be published. */
    readonly discard?: (created: Created) => Promise<void>;
    /** Runs between publishing and the hand-over. */
    readonly afterPublish?: (created: Created) => Promise<void>;
  },
): { readonly record: ThreadStartRecord; readonly done: Promise<void> } {
  const { workspaceId, sessionId, environment } = input.record;
  const initial: ThreadStartRecord = {
    ...input.record,
    id: sessionKey({ workspaceId, sessionId }),
    createdAt: new Date().toISOString(),
    status: "running",
    steps: [],
  };
  let record = initial;
  const put = (next: ThreadStartRecord) => {
    record = next;
    store.putThreadStart(record);
  };
  put(record);

  const step: RunStep = async (id, work) => {
    const startedAt = performance.now();
    put({
      ...record,
      steps: [...record.steps, { id, state: "running", startedAt: new Date().toISOString() }],
    });
    const finish = (state: "done" | "failed") => {
      const durationMs = Math.round(performance.now() - startedAt);
      put({
        ...record,
        steps: record.steps.map((entry, index) =>
          index === record.steps.length - 1 ? { ...entry, state, durationMs } : entry,
        ),
      });
    };
    try {
      const result = await work();
      finish("done");
      return result;
    } catch (error) {
      finish("failed");
      throw error;
    }
  };

  const logEnd = (outcome: "done" | "failed") => {
    console.info(
      `[thread-start] ${JSON.stringify({
        environment: record.environment,
        outcome,
        totalMs: Math.ceil(performance.now() - input.begunAt),
        steps: record.steps.map((entry) => ({ id: entry.id, ms: entry.durationMs })),
      })}`,
    );
  };
  const fail = (error: unknown) => {
    put({
      ...record,
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
    });
    logEnd("failed");
  };

  const run = async (): Promise<void> => {
    let created: Created;
    try {
      created = await input.setup(step);
    } catch (error) {
      fail(error);
      return;
    }
    const { ref } = created.session;
    try {
      await step("publish", async () => {
        await store.ensureSessionSubscription(ref);
        await store.refreshState({ refreshWorktrees: environment === "worktree" });
      });
    } catch (error) {
      store.clearPendingAutoTitle(ref);
      await input.discard?.(created);
      fail(error);
      return;
    }
    await input.afterPublish?.(created);
    await store.handOverThreadStart(record.id, ref).catch((error: unknown) => {
      console.error("[app-store-worktree] hand-over of a started thread failed", error);
    });
    store.removeThreadStart(record.id);
    logEnd("done");
  };

  // The action that began this has answered, so nothing here holds its place in the queue.
  const done = runWithoutLease(run).catch((error: unknown) => {
    console.error("[app-store-worktree] thread start failed unexpectedly", error);
  });
  return { record: initial, done };
}

/** Registers a starting thread and returns at once. */
export async function beginThreadStart(
  store: WorkspaceOwnerHost,
  input: StartThreadInput & { readonly appFlags?: ExtensionFlagValues },
): Promise<{ readonly record: ThreadStartRecord; readonly done: Promise<void> }> {
  await store.initialize();
  const rootWorkspace = store.workspaceRefFromState(input.rootWorkspaceId);
  if (!rootWorkspace) throw new Error(`Unknown workspace: ${input.rootWorkspaceId}`);
  const begunAt = performance.now();
  const sessionId = randomUUID();
  const worktreeOptions =
    input.environment === "worktree"
      ? await canonicalOptions(
          buildWorktreeOptions(store, rootWorkspace, undefined, undefined, input.prompt),
        )
      : undefined;
  const prompt = input.prompt?.trim() ?? "";
  const attachments = input.attachments ?? [];

  return runThreadStart(store, {
    begunAt,
    record: {
      workspaceId: worktreeOptions?.path ?? rootWorkspace.workspaceId,
      sessionId,
      rootWorkspaceId: input.rootWorkspaceId,
      environment: input.environment,
      prompt,
    },
    setup: async (step) => {
      if (store.diskLevel() === "critical") await step("disk", () => store.waitForDiskSpace());
      const created = await createThreadSession(store, rootWorkspace, {
        ...input,
        sessionId,
        ...(worktreeOptions ? { worktreeOptions } : {}),
        step,
      });
      const autoTitleAbortController = new AbortController();
      const pendingAutoTitle = {
        requestToken: randomUUID(),
        cancel: () => autoTitleAbortController.abort(),
      };
      store.setPendingAutoTitle(created.session.ref, pendingAutoTitle);
      return { ...created, pendingAutoTitle, autoTitleAbortController };
    },
    afterPublish: async ({
      session,
      targetWorkspace,
      titleModel,
      initialThinkingLevel,
      pendingAutoTitle,
      autoTitleAbortController,
    }) => {
      // Fire message in background: assistantDelta events flow through
      // handleSessionEvent -> emit() and update React while on the thread view
      if (prompt || attachments.length > 0) {
        const reportError = (error: unknown) =>
          store.withError(error).catch((withErrorError: unknown) => {
            console.error("[app-store-worktree] withError failed", withErrorError);
          });
        if (store.diskLevel() === "critical") {
          // The disk turned critical during setup: the composer queues the message and the gate holds it.
          await store
            .submitComposerToSession(
              session.ref,
              prompt,
              attachments,
              parseShellCommand(prompt)
                ? { userSubmit: true, allowCommands: false }
                : { startedBy: "user", allowCommands: false },
            )
            .catch(reportError);
        } else {
          await new Promise<void>((dispatched) => {
            void store
              .sendMessageToSession(session.ref, prompt, attachments, {
                rollbackOptimisticMessageOnError: false,
                onDispatched: dispatched,
              })
              .catch((error) => {
                dispatched();
                reportError(error).catch(() => undefined);
              });
          });
        }
      }
      // A shell command says nothing the model could title the thread from.
      if (prompt && !parseShellCommand(prompt)) {
        void generateAndApplyAutoTitle(store, session.ref, targetWorkspace, {
          prompt,
          requestToken: pendingAutoTitle.requestToken,
          signal: autoTitleAbortController.signal,
          ...(titleModel ? { model: titleModel } : {}),
          ...(initialThinkingLevel ? { thinkingLevel: initialThinkingLevel } : {}),
        }).catch((error: unknown) => {
          console.error("[app-store-worktree] generateAndApplyAutoTitle failed", error);
        });
      } else {
        store.clearPendingAutoTitle(session.ref);
      }
    },
  });
}

/** The options with their path made canonical, so the path is also the workspace id. */
async function canonicalOptions(options: CreateWorktreeOptions): Promise<CreateWorktreeOptions> {
  return { ...options, path: await canonicalPlannedPath(options.path) };
}

/** The path with its longest existing prefix made canonical; it creates nothing. */
async function canonicalPlannedPath(path: string): Promise<string> {
  const missing: string[] = [];
  let existing = path;
  for (;;) {
    try {
      return join(await realpath(existing), ...[...missing].reverse());
    } catch (error) {
      const parent = dirname(existing);
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" || parent === existing) throw error;
      missing.push(basename(existing));
      existing = parent;
    }
  }
}

export async function startThread(
  store: WorkspaceOwnerHost,
  input: StartThreadInput,
): Promise<DesktopAppState> {
  return store.withErrorHandling(async () => {
    const { record } = await beginThreadStart(store, input);
    return store.showThreadStart(record.id);
  });
}

/** Starts a thread for the phone: the same start as the New thread screen, without selecting it in any window. */
export async function startThreadFromPhone(
  store: WorkspaceOwnerHost,
  input: StartThreadInput,
): Promise<SessionRef> {
  const { record } = await beginThreadStart(store, input);
  return { workspaceId: record.workspaceId, sessionId: record.sessionId };
}

/**
 * Lists the fork as a starting thread and answers at once; its setup runs on the source folder's
 * slow lane.
 */
export async function forkThread(
  store: WorkspaceOwnerHost,
  input: ForkThreadInput,
): Promise<DesktopAppState> {
  await store.initialize();
  const sourceWorkspace = store.workspaceRefFromState(input.sourceWorkspaceId);
  if (!sourceWorkspace) {
    return store.withError(`Unknown workspace: ${input.sourceWorkspaceId}`);
  }

  return store.withErrorHandling(async () => {
    const rootWorkspace =
      input.environment === "worktree"
        ? store.workspaceRefFromState(input.rootWorkspaceId)
        : undefined;
    if (input.environment === "worktree" && !rootWorkspace) {
      return store.withError(`Unknown workspace: ${input.rootWorkspaceId}`);
    }
    const { record } = await beginForkStart(store, input, sourceWorkspace, rootWorkspace);
    return store.showThreadStart(record.id);
  });
}

async function beginForkStart(
  store: WorkspaceOwnerHost,
  input: ForkThreadInput,
  sourceWorkspace: WorkspaceRef,
  rootWorkspace: WorkspaceRef | undefined,
) {
  const begunAt = performance.now();
  const sourceRef = { workspaceId: input.sourceWorkspaceId, sessionId: input.sourceSessionId };
  const forkOptions = {
    ...(input.sourceMessageId ? { sourceMessageId: input.sourceMessageId } : {}),
    ...(input.sourceMessageIndex !== undefined
      ? { sourceMessageIndex: input.sourceMessageIndex }
      : {}),
    ...(input.userMessageIndex !== undefined ? { userMessageIndex: input.userMessageIndex } : {}),
    ...(input.position ? { position: input.position } : {}),
  };
  const sessionId = randomUUID();
  const worktreeOptions = rootWorkspace
    ? await canonicalOptions(
        buildWorktreeOptions(store, rootWorkspace, input.sourceWorkspaceId, input.sourceSessionId),
      )
    : undefined;
  const title = store.sessionFromState(sourceRef)?.title;
  // A fork that fails after the driver made it leaves no live thread and no worktree.
  const discard = async ({ session }: { readonly session: { readonly ref: SessionRef } }) => {
    const log = (error: unknown) =>
      console.error("[app-store-worktree] discarding a failed fork", error);
    await store.driver.archiveSession(session.ref).catch(log);
    await store.driver.closeSession(session.ref).catch(log);
    // The tracker owns the recorded worktree and removes it.
    if (worktreeOptions) store.retireOwnedWorktree(session.ref);
    await store.refreshState({ refreshWorktrees: Boolean(worktreeOptions) }).catch(log);
  };

  return runThreadStart(store, {
    begunAt,
    record: {
      workspaceId: worktreeOptions?.path ?? sourceWorkspace.workspaceId,
      sessionId,
      rootWorkspaceId: input.rootWorkspaceId,
      environment: input.environment,
      prompt: "",
      ...(title ? { title } : {}),
    },
    setup: (step) =>
      store.runSlowStep(input.sourceWorkspaceId, async () => {
        await step("read", () =>
          store.driver.validateForkSession(sourceRef, {
            targetWorkspace: sourceWorkspace,
            ...forkOptions,
          }),
        );
        const added =
          rootWorkspace && worktreeOptions
            ? await addWorktree(store, rootWorkspace, worktreeOptions, step, { planned: true })
            : undefined;
        const targetWorkspace = added?.workspace ?? sourceWorkspace;
        // A fork keeps the flags its source thread started with, as terminal pi keeps them for the process.
        const extensionFlagValues =
          withoutWorkflowLeadFlag(store.extensionFlagsForSession(sourceRef)) ?? {};
        return step("session", async () => {
          let forked: Awaited<ReturnType<typeof store.driver.forkSession>>;
          try {
            forked = await store.driver.forkSession(sourceRef, {
              targetWorkspace,
              ...forkOptions,
              sessionId,
              extensionFlagValues: withoutPicks(extensionFlagValues) ?? {},
            });
          } catch (error) {
            await added?.rollback();
            throw error;
          }
          const { snapshot: session, selectedText } = forked;
          try {
            if (rootWorkspace && worktreeOptions) {
              await store.recordWorktree({
                path: targetWorkspace.path,
                branchName: worktreeOptions.branchName!,
                projectPath: rootWorkspace.path,
                owner: session.ref,
              });
            }
            store.noteSessionCreated(session.ref);
            store.updateSessionConfig(session.ref, session.config);
            store.recordExtensionFlags(session.ref, extensionFlagValues);
            await store.reloadTranscriptFromDriver(session.ref);
            if (selectedText !== undefined) {
              store.seedComposerDraft(session.ref, selectedText);
            }
          } catch (error) {
            await discard({ session });
            throw error;
          }
          return { session };
        });
      }),
    discard,
  });
}

/**
 * Rebuild every folder's worktree rows. Worktrees the app created nest under the
 * folder that claimed them (the one that created them, else the repo's main
 * checkout); every folder the user opened, including their own git worktrees,
 * stays its own sidebar entry and never owns rows for other checkouts.
 */
export async function syncAndListWorktrees(
  store: WorkspaceOwnerHost,
  workspaces: readonly {
    workspaceId: string;
    path: string;
    displayName: string;
    sortOrder: number;
    lastOpenedAt: string;
  }[],
): Promise<readonly WorktreeCatalogEntry[]> {
  const inspected = await Promise.all(
    workspaces.map(async (workspace) => {
      const isAppWorktree = await store.isAppWorktreePath(workspace.path);
      const inspection = isAppWorktree
        ? undefined
        : await store.worktreeManager.inspectWorkspace(workspace).catch(() => undefined);
      return {
        workspace,
        isAppWorktree,
        isMainCheckout: Boolean(
          inspection && inspection.commonDir === join(inspection.canonicalPath, ".git"),
        ),
      };
    }),
  );

  // App worktrees opened as folders never own rows; their owner lists them.
  await Promise.all(
    inspected
      .filter((entry) => entry.isAppWorktree)
      .map((entry) =>
        store.catalogStore.worktrees
          .replaceWorkspaceWorktrees(entry.workspace.workspaceId, [])
          .catch(() => undefined),
      ),
  );

  // Sequential, main checkouts first: an app worktree no folder has claimed yet
  // goes to the first folder that refreshes, and existing claims are kept.
  const owners = inspected
    .filter((entry) => !entry.isAppWorktree)
    .sort(
      (left, right) =>
        Number(right.isMainCheckout) - Number(left.isMainCheckout) ||
        left.workspace.sortOrder - right.workspace.sortOrder ||
        left.workspace.lastOpenedAt.localeCompare(right.workspace.lastOpenedAt) ||
        left.workspace.path.localeCompare(right.workspace.path),
    );
  for (const { workspace } of owners) {
    await store.worktreeManager
      .refreshWorktrees({
        workspaceId: workspace.workspaceId,
        path: workspace.path,
        displayName: workspace.displayName,
      })
      .catch(() => undefined);
  }

  return (await store.catalogStore.worktrees.listWorktrees()).worktrees;
}

/**
 * Build default worktree options — used by the thread creation paths.
 */
function buildWorktreeOptions(
  store: WorkspaceOwnerHost,
  workspace: WorkspaceRef,
  fromSessionWorkspaceId?: string,
  fromSessionId?: string,
  titleHint?: string,
  startPoint = "HEAD",
): CreateWorktreeOptions {
  const sessionTitle =
    fromSessionId && fromSessionWorkspaceId
      ? sessionTitleForWorktree(store, fromSessionWorkspaceId, fromSessionId)
      : undefined;
  const preferredTitle = shortDisplayTitle(titleHint?.trim() || sessionTitle);
  const suffix = shortUniqueSuffix();
  const baseLabel = preferredTitle ? clampSlug(slugify(preferredTitle), 18) : "wt";
  const folderName = `${baseLabel}-${suffix}`;
  const repoName = repoFolderName(workspace.path);
  const displayName = preferredTitle || `Worktree ${suffix}`;
  return {
    path: join(store.worktreeRoot, repoName, folderName),
    displayName,
    branchName: `pi/${folderName}`,
    startPoint,
  };
}

/**
 * Startup reconcile pass (fix: worktree/branch GC). Only the active profile's
 * user-data-namespaced root is eligible for automatic collection. Cataloged
 * worktrees under the legacy shared ~/.pi/worktrees root remain usable, but are
 * intentionally never adopted or pruned because their profile ownership is
 * ambiguous.
 */
export async function reconcileWorktrees(store: WorkspaceOwnerHost): Promise<void> {
  try {
    const referencedPaths = new Set<string>();
    const catalog = await store.catalogStore.worktrees.listWorktrees();
    for (const worktree of catalog.worktrees) {
      if (worktree.path) {
        referencedPaths.add(await canonicalWorktreePath(worktree.path));
      }
    }
    for (const workspace of (await store.catalogStore.workspaces.listWorkspaces()).workspaces) {
      referencedPaths.add(await canonicalWorktreePath(workspace.path));
    }
    await store.worktreeManager.pruneOrphanedWorktrees({
      worktreeRoot: store.worktreeRoot,
      referencedPaths,
    });
  } catch (error) {
    console.warn(
      `pi-gui: worktree reconcile skipped: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function canonicalWorktreePath(pathValue: string): Promise<string> {
  const resolved = resolve(pathValue);
  try {
    return await realpath(resolved);
  } catch {
    return resolved;
  }
}

async function rollbackCreatedWorktree(
  store: WorkspaceOwnerHost,
  workspace: WorkspaceRef,
  options: CreateWorktreeOptions,
): Promise<void> {
  await store.worktreeManager
    .destroyWorktree(workspace, {
      path: options.path,
      ...(options.branchName ? { branchName: options.branchName } : {}),
    })
    .catch(() => undefined);
}

/* ── Private helpers ─────────────────────────────────────── */

async function generateAndApplyAutoTitle(
  store: WorkspaceOwnerHost,
  sessionRef: { workspaceId: string; sessionId: string },
  workspace: WorkspaceRef,
  options: {
    readonly prompt: string;
    readonly requestToken: string;
    readonly signal: AbortSignal;
    readonly model?: { provider: string; modelId: string };
    readonly thinkingLevel?: string;
  },
): Promise<void> {
  const clearMatchingPendingTitle = () => {
    const pendingAutoTitle = store.getPendingAutoTitle(sessionRef);
    if (pendingAutoTitle?.requestToken === options.requestToken) {
      store.clearPendingAutoTitle(sessionRef);
    }
  };

  try {
    const generatedTitle = await store.driver.generateThreadTitle(workspace, {
      prompt: options.prompt,
      signal: options.signal,
      ...(options.model ? { model: options.model } : {}),
      ...(options.thinkingLevel ? { thinkingLevel: options.thinkingLevel } : {}),
    });
    if (!generatedTitle) {
      // Generation succeeded but produced nothing usable — the thread silently
      // keeps its placeholder title, so make the empty result visible.
      console.warn(
        `[app-store] auto-title skipped for ${sessionRef.workspaceId}:${sessionRef.sessionId}: generation returned empty`,
      );
      clearMatchingPendingTitle();
      return;
    }
    const pendingAutoTitle = store.getPendingAutoTitle(sessionRef);
    if (!pendingAutoTitle || pendingAutoTitle.requestToken !== options.requestToken) {
      // Expected when the user renamed first; anything else here means a
      // generated title was dropped — make the reason visible.
      console.warn(
        `[app-store] auto-title skipped for ${sessionRef.workspaceId}:${sessionRef.sessionId}: ` +
          `pending=${Boolean(pendingAutoTitle)} tokenMatch=${pendingAutoTitle?.requestToken === options.requestToken}`,
      );
      return;
    }

    store.clearPendingAutoTitle(sessionRef);
    await store.driver.renameSession(sessionRef, generatedTitle, {
      overPlaceholders: PLACEHOLDER_TITLES,
    });
    await store.refreshState({ clearLastError: true });
  } catch (error) {
    // Auto-title is best-effort, but a swallowed rename failure must at least
    // be visible — the thread silently keeps its placeholder title otherwise.
    console.warn(
      `[app-store] auto-title failed for ${sessionRef.workspaceId}:${sessionRef.sessionId}:`,
      error,
    );
    clearMatchingPendingTitle();
  }
}

function sessionTitleForWorktree(
  store: WorkspaceOwnerHost,
  workspaceId: string,
  sessionId: string,
): string | undefined {
  return store
    .workspaceState()
    .workspaces.find((workspace) => workspace.id === workspaceId)
    ?.sessions.find((session) => session.id === sessionId)
    ?.title.trim();
}

function repoFolderName(projectPath: string): string {
  return clampSlug(slugify(basename(projectPath) || "repo"), 20);
}

/**
 * Entries of worktrees removed before saved entries recorded their project: tie each one whose
 * folder is gone to the one saved project whose name gives its `<repo folder>`. Nothing is deleted.
 */
export async function tieLeftoverWorktreeEntries(store: WorkspaceOwnerHost): Promise<number> {
  const root = await canonicalAppPath(store.worktreeRoot);
  const { workspaces } = await store.catalogStore.workspaces.listWorkspaces();
  const partsUnderRoot = (path: string) => partsUnder(root, path);
  let tied = 0;
  const projectsByFolder = new Map<string, string[]>();
  for (const workspace of workspaces) {
    if (partsUnderRoot(workspace.path)) continue;
    const folder = repoFolderName(workspace.path);
    projectsByFolder.set(folder, [...(projectsByFolder.get(folder) ?? []), workspace.path]);
  }
  for (const entry of workspaces) {
    if (entry.removedWorktreeOf) continue;
    const parts = partsUnderRoot(entry.path);
    if (parts?.length !== 2) continue;
    const projects = projectsByFolder.get(parts[0]!);
    if (projects?.length !== 1 || !(await confirmPathMissing(entry.path))) continue;
    await store.catalogStore.workspaces.upsertWorkspace({
      ...entry,
      removedWorktreeOf: projects[0]!,
    });
    tied += 1;
  }
  return tied;
}

/**
 * A worktree folder removed outside pi-gui leaves an entry that git no longer lists and that
 * names no project, so it would show as a project. Ties such entries to their project as the
 * launch does, and says whether any entry changed. When git lists every entry, or the entry
 * names its project, this reads no file.
 */
export async function tieUnlistedWorktreeEntries(
  store: WorkspaceOwnerHost,
  workspaces: readonly { readonly path: string; readonly removedWorktreeOf?: string }[],
  worktrees: readonly { readonly path: string }[],
): Promise<boolean> {
  const listed = new Set(worktrees.map((worktree) => worktree.path));
  const open = workspaces.filter((entry) => !entry.removedWorktreeOf && !listed.has(entry.path));
  if (open.length === 0) return false;
  const root = await canonicalAppPath(store.worktreeRoot);
  if (!open.some((entry) => partsUnder(root, entry.path)?.length === 2)) return false;
  return (await tieLeftoverWorktreeEntries(store)) > 0;
}

function partsUnder(root: string, path: string): string[] | undefined {
  const relativePath = relative(root, path);
  if (relativePath === "" || relativePath.startsWith("..") || isAbsolute(relativePath)) {
    return undefined;
  }
  return relativePath.split(sep);
}

function slugify(value: string): string {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "worktree";
}

function clampSlug(value: string, limit = 28): string {
  if (value.length <= limit) {
    return value;
  }
  const trimmed = value.slice(0, limit).replace(/-+$/g, "");
  return trimmed || "worktree";
}

function shortUniqueSuffix(): string {
  return randomUUID().slice(0, 6);
}

function shortDisplayTitle(value: string | undefined, limit = 44): string | undefined {
  const trimmed = value?.replace(/\s+/g, " ").trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.length > limit ? `${trimmed.slice(0, limit - 3).trimEnd()}...` : trimmed;
}
