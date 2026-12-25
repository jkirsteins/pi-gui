import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  createEmptyDesktopAppState,
  type CreateProjectInput,
  type DesktopAppState,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import type { ThreadStartRecord } from "../../contracts/thread-start";
import { projectLimits, projectThreads } from "../../electron/remote/phone-projection";
import {
  createPhoneCreateHost,
  handlePhoneCreateProject,
  newProjectOptionsMessage,
  type PhoneCreateHost,
} from "../../electron/remote/phone-start";
import { PhoneView, type PhoneViewHost } from "../../electron/remote/phone-view";
import { createNewProject } from "../../electron/workspace/new-project";
import {
  createWorkspaceOwner,
  type WorkspaceOwnerHost,
} from "../../electron/workspace/app-store-workspace";
import { fakeHost } from "./phone-fake-host";

function record(id: string, at: string, extra: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    id,
    name: at.split("/").pop() ?? id,
    path: at,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions: [],
    ...extra,
  };
}

function stateWith(workspaces: WorkspaceRecord[], newProjectBaseFolder?: string): DesktopAppState {
  return {
    ...createEmptyDesktopAppState(),
    workspaces,
    workspaceOrder: workspaces.map((entry) => entry.id),
    ...(newProjectBaseFolder ? { newProjectBaseFolder } : {}),
  } as DesktopAppState;
}

const folders = (message: Message) =>
  message.type === "new_project_options" ? (message.content.folders ?? []) : [];

test("the options list the default base folder first and then the other parent folders", () => {
  const projects = [
    record("P1", "/a/one"),
    record("P2", "/b/two"),
    record("P3", "/a/three"),
    record("P4", "/a/four"),
    record("P5", "/a/five"),
    record("W1", "/w/one-wt", { kind: "worktree" }),
  ];
  const a = { path: "/a", projects: ["one", "three", "four"], project_count: 4 };
  const b = { path: "/b", projects: ["two"], project_count: 1 };
  expect(folders(newProjectOptionsMessage(stateWith(projects), "/home/u"))).toEqual([a, b]);
  expect(folders(newProjectOptionsMessage(stateWith(projects, "/new"), "/home/u"))).toEqual([
    { path: "/new" },
    a,
    b,
  ]);
  expect(folders(newProjectOptionsMessage(stateWith(projects, "/b"), "/home/u"))).toEqual([b, a]);
  expect(folders(newProjectOptionsMessage(stateWith([]), "/home/u"))).toEqual([
    { path: "/home/u/Projects" },
  ]);
});

function phoneViewOver(create: PhoneCreateHost, state: DesktopAppState) {
  const sent: Message[] = [];
  const fake = fakeHost(state).host;
  const host: PhoneViewHost = {
    ...fake,
    snapshot: () => state,
    send: (message) => sent.push(message),
    create,
  };
  return { view: new PhoneView(host), sent };
}

const until = async (check: () => boolean, what: string) => {
  for (let tries = 0; tries < 400; tries += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`timed out waiting for ${what}`);
};

const results = (sent: Message[]) =>
  sent.flatMap((message) => (message.type === "command_result" ? [message.content] : []));

test("a phone create calls the desktop create once and answers with the thread id", async () => {
  const inputs: CreateProjectInput[] = [];
  let release: (ref: SessionRef) => void = () => undefined;
  const gate = new Promise<SessionRef>((resolve) => {
    release = resolve;
  });
  const rig = phoneViewOver(
    {
      createProject: (input) => {
        inputs.push(input);
        return gate;
      },
    },
    stateWith([]),
  );
  const id = `s-${"A".repeat(22)}`;
  const message = {
    type: "create_project",
    content: { id, base_folder: "/a", name: "my-app", text: "A todo app" },
  } as Message;
  rig.view.receive(message);
  rig.view.receive(message);
  expect(inputs).toEqual([{ baseFolder: "/a", name: "my-app", description: "A todo app" }]);
  release({ workspaceId: "P9", sessionId: "s1" });
  await until(() => results(rig.sent).length === 2, "both answers");
  const answer = { id, ok: true, thread: "P9:s1" };
  expect(results(rig.sent)).toEqual([answer, answer]);
  rig.view.receive(message);
  await until(() => results(rig.sent).length === 3, "the third answer");
  expect(results(rig.sent)[2]).toEqual(answer);
  expect(inputs).toHaveLength(1);
});

