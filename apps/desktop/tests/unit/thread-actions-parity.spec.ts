// The stored digests are the results of the TypeScript rules before they moved into the core.
// A digest that differs is a bug in the port: do not record it again to make it pass.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import {
  archiveFamilyOf,
  selectionAfterArchive,
  selectionAfterArchiving,
  selectionAfterArchivingFamily,
  selectionAfterHeldArchive,
  type ArchiveSelection,
} from "../../contracts/archive-family";
import type {
  AppView,
  DesktopAppState,
  SessionRecord,
  WorkspaceSessionTarget,
} from "../../contracts/desktop-state";
import {
  archiveSessionPatch,
  pinSessionPatch,
  renameSessionPatch,
  renameWorkspacePatch,
  restoreSessionPatch,
} from "../../src/app/actions/state-patches";
import {
  buildThreadActions,
  type ThreadActionHandlers,
  type ThreadActionSubject,
  type ThreadMenuAction,
} from "../../src/features/threads/thread-actions";
import { generateState, seeded, type GeneratedState } from "../helpers/thread-list-states";

const STATES = 200;
const DIGESTS = resolve(__dirname, "..", "fixtures", "thread-actions-digests.json");
const NEW_PIN = "<new pin time>";

/** How often each rule answered with something, over all states. */
const reached = new Map<string, number>();
function hit(name: string, present: boolean = true): void {
  if (present) reached.set(name, (reached.get(name) ?? 0) + 1);
}

interface Place {
  readonly selectedWorkspaceId: string;
  readonly selectedSessionId: string;
  readonly activeView: AppView;
  readonly selectedStartId?: string;
}

const select = (state: DesktopAppState, place: Place): DesktopAppState => ({
  ...state,
  ...place,
  composerDraft: "a draft",
  composerDraftSyncNonce: 7,
  composerDraftSyncSource: "persist",
  composerAttachments: [{ id: "a" }] as unknown as DesktopAppState["composerAttachments"],
  queuedComposerMessages: [{ id: "q" }] as unknown as DesktopAppState["queuedComposerMessages"],
  editingQueuedMessageId: "q",
  overtakenQueuedEdit: undefined,
  lastError: "an error",
});

/** What a patch changed: the changed state fields, and the rows that are new objects. */
function changes(before: DesktopAppState, after: DesktopAppState): unknown {
  if (after === before) return "unchanged";
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  keys.delete("workspaces");
  const fields = [...keys]
    .sort()
    .filter((key) => before[key as keyof DesktopAppState] !== after[key as keyof DesktopAppState])
    .map((key) => {
      const value = after[key as keyof DesktopAppState];
      return [key, value === undefined ? "<undefined>" : value];
    });
  const rows = after.workspaces.flatMap((workspace, at) => {
    const held = before.workspaces[at]!;
    if (workspace === held) return [];
    const sessions = workspace.sessions.flatMap((session, index) =>
      session === held.sessions[index]
        ? []
        : [
            [
              session.id,
              Object.entries(session)
                .sort(([a], [b]) => a.localeCompare(b, "en"))
                .map(([key, value]): [string, unknown] => [
                  key,
                  value === undefined ? "<undefined>" : value,
                ]),
            ],
          ],
    );
    return [
      [workspace.id, workspace.name, workspace.sessions === held.sessions, sessions] as const,
    ];
  });
  return { fields, rows, sameList: after.workspaces === before.workspaces };
}

function withoutThread(state: DesktopAppState, target: WorkspaceSessionTarget): DesktopAppState {
  return {
    ...state,
    workspaces: state.workspaces.map((workspace) =>
      workspace.id === target.workspaceId
        ? { ...workspace, sessions: workspace.sessions.filter((s) => s.id !== target.sessionId) }
        : workspace,
    ),
  };
}

/** A later push: the target changed, and another thread of each project changed too. */
function later(
  state: DesktopAppState,
  target: WorkspaceSessionTarget,
  change: Partial<SessionRecord>,
): DesktopAppState {
  return {
    ...state,
    workspaces: state.workspaces.map((workspace) => ({
      ...workspace,
      sessions: workspace.sessions.map((session, index) =>
        workspace.id === target.workspaceId && session.id === target.sessionId
          ? { ...session, preview: "later", ...change }
          : index === 0
            ? { ...session, preview: "also later" }
            : session,
      ),
    })),
  };
}

/**
 * The project whose New thread screen follows the archive of the target (its root, or its own
 * folder when the root is not in the app), and whether no other thread of the root or its
 * worktrees is open.
 */
