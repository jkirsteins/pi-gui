import { resolve } from "node:path";
import { createJiti } from "jiti";
import { expect, test } from "@playwright/test";

type Method = (...args: unknown[]) => Promise<unknown>;

async function storePrototype(): Promise<Record<string, Method>> {
  const jiti = createJiti(__filename);
  const module = (await jiti.import(
    resolve(__dirname, "../../electron/application/app-store.ts"),
  )) as { DesktopAppStore: { prototype: Record<string, Method> } };
  return module.DesktopAppStore.prototype;
}

async function until(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200 && !condition(); attempt += 1) {
    await new Promise((done) => setTimeout(done, 5));
  }
  expect(condition()).toBe(true);
}

test("a runtime load keeps a change made while it waits", async () => {
  const prototype = await storePrototype();
  let release: ((value: unknown) => void) | undefined;
  const stub: Record<string, unknown> & { state: Record<string, unknown> } = {
    state: { workspaces: [{ id: "A", name: "Old" }], runtimeByWorkspace: {}, revision: 1 },
    runtimeByWorkspace: new Map(),
    initialize: async () => {},
    ensureRuntimeLoaded: async (id: string) =>
      (stub.runtimeByWorkspace as Map<string, unknown>).set(id, { id }),
    serializeRuntimeStateForCurrentWorkspaces: () =>
      new Promise((done) => {
        release = done;
      }),
    emit: () => stub.state,
  };

  const load = prototype.loadWorkspaceRuntime!.call(stub, "B");
  await until(() => typeof release === "function");
  stub.state = { ...stub.state, workspaces: [{ id: "A", name: "New" }], revision: 2 };
  release!({ B: { id: "B" } });
  await load;

  expect((stub.state.workspaces as { name: string }[])[0]!.name).toBe("New");
  expect(stub.state.runtimeByWorkspace).toEqual({ B: { id: "B" } });
});

test("a global runtime change reaches a first load in flight", async () => {
  const prototype = await storePrototype();
  const ref = (id: string) => ({ workspaceId: id, path: `/tmp/${id}`, displayName: id });
  let release: (() => void) | undefined;
  const stub: Record<string, unknown> = {
    runtimeByWorkspace: new Map([["A", { workspace: ref("A"), tag: "old" }]]),
    runtimeGeneration: 0,
    runtimeRemovals: new Map(),
    workspacesBeingRemoved: new Set(),
    workspaceRefFromState: ref,
    seedSettingsMtimeBaseline: async () => {},
    driver: {
      runtimeSupervisor: {
        getRuntimeSnapshot: (workspace: unknown) =>
          new Promise((done) => {
            release = () => done({ workspace, tag: "old" });
          }),
        refreshRuntime: async (workspace: unknown) => ({ workspace, tag: "new" }),
      },
    },
  };

  const load = prototype.ensureRuntimeLoaded!.call(stub, "B");
  await until(() => typeof release === "function");
  await prototype.refreshRuntimeForAllWorkspaces!.call(stub, "A", {
    workspace: ref("A"),
    tag: "new",
  });
  release!();
  await load;

  const loaded = (stub.runtimeByWorkspace as Map<string, { tag: string }>).get("B");
  expect(loaded?.tag).toBe("new");
});