test("a phone create makes the repo, adds the project and starts the bootstrap thread", async () => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "phone-create-")));
  const state = stateWith([]);
  const synced: string[] = [];
  const baseFolders: string[] = [];
  const starts: ThreadStartRecord[] = [];
  const target = {
    initialize: async () => undefined,
    workspaceState: () => state,
    emit: () => state,
    refreshState: async () => state,
    withErrorHandling: async <T>(work: () => Promise<T>) => work(),
    driver: {
      syncWorkspace: async (at: string) => {
        synced.push(at);
        const real = await fs.realpath(at);
        (state.workspaces as WorkspaceRecord[]).push(record("P9", real));
        (state.workspaceOrder as string[]).push("P9");
        return { workspace: { workspaceId: "P9", path: at }, sessions: [] };
      },
    },
    workspaceRefFromState: (workspaceId: string) => {
      const found = state.workspaces.find((entry) => entry.id === workspaceId);
      return found ? { workspaceId, path: found.path } : undefined;
    },
    setNewProjectBaseFolder: (at: string) => {
      baseFolders.push(at);
      (state as { newProjectBaseFolder?: string }).newProjectBaseFolder = at;
    },
    putThreadStart: (entry: ThreadStartRecord) => {
      starts.push(entry);
      const others = state.threadStarts.filter((one) => one.id !== entry.id);
      (state as { threadStarts: ThreadStartRecord[] }).threadStarts = [...others, entry];
    },
  };
  const fake = new Proxy(target, {
    get: (own, key) => (key in own ? (own as never)[key] : async () => undefined),
  }) as unknown as WorkspaceOwnerHost;
  const rig = phoneViewOver(createPhoneCreateHost(createWorkspaceOwner(fake)), state);
  const id = `s-${"B".repeat(22)}`;
  rig.view.receive({
    type: "create_project",
    content: { id, base_folder: tmp, name: "my-app", text: "A todo app" },
  } as Message);
  await until(() => results(rig.sent).length === 1, "the answer");

  expect((await fs.stat(path.join(tmp, "my-app", ".git"))).isDirectory()).toBe(true);
  expect(synced).toEqual([path.join(tmp, "my-app")]);
  const project = state.workspaces.find((entry) => entry.name === "my-app");
  expect(project?.path).toBe(path.join(tmp, "my-app"));
  const first = starts[0];
  expect(first).toMatchObject({
    environment: "local",
    rootWorkspaceId: "P9",
    prompt: "A todo app",
  });
  expect(new Set(starts.map((entry) => entry.id)).size).toBe(1);
  expect(baseFolders).toEqual([tmp]);
  expect(results(rig.sent)).toEqual([{ id, ok: true, thread: first!.id }]);
  const projected = projectThreads(state);
  expect(projected.projects.map((entry) => entry.name)).toContain("my-app");
  expect(projected.threads.map((entry) => entry.id)).toContain(first!.id);
});

test("a base folder with a trailing space reaches the create unchanged", async () => {
  const inputs: CreateProjectInput[] = [];
  const host: PhoneCreateHost = {
    createProject: async (input) => {
      inputs.push(input);
      return { workspaceId: "P9", sessionId: "s1" };
    },
  };
  const answer = (await handlePhoneCreateProject(
    { id: "c1", base_folder: "/a/b ", name: "x", text: "" },
    host,
  )) as Message;
  expect(inputs.map((input) => input.baseFolder)).toEqual(["/a/b "]);
  expect(answer.type === "command_result" && answer.content.ok).toBe(true);
});