function projectOf(state: DesktopAppState, target: WorkspaceSessionTarget) {
  const own = state.workspaces.find((workspace) => workspace.id === target.workspaceId);
  if (!own) return { projectId: target.workspaceId, lastOpen: false };
  const rootId = own.rootWorkspaceId ?? own.id;
  const lastOpen = !state.workspaces.some(
    (workspace) =>
      (workspace.rootWorkspaceId ?? workspace.id) === rootId &&
      workspace.sessions.some(
        (session) =>
          !session.archivedAt &&
          !session.archivePending &&
          (workspace.id !== target.workspaceId || session.id !== target.sessionId),
      ),
  );
  const projectId = state.workspaces.some((workspace) => workspace.id === rootId) ? rootId : own.id;
  return { projectId, lastOpen };
}

const PLATFORMS = ["darwin", "linux"] as const;

function menu(subject: ThreadActionSubject, platform: NodeJS.Platform, scheduled: boolean) {
  const calls: string[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args.slice(1)].join(" "));
    };
  const handlers: ThreadActionHandlers = {
    platform,
    hasScheduledTask: () => scheduled,
    startRename: record("rename"),
    setPinned: record("pin"),
    archive: record("archive"),
    restore: record("restore"),
    markRead: record("mark-read"),
    openScheduledTask: record("scheduled"),
    copySessionId: record("copy"),
    pause: record("pause"),
    resume: record("resume"),
  };
  return buildThreadActions(subject, handlers).map((action: ThreadMenuAction) => {
    calls.length = 0;
    action.run();
    const icon = action.icon as { type: { name: string }; props: Record<string, unknown> };
    return [
      action.id,
      action.title,
      action.hint ?? "",
      action.busyKey ?? "",
      icon.type.name,
      JSON.stringify(icon.props),
      calls.join(),
    ].join("|");
  });
}

function menus(workspaceId: string, session: SessionRecord): unknown {
  return Array.from({ length: 64 }, (_, flags) => {
    const flag = (bit: number) => Boolean(flags & (1 << bit));
    const subject: ThreadActionSubject = {
      workspaceId,
      session: {
        ...session,
        // The digests are of rules from before the pause entries.
        pause: undefined,
        pauseAvailable: undefined,
        archivedAt: flag(0) ? session.updatedAt : undefined,
        pinnedAt: flag(1) ? session.updatedAt : undefined,
        hasUnseenUpdate: flag(2),
      },
      taskMember: flag(3),
      worktreeRemoved: flag(4),
    };
    return PLATFORMS.map((platform) => menu(subject, platform, flag(5)));
  });
}

function places(
  state: DesktopAppState,
  target: WorkspaceSessionTarget,
  family: readonly WorkspaceSessionTarget[],
  random: ReturnType<typeof seeded>,
): Place[] {
  const others = state.workspaces.flatMap((workspace) =>
    workspace.sessions.map((session) => ({ workspaceId: workspace.id, sessionId: session.id })),
  );
  const other = others.length ? random.pick(others) : target;
  const member = family.length ? random.pick(family) : other;
  const on = (thread: WorkspaceSessionTarget, activeView: AppView): Place => ({
    selectedWorkspaceId: thread.workspaceId,
    selectedSessionId: thread.sessionId,
    activeView,
  });
  return [
    on(target, "threads"),
    on(member, random.pick(["threads", "new-thread", "settings"] as const)),
    random.chance(0.5)
      ? on(other, random.pick(["threads", "new-thread"] as const))
      : {
          selectedWorkspaceId: target.workspaceId,
          selectedSessionId: "",
          activeView: "new-thread",
          selectedStartId: random.chance(0.5) ? "start" : undefined,
        },
  ];
}

