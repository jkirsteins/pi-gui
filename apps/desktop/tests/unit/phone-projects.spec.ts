import { expect, test } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type WorkspaceRecord,
  type WorktreeRecord,
} from "../../contracts/desktop-state";
import type { ProjectScriptCatalog, ScriptRunRecord } from "../../contracts/project-runs";
import {
  recordActionError,
  withActionErrorScope,
} from "../../electron/application/action-error-scope";
import {
  handlePhoneProjectCommand,
  handlePhoneScriptsRequest,
  type PhoneProjectHost,
} from "../../electron/remote/phone-projects";
import { session } from "./phone-fake-host";

function workspace(id: string, extra: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    id,
    name: id,
    path: `/tmp/${id}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions: [session(`${id}-t`, `${id} thread`)],
    ...extra,
  };
}

const record = (id: string, root: string, linked: string): WorktreeRecord => ({
  id,
  rootWorkspaceId: root,
  linkedWorkspaceId: linked,
  name: id,
  path: `/tmp/${id}`,
  status: "ready",
  updatedAt: "2026-01-01T00:00:00.000Z",
});

const run = (id: string, scriptId: string, state: ScriptRunRecord["state"]): ScriptRunRecord => ({
  id,
  workspaceId: "P1",
  folderPath: "/tmp/P1",
  scriptId,
  scriptName: scriptId,
  argv: ["pnpm", "run", scriptId],
  startedAt: "2026-01-01T00:00:00.000Z",
  state,
});

function stateOf(): DesktopAppState {
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("P1"),
      workspace("P2"),
      workspace("P1-wt", { kind: "worktree", rootWorkspaceId: "P1" }),
      workspace("W", { kind: "worktree", rootWorkspaceId: "R" }),
    ],
    workspaceOrder: ["P1", "P2"],
    worktreesByWorkspace: { P1: [record("wt0", "P1", "P1-wt")], R: [record("wt1", "R", "W")] },
    scriptRuns: [run("run-a", "root:dev", "running"), run("run-old", "root:build", "succeeded")],
  };
}

function fakeProjectHost(state: DesktopAppState) {
  const calls: { name: string; args: unknown[]; inAction: boolean }[] = [];
  let inAction = false;
  const fake = {
    renameFails: undefined as string | undefined,
    removeRejects: undefined as string | undefined,
    startRejects: undefined as string | undefined,
    catalog: undefined as ProjectScriptCatalog | undefined,
    startedRun: "run-b",
  };
  const note = (name: string, args: unknown[]) => calls.push({ name, args, inAction });
  const host: PhoneProjectHost = {
    snapshot: () => state,
    runAction: async (action) => {
      inAction = true;
      try {
        return await withActionErrorScope(action);
      } finally {
        inAction = false;
      }
    },
    renameWorkspace: async (...args) => {
      note("renameWorkspace", args);
      if (fake.renameFails) recordActionError(fake.renameFails);
      return state;
    },
    hideWorkspaceIcon: async (...args) => {
      note("hideWorkspaceIcon", args);
      return state;
    },
    detectWorkspaceIcon: async (...args) => {
      note("detectWorkspaceIcon", args);
      return state;
    },
    removeWorkspace: async (...args) => {
      note("removeWorkspace", args);
      if (fake.removeRejects) throw new Error(fake.removeRejects);
      return state;
    },
    removeWorktree: async (...args) => {
      note("removeWorktree", args);
      return state;
    },
    listProjectScripts: async (...args) => {
      note("listProjectScripts", args);
      return fake.catalog!;
    },
    startScriptRun: async (...args) => {
      note("startScriptRun", args);
      if (fake.startRejects) throw new Error(fake.startRejects);
      return fake.startedRun;
    },
    stopScriptRun: async (...args) => {
      note("stopScriptRun", args);
    },
  };
  return { host, calls, fake };
}

type Action = Record<string, unknown>;
const command = (id: unknown, project: unknown, action: Action | undefined) => ({
  id,
  project,
  action,
});

const bytes = (message: Message) => Buffer.byteLength(JSON.stringify(message), "utf8");
const resultOf = (message: Message | undefined) => {
  expect(message?.type).toBe("command_result");
  return (message as Extract<Message, { type: "command_result" }>).content;
};

async function ask(host: PhoneProjectHost, raw: unknown): Promise<Message | undefined> {
  return handlePhoneProjectCommand(raw, host);
}

test("phone header actions run the sidebar's actions, and invalid ones change nothing", async () => {
  const { host, calls, fake } = fakeProjectHost(stateOf());
  const sent: Message[] = [];
  const good: [string, Action][] = [
    ["P1", { type: "rename", content: { name: "New name" } }],
    ["P1", { type: "hide_icon" }],
    ["P1", { type: "detect_icon" }],
    ["P1", { type: "remove" }],
    ["W", { type: "remove_worktree" }],
  ];
  for (const [index, [project, action]] of good.entries()) {
    const answer = await ask(host, command(`c${index}`, project, action));
    sent.push(answer!);
    expect(resultOf(answer)).toEqual({ id: `c${index}`, ok: true });
  }
  expect(calls).toEqual([
    { name: "renameWorkspace", args: ["P1", "New name"], inAction: true },
    { name: "hideWorkspaceIcon", args: ["P1"], inAction: true },
    { name: "detectWorkspaceIcon", args: ["P1"], inAction: true },
    { name: "removeWorkspace", args: ["P1"], inAction: true },
    { name: "removeWorktree", args: [{ workspaceId: "R", worktreeId: "wt1" }], inAction: true },
  ]);

  calls.length = 0;
  fake.renameFails = "Workspace name cannot be empty.";
  fake.removeRejects = "disk full";
  const renamed = await ask(host, command("r1", "P1", { type: "rename", content: { name: "  " } }));
  const removed = await ask(host, command("r2", "P1", { type: "remove" }));
  expect(resultOf(renamed)).toEqual({
    id: "r1",
    ok: false,
    error: "Workspace name cannot be empty.",
  });
  expect(resultOf(removed)).toEqual({ id: "r2", ok: false, error: "disk full" });
  sent.push(renamed!, removed!);

  calls.length = 0;
  const bad: [string, unknown, string | undefined][] = [
    ["a", command("a", "nope", { type: "hide_icon" }), "Unknown project"],
    [
      "b",
      command("b", "P1", { type: "remove_worktree" }),
      "This project has no worktree to remove",
    ],
    ["c", command("c", "P1", { type: "rename", content: { name: 7 } }), undefined],
    ["d", command("d", "P1", { type: "open_folder" }), undefined],
    ["e", command("e", undefined, { type: "hide_icon" }), undefined],
    ["f", command("😀".repeat(128), "nope", { type: "hide_icon" }), "Unknown project"],
  ];
  for (const [id, raw, error] of bad) {
    const answer = await ask(host, raw);
    const content = resultOf(answer);
    expect(content.ok).toBe(false);
    expect(content.error).toBeTruthy();
    if (error) expect(content.error).toBe(error);
    if (id !== "f") expect(content.id).toBe(id);
    sent.push(answer!);
  }
  expect(await ask(host, { project: "P1", action: { type: "hide_icon" } })).toBeUndefined();
  expect(await ask(host, command("x".repeat(129), "P1", { type: "hide_icon" }))).toBeUndefined();
  expect(calls).toEqual([]);
  for (const message of sent) expect(bytes(message)).toBeLessThanOrEqual(65519);
});

function catalog(
  groups: ProjectScriptCatalog["groups"],
  branchLabel?: string,
): ProjectScriptCatalog {
  return {
    workspaceId: "P1",
    folderName: "pi-gui",
    ...(branchLabel ? { branchLabel } : {}),
    groups,
    pinnedScriptIds: [],
  };
}
const script = (
  id: string,
  name: string,
  displayCommand: string,
  source: "root" | "make" = "root",
) => ({
  id,
  source,
  name,
  displayCommand,
  argv: [name],
});

test("script lists, starts and stops take the run menu's paths", async () => {
  const { host, calls, fake } = fakeProjectHost(stateOf());
  fake.catalog = catalog(
    [
      {
        label: "package.json",
        scripts: [script("root:build", "build", "tsc -b"), script("root:dev", "dev", "vite")],
      },
      { label: "Makefile", scripts: [script("make:test", "test", "make test", "make")] },
    ],
    "main",
  );
  const listed = await handlePhoneScriptsRequest({ project: "P1" }, host);
  expect(listed).toEqual({
    type: "scripts",
    content: {
      project: "P1",
      folder: "pi-gui",
      branch: "main",
      groups: [
        {
          label: "package.json",
          scripts: [
            { id: "root:build", name: "build", command: "tsc -b" },
            { id: "root:dev", name: "dev", command: "vite", run: "run-a" },
          ],
        },
        { label: "Makefile", scripts: [{ id: "make:test", name: "test", command: "make test" }] },
      ],
    },
  });
  const forW = await handlePhoneScriptsRequest({ project: "W" }, host);
  const forNope = await handlePhoneScriptsRequest({ project: "nope" }, host);
  expect(forW).toEqual({
    type: "scripts",
    content: { project: "W", folder: "", error: "Scripts can only run in a project folder" },
  });
  expect(forNope).toEqual({
    type: "scripts",
    content: { project: "nope", folder: "", error: "Unknown project" },
  });
  expect(calls.filter((call) => call.name === "listProjectScripts")).toHaveLength(1);

  const wide = "😀".repeat(200);
  fake.catalog = catalog([
    {
      label: wide,
      scripts: Array.from({ length: 500 }, (_, index) =>
        script(`root:s${index}`, wide, "c".repeat(400)),
      ),
    },
  ]);
  const big = (await handlePhoneScriptsRequest({ project: "P1" }, host))!;
  expect(bytes(big)).toBeLessThanOrEqual(32768);
  const group = (big as Extract<Message, { type: "scripts" }>).content.groups![0]!;
  expect(Array.from(group.label)).toHaveLength(120);
  expect(group.scripts.length).toBeGreaterThan(0);
  expect(group.scripts.length).toBeLessThan(500);
  expect(group.scripts.map((entry) => entry.id)).toEqual(
    Array.from({ length: group.scripts.length }, (_, index) => `root:s${index}`),
  );
  expect(Array.from(group.scripts[0]!.name)).toHaveLength(120);
  expect(Array.from(group.scripts[0]!.command)).toHaveLength(200);

  calls.length = 0;
  const started = await ask(
    host,
    command("s1", "P1", { type: "run_script", content: { script: "root:build" } }),
  );
  fake.startRejects = "build is already running in pi-gui";
  const refused = await ask(
    host,
    command("s2", "P1", { type: "run_script", content: { script: "root:build" } }),
  );
  expect(resultOf(started)).toEqual({ id: "s1", ok: true, run: "run-b" });
  expect(resultOf(refused)).toEqual({
    id: "s2",
    ok: false,
    error: "build is already running in pi-gui",
  });
  expect(calls).toEqual([
    { name: "startScriptRun", args: ["P1", "root:build"], inAction: false },
    { name: "startScriptRun", args: ["P1", "root:build"], inAction: false },
  ]);

  calls.length = 0;
  const stopped = await ask(
    host,
    command("t1", "P1", { type: "stop_run", content: { run: "run-a" } }),
  );
  expect(resultOf(stopped)).toEqual({ id: "t1", ok: true });
  expect(calls).toEqual([{ name: "stopScriptRun", args: ["run-a"], inAction: false }]);
  const others = [
    command("t2", "P2", { type: "stop_run", content: { run: "run-a" } }),
    command("t3", "P1", { type: "stop_run", content: { run: "nope" } }),
  ];
  for (const raw of others) {
    expect(resultOf(await ask(host, raw)).error).toBe("Unknown run");
  }
  const notPrimary = [
    command("t4", "W", { type: "run_script", content: { script: "root:dev" } }),
    command("t5", "W", { type: "stop_run", content: { run: "run-a" } }),
  ];
  for (const raw of notPrimary) {
    expect(resultOf(await ask(host, raw)).error).toBe("Scripts can only run in a project folder");
  }
  expect(calls).toHaveLength(1);
});