test("a non-empty folder, a bad name, a too-long name and a relative folder are refused and nothing is left behind", async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "phone-refuse-"));
  await fs.mkdir(path.join(tmp, "taken"));
  await fs.writeFile(path.join(tmp, "taken", "keep.txt"), "keep");
  const host: PhoneCreateHost = {
    createProject: (input) => createNewProject({} as WorkspaceOwnerHost, input),
  };
  const asked = async (content: Record<string, unknown>) =>
    (await handlePhoneCreateProject({ id: "c1", text: "x", ...content }, host)) as Message;
  const error = (answer: Message) =>
    answer.type === "command_result" ? { ok: answer.content.ok, error: answer.content.error } : {};

  expect(error(await asked({ base_folder: tmp, name: "taken" }))).toEqual({
    ok: false,
    error: `${path.join(tmp, "taken")} already exists and is not empty.`,
  });
  expect(await fs.readdir(path.join(tmp, "taken"))).toEqual(["keep.txt"]);
  expect(await fs.readFile(path.join(tmp, "taken", "keep.txt"), "utf8")).toBe("keep");

  for (const name of ["a/b", "  "]) {
    expect(error(await asked({ base_folder: tmp, name }))).toEqual({
      ok: false,
      error: "Enter a folder name, not a path.",
    });
  }
  expect(await fs.readdir(tmp)).toEqual(["taken"]);

  const tooLong = error(
    await asked({ base_folder: path.join(tmp, "fresh", "Projects"), name: "x".repeat(300) }),
  );
  expect(tooLong.ok).toBe(false);
  expect(tooLong.error).toBeTruthy();
  await expect(fs.stat(path.join(tmp, "fresh"))).rejects.toThrow();
  expect(await fs.readdir(tmp)).toEqual(["taken"]);

  const partial = error(
    await asked({
      base_folder: path.join(tmp, "partial", "x".repeat(300), "Projects"),
      name: "my-app",
    }),
  );
  expect(partial.ok).toBe(false);
  expect(partial.error).toBeTruthy();
  await expect(fs.stat(path.join(tmp, "partial"))).rejects.toThrow();
  expect(await fs.readdir(tmp)).toEqual(["taken"]);

  const calls: CreateProjectInput[] = [];
  const spy: PhoneCreateHost = {
    createProject: async (input) => {
      calls.push(input);
      return { workspaceId: "P", sessionId: "s" };
    },
  };
  for (const content of [
    { base_folder: "relative/dir", name: "x" },
    { base_folder: tmp },
    { base_folder: tmp, name: "x", text: 7 },
  ]) {
    const answer = (await handlePhoneCreateProject(
      { id: "c1", text: "x", ...content },
      spy,
    )) as Message;
    const shown = error(answer);
    expect(shown.ok).toBe(false);
    expect(shown.error).toBeTruthy();
    if (content.base_folder === "relative/dir")
      expect(shown.error).toBe("Pick a suggested location.");
  }
  expect(calls).toEqual([]);
});

test("a project that cannot be added reports the cause and leaves nothing behind", async () => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "phone-unadded-")));
  const state = stateWith([]);
  const dropped: string[] = [];
  let fail = "Invalid catalog file contents";
  const target = {
    initialize: async () => undefined,
    workspaceState: () => state,
    driver: {
      syncWorkspace: async () => {
        throw new Error(fail);
      },
      removeWorkspace: async (id: string) => {
        dropped.push(id);
      },
    },
  };
  const host = target as unknown as WorkspaceOwnerHost;
  const create = async (name: string) => {
    const answer = (await handlePhoneCreateProject(
      { id: "c1", base_folder: path.join(tmp, "fresh"), name, text: "x" },
      { createProject: (input) => createNewProject(host, input) },
    )) as Message;
    return answer.type === "command_result" ? answer.content.error : undefined;
  };

  expect(await create("my-app")).toBe("Invalid catalog file contents");
  expect(dropped).toEqual([path.join(tmp, "fresh", "my-app")]);
  expect(await fs.readdir(tmp)).toEqual([]);

  // The second try meets the same cause, not a leftover folder.
  fail = "Still broken";
  expect(await create("my-app")).toBe("Still broken");

  // An empty folder the user made stays, and its entry is not dropped.
  await fs.mkdir(path.join(tmp, "fresh", "mine"), { recursive: true });
  expect(await create("mine")).toBe("Still broken");
  expect(await fs.readdir(path.join(tmp, "fresh", "mine"))).toEqual([]);
  expect(dropped).toHaveLength(2);
});

test("the phone says why the list is empty when the desktop could not load its projects", () => {
  const problem = { scope: "application" as const, message: "Invalid catalog file contents" };
  const broken = { ...stateWith([]), startupDiagnostics: [problem] };
  expect(projectLimits(broken, 0)).toEqual([
    {
      tone: "error",
      title: "The desktop could not load your threads",
      detail: "Invalid catalog file contents",
    },
  ]);
  const loaded = { ...stateWith([record("P1", "/a/one")]), startupDiagnostics: [problem] };
  expect(projectLimits(loaded, 0)).toEqual([]);
  expect(projectLimits(stateWith([]), 0)).toEqual([]);
});