function results({ state }: GeneratedState, seed: number) {
  const random = seeded(seed + 101);
  const refs: WorkspaceSessionTarget[] = [
    ...state.workspaces.flatMap((workspace) =>
      workspace.sessions.map((session) => ({ workspaceId: workspace.id, sessionId: session.id })),
    ),
    { workspaceId: "p0", sessionId: "missing" },
    { workspaceId: "nope", sessionId: "s0" },
  ];

  const threads = refs.map((target) => {
    const session = state.workspaces
      .find((workspace) => workspace.id === target.workspaceId)
      ?.sessions.find((entry) => entry.id === target.sessionId);
    const family = archiveFamilyOf(state, target);
    hit("family", family.length > 0);
    const { projectId, lastOpen } = projectOf(state, target);

    const selections = places(state, target, family, random).map((place) => {
      const clicked = select(state, place);
      // The digests are of rules from before the last open thread led to the New thread screen.
      const old = <T extends ArchiveSelection>(
        result: T,
        view: AppView,
        applies = family.length === 0,
      ): T => {
        if (!applies || !lastOpen || result.selectedSessionId || !place.selectedSessionId) {
          return result;
        }
        expect(result).toMatchObject({ selectedWorkspaceId: projectId, activeView: "new-thread" });
        hit("next:last-open");
        return { ...result, selectedWorkspaceId: target.workspaceId, activeView: view };
      };
      const view = place.activeView === "new-thread" ? "new-thread" : "threads";
      const next = selectionAfterArchive(clicked, target, family);
      hit("next:moved", next.selectedSessionId !== place.selectedSessionId);
      hit("next:new-thread", next.activeView === "new-thread");
      const moved: Place = random.pick([
        { ...place, selectedSessionId: "s-other" },
        { ...place, selectedWorkspaceId: "w-other" },
        { ...place, activeView: "settings" },
        { ...place, selectedStartId: "another-start" },
      ]);
      const heldSame = selectionAfterHeldArchive(place, clicked, target, family);
      const heldMoved = selectionAfterHeldArchive(place, select(clicked, moved), target, family);
      hit("held:moved", heldMoved === undefined);
      const archive = archiveSessionPatch(clicked, target);
      const onClicked = archive(clicked);
      hit("archive:selection", onClicked.selectedSessionId !== clicked.selectedSessionId);
      hit("archive:view", onClicked.activeView !== clicked.activeView);
      const afterLater = later(clicked, target, { archivePending: true });
      const afterMoved = select(afterLater, moved);
      const gone = withoutThread(clicked, target);
      return [
        old(next, view),
        old(selectionAfterArchiving(clicked, target), "threads", true),
        selectionAfterArchivingFamily(clicked, [target, ...family], target.workspaceId),
        heldSame ? old(heldSame, view) : "held: none",
        heldMoved ?? "held: none",
        changes(clicked, old(onClicked, view)),
        changes(afterLater, old(archive(afterLater), view)),
        changes(afterMoved, old(archive(afterMoved), view)),
        changes(gone, old(archive(gone), view)),
      ];
    });

    const clicked = select(state, {
      selectedWorkspaceId: target.workspaceId,
      selectedSessionId: random.chance(0.6) ? "" : "s-other",
      activeView: random.pick(["threads", "new-thread"] as const),
    });
    const gone = withoutThread(clicked, target);
    const patched = [
      restoreSessionPatch(target),
      pinSessionPatch(target, true),
      pinSessionPatch(target, false),
      renameSessionPatch(target, `renamed ${seed}`),
      renameWorkspacePatch(target.workspaceId, `project ${seed}`),
    ].map((patch) => {
      const afterLater = later(clicked, target, {
        pinnedAt: random.chance(0.5) ? session?.updatedAt : undefined,
        archivedAt: random.chance(0.5) ? session?.updatedAt : undefined,
      });
      const elsewhere = select(state, {
        selectedWorkspaceId: "w-other",
        selectedSessionId: "s-other",
        activeView: "settings",
      });
      const onClicked = patch(clicked);
      hit("patch:opens", onClicked.selectedSessionId !== clicked.selectedSessionId);
      hit("patch:pinOrder", onClicked.pinnedSessionOrder !== clicked.pinnedSessionOrder);
      return [clicked, afterLater, elsewhere, gone].map((live) => changes(live, patch(live)));
    });

    return {
      target,
      menus: session ? menus(target.workspaceId, session) : "missing",
      family,
      selections,
      patched,
    };
  });

  return threads;
}

function digest(generated: GeneratedState, seed: number, started: number) {
  const text = JSON.stringify(results(generated, seed), (_key, value: unknown) => {
    if (typeof value !== "string") return value;
    const known = generated.times.get(value);
    if (known) return known;
    return /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) && Date.parse(value) >= started
      ? NEW_PIN
      : value;
  });
  if (text.includes(NEW_PIN)) hit("newPin");
  return createHash("sha256").update(text).digest("hex");
}

test("the core gives the results that the TypeScript rules gave", () => {
  test.setTimeout(600_000);
  const started = Date.now();
  const digests = Array.from({ length: STATES }, (_, seed) =>
    digest(generateState(seed), seed, started),
  );
  if (process.env.RECORD_THREAD_ACTION_DIGESTS) {
    writeFileSync(DIGESTS, `${JSON.stringify(digests, null, 2)}\n`);
  }
  const stored = JSON.parse(readFileSync(DIGESTS, "utf8")) as string[];
  expect(stored).toHaveLength(STATES);
  expect(
    digests.flatMap((value, seed) => (value === stored[seed] ? [] : [seed])),
    "states whose result differs",
  ).toEqual([]);

  // Without these the digests would not exercise the rules.
  for (const name of [
    "family",
    "next:moved",
    "next:new-thread",
    "next:last-open",
    "held:moved",
    "archive:selection",
    "archive:view",
    "patch:opens",
    "patch:pinOrder",
    "newPin",
  ]) {
    expect(reached.get(name) ?? 0, name).toBeGreaterThanOrEqual(20);
  }
});
