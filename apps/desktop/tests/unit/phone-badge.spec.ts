import { expect, test } from "@playwright/test";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type SessionExtensionUiStateRecord,
  type SessionRecord,
} from "../../contracts/desktop-state";
import type { BridgeProcess } from "../../electron/remote/bridge-process";
import {
  phoneBadgeSink,
  waitingThreadCount,
  watchPhoneBadge,
} from "../../electron/remote/phone-badge";
import { RemoteBridgeOwner } from "../../electron/remote/remote-bridge-owner";
import { projectThreads } from "../../electron/remote/phone-projection";
import { fakeHost, session } from "./phone-fake-host";

const sessions = (...ids: string[]): SessionRecord[] =>
  ids.map((id) => session(id, id.toUpperCase()));

const dialogs = (kind: "confirm" | "select"): SessionExtensionUiStateRecord => ({
  instanceId: "i",
  statuses: [],
  widgets: [],
  notices: [],
  pendingDialogs: [
    kind === "confirm"
      ? { kind: "confirm", requestId: "c", title: "Approve?", message: "ok" }
      : { kind: "select", requestId: "s", title: "Pick", options: ["x", "y"] },
  ],
});

interface Setup {
  readonly threads: readonly SessionRecord[];
  readonly links?: readonly [string, string][];
  readonly open?: Record<string, "confirm" | "select">;
  readonly titles?: Record<string, string>;
}

function stateOf({ threads, links = [], open = {}, titles = {} }: Setup): DesktopAppState {
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [
      {
        id: "ws",
        name: "Project",
        path: "/tmp/project",
        lastOpenedAt: "2026-01-01T00:00:00.000Z",
        kind: "worktree",
        rootWorkspaceId: "root",
        branchName: "task",
        isGitRepository: true,
        usesOpenSpec: true,
        sessions: threads.map((thread) => ({
          ...thread,
          title: titles[thread.id] ?? thread.title,
        })),
      },
      {
        id: "root",
        name: "Root",
        path: "/tmp/root",
        lastOpenedAt: "2026-01-01T00:00:00.000Z",
        kind: "primary",
        isGitRepository: true,
        usesOpenSpec: true,
        sessions: [],
      },
    ],
    workspaceOrder: ["root"],
    worktreesByWorkspace: {
      root: [
        {
          id: "rec",
          rootWorkspaceId: "root",
          linkedWorkspaceId: "ws",
          name: "task",
          path: "/tmp/project",
          status: "ready",
          branchName: "task",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    },
    childThreadLinks: links.map(([parent, child], index) => ({
      id: `link${index}`,
      parentWorkspaceId: "ws",
      parentSessionId: parent,
      childWorkspaceId: "ws",
      childSessionId: child,
      title: child,
      status: "complete",
      role: "implementer",
    })),
    sessionExtensionUiBySession: Object.fromEntries(
      Object.entries(open).map(([id, kind]) => [`ws:${id}`, dialogs(kind)]),
    ),
  } as DesktopAppState;
}

test("the waiting count and the stopped threads reach the bridge on every change and after a bridge restart", async () => {
  const posts: unknown[][] = [];
  let enabled = true;
  const owner = new RemoteBridgeOwner({
    platform: "darwin",
    userDataDir: "/unused",
    settings: () => ({ enabled, relayUrl: "ws://127.0.0.1:1" }),
    loadPhones: () => Promise.resolve(undefined),
    savePhones: () => Promise.resolve(),
    setPhones: () => undefined,
    setStatus: () => undefined,
    launch: (): BridgeProcess => {
      const mine: unknown[] = [];
      posts.push(mine);
      return {
        pid: 1,
        postMessage: (message) => mine.push(message),
        onMessage: () => undefined,
        onExit: () => undefined,
        kill: () => undefined,
      };
    },
    loadIdentity: () => Promise.resolve({ noiseKey: "a", relayKey: "b" }),
  });
  owner.sync();
  await expect.poll(() => posts[0]?.length).toBe(1);

  const ab = sessions("a", "b");
  const fake = fakeHost(stateOf({ threads: ab }));
  const stop = watchPhoneBadge(
    fake.host,
    phoneBadgeSink(() => owner),
  );
  fake.setState(stateOf({ threads: ab, open: { a: "confirm" } }));
  fake.setState(stateOf({ threads: ab, open: { a: "confirm", b: "select" } }));
  fake.setState(
    stateOf({ threads: ab, open: { a: "confirm", b: "select" }, titles: { b: "B renamed" } }),
  );
  fake.setState(stateOf({ threads: ab, open: { b: "select" }, titles: { b: "B renamed" } }));
  const withTask = sessions("a", "b", "l", "k");
  const links: [string, string][] = [["l", "k"]];
  fake.setState(stateOf({ threads: withTask, links, open: { b: "select", k: "confirm" } }));
  fake.setState(stateOf({ threads: withTask, links, open: { b: "select" } }));
  fake.replaceState(stateOf({ threads: withTask, links }));
  fake.emitUi({
    sessionKey: "ws:b",
    revision: 1,
    ui: { ...dialogs("select"), pendingDialogs: [] },
  });
  stop();

  const badge = (count: number, done: string[]) => ({
    type: "input",
    input: { type: "badge", content: { count, done } },
  });
  expect(posts[0]!.slice(1)).toEqual([
    badge(0, []),
    badge(1, []),
    badge(2, []),
    badge(1, ["ws:a"]),
    badge(2, []),
    badge(1, ["ws:k", "ws:l"]),
    badge(0, ["ws:b"]),
  ]);

  enabled = false;
  owner.sync();
  enabled = true;
  owner.sync();
  await expect.poll(() => posts.length).toBe(2);
  await expect.poll(() => posts[1]?.length).toBe(2);
  expect(posts[1]![1]).toEqual(badge(0, []));
  expect((posts[1]![0] as { type: string }).type).toBe("start");
  owner.dispose();
});

test("the count leaves out threads of projects the phone does not get", () => {
  const workspaces = Array.from({ length: 400 }, (_, index) => ({
    id: `w${index}`,
    name: "\u{1F600}".repeat(120),
    path: `/tmp/w${index}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary" as const,
    isGitRepository: true,
    usesOpenSpec: false,
    sessions: [
      session(`s${index}`, `Thread ${index}`, {
        updatedAt: `2026-09-21T12:${String(index % 60).padStart(2, "0")}:00.000Z`,
      }),
    ],
  }));
  const base = {
    ...createEmptyDesktopAppState(),
    workspaces,
    workspaceOrder: workspaces.map((workspace) => workspace.id),
  } as DesktopAppState;
  const projected = projectThreads(base);
  const shown = new Set(projected.projects.map((project) => project.id));
  const shownThread = projected.threads.find((thread) => shown.has(thread.project_id))!;
  const leftOut = projected.threads.find((thread) => !shown.has(thread.project_id))!;
  expect(leftOut).toBeDefined();
  const state = {
    ...base,
    sessionExtensionUiBySession: {
      [shownThread.id]: dialogs("confirm"),
      [leftOut.id]: dialogs("confirm"),
    },
  } as DesktopAppState;
  expect(projectThreads(state).threads.filter((thread) => thread.needs_you)).toHaveLength(2);
  expect(waitingThreadCount(state)).toBe(1);
});