test("two global runtime changes reach a first load in flight", async () => {
  const prototype = await storePrototype();
  const ref = (id: string) => ({ workspaceId: id, path: `/tmp/${id}`, displayName: id });
  let config = "v0";
  let releaseLoad: (() => void) | undefined;
  let releaseRetry: (() => void) | undefined;
  let refreshCalls = 0;
  const stub: Record<string, unknown> = {
    runtimeByWorkspace: new Map([["A", { workspace: ref("A"), tag: "v0" }]]),
    runtimeGeneration: 0,
    runtimeRemovals: new Map(),
    workspacesBeingRemoved: new Set(),
    workspaceRefFromState: ref,
    seedSettingsMtimeBaseline: async () => {},
    driver: {
      runtimeSupervisor: {
        getRuntimeSnapshot: (workspace: unknown) => {
          const tag = config;
          return new Promise((done) => {
            releaseLoad = () => done({ workspace, tag });
          });
        },
        refreshRuntime: (workspace: unknown) => {
          const tag = config;
          refreshCalls += 1;
          if (refreshCalls > 1) return Promise.resolve({ workspace, tag });
          return new Promise((done) => {
            releaseRetry = () => done({ workspace, tag });
          });
        },
      },
    },
  };
  const globalChange = async (tag: string) => {
    config = tag;
    await prototype.refreshRuntimeForAllWorkspaces!.call(stub, "A", {
      workspace: ref("A"),
      tag,
    });
  };

  const load = prototype.ensureRuntimeLoaded!.call(stub, "B");
  await until(() => typeof releaseLoad === "function");
  await globalChange("v1");
  releaseLoad!();
  await until(() => typeof releaseRetry === "function");
  await globalChange("v2");
  releaseRetry!();
  await load;

  const loaded = (stub.runtimeByWorkspace as Map<string, { tag: string }>).get("B");
  expect(loaded?.tag).toBe("v2");
});

test("a runtime load does not bring back model settings saved while it waits", async () => {
  const prototype = await storePrototype();
  const releases: ((value: unknown) => void)[] = [];
  const stub: Record<string, unknown> & { state: Record<string, unknown> } = {
    state: { runtimeByWorkspace: { A: "old" }, revision: 1 },
    runtimeByWorkspace: new Map(),
    initialize: async () => {},
    ensureRuntimeLoaded: async (id: string) =>
      (stub.runtimeByWorkspace as Map<string, unknown>).set(id, { id }),
    serializeRuntimeStateForCurrentWorkspaces: () => new Promise((done) => releases.push(done)),
    emit: () => stub.state,
  };

  const load = prototype.loadWorkspaceRuntime!.call(stub, "B");
  await until(() => releases.length === 1);
  stub.state = { ...stub.state, runtimeByWorkspace: { A: "new" }, revision: 2 };
  releases[0]!({ A: "old", B: "b" });
  await new Promise((done) => setTimeout(done, 20));
  releases[1]?.({ A: "new", B: "b" });
  await load;

  expect(stub.state.runtimeByWorkspace).toEqual({ A: "new", B: "b" });
});

for (const addedAgain of [false, true]) {
  const then = addedAgain ? " after it is added again" : "";
  test(`a workspace removed during its first load does not get that load's models${then}`, async () => {
    const prototype = await storePrototype();
    const ref = (id: string) => ({ workspaceId: id, path: `/tmp/${id}`, displayName: id });
    const releases: ((value: unknown) => void)[] = [];
    const stub: Record<string, unknown> = {
      runtimeByWorkspace: new Map(),
      runtimeGeneration: 0,
      runtimeRemovals: new Map(),
      workspacesBeingRemoved: new Set(),
      workspaceRefFromState: ref,
      seedSettingsMtimeBaseline: async () => {},
      driver: {
        runtimeSupervisor: {
          getRuntimeSnapshot: () => new Promise((done) => releases.push(done)),
        },
      },
    };
    const loadOf = () => prototype.ensureRuntimeLoaded!.call(stub, "B");

    const old = loadOf();
    await until(() => releases.length === 1);
    await prototype.whileRemovingWorkspace!.call(stub, "B", async () => {
      await loadOf();
      expect(releases).toHaveLength(1);
    });
    if (addedAgain) {
      const fresh = loadOf();
      await until(() => releases.length === 2);
      releases[1]!({ tag: "new" });
      await fresh;
    }
    releases[0]!({ tag: "old" });
    await old;

    const loaded = (stub.runtimeByWorkspace as Map<string, unknown>).get("B");
    expect(loaded).toEqual(addedAgain ? { tag: "new" } : undefined);
  });
}
