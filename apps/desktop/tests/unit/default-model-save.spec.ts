import { join } from "node:path";
import { createJiti } from "jiti";
import { expect, test } from "@playwright/test";

/** The parts of the real store the test calls. */
interface Store {
  defaultModelBilling: Record<string, unknown>;
  buildCreateSessionOptions(ws: string): Promise<{ billing?: string } | undefined>;
  setDefaultModel(ws: string, provider: string, modelId: string, billing: string): Promise<unknown>;
}

/** A store whose driver call number `held` stays open until `fail` rejects it; the others succeed. */
async function storeWithHeldSave(mode: "app-global" | "per-repo", held = 0) {
  // jiti, because the module loads the ESM driver package. Uncached, so later specs do not get its copies.
  const { DesktopAppStore } = await createJiti(__filename, { moduleCache: false }).import<{
    DesktopAppStore: { prototype: object };
  }>(join(__dirname, "../../electron/application/app-store.ts"));
  let fail: ((error: Error) => void) | undefined;
  let calls = 0;
  const save = () =>
    calls++ === held ? new Promise((_, reject) => (fail = reject)) : Promise.resolve({});
  const store = Object.assign(Object.create(DesktopAppStore.prototype) as Store, {
    state: { modelSettingsScopeMode: mode, workspaces: [] },
    defaultModelBilling: {},
    defaultModelSave: Promise.resolve(),
    runtimeByWorkspace: new Map(),
    workspacesBeingRemoved: new Set(),
    runtimeRemovals: new Map(),
    initialize: async () => undefined,
    resolveModelSettingsWorkspaceId: (id: string) => id,
    workspaceRefFromState: () => ({ workspaceId: "ws" }),
    withRuntimeUpdate: (id: string, action: (ws: string) => Promise<unknown>) => action(id),
    withErrorHandling: (run: () => Promise<unknown>) => run(),
    recordSettingsSelfWrite: async () => undefined,
    refreshState: async () => ({}),
    saveSetting: async () => undefined,
    schedulePersistUiState: () => undefined,
    driver: { runtimeSupervisor: { setDefaultModel: save, setProjectDefaultModel: save } },
  });
  return { store, started: () => fail !== undefined, fail: () => fail?.(new Error("refused")) };
}

for (const mode of ["app-global", "per-repo"] as const) {
  test(`a failed default save does not touch a later one (${mode})`, async () => {
    const { store, started, fail } = await storeWithHeldSave(mode);
    const first = store
      .setDefaultModel("ws", "anthropic", "first", "plan")
      .catch((error: unknown) => error);
    const second = store.setDefaultModel("ws", "anthropic", "second", "api");
    await expect.poll(started).toBe(true);
    fail();
    expect(await first).toEqual(new Error("refused"));
    await second;
    expect(Object.values(store.defaultModelBilling)).toEqual([
      { provider: "anthropic", modelId: "second", billing: "api" },
    ]);
  });
}

for (const mode of ["app-global", "per-repo"] as const) {
  test(`a start keeps its billing type while another default is saved (${mode})`, async () => {
    const { store, started, fail } = await storeWithHeldSave(mode, 1);
    await store.setDefaultModel("ws", "anthropic", "old", "api");
    let effective = "old";
    Object.assign(store, {
      isBuiltinExtensionEnabled: () => false,
      loadEffectiveModelSettingsForWorkspace: async () => ({
        defaultProvider: "anthropic",
        defaultModelId: effective,
      }),
    });
    const save = store
      .setDefaultModel("ws", "anthropic", "new", "plan")
      .catch((error: unknown) => error);
    await expect.poll(started).toBe(true);
    expect((await store.buildCreateSessionOptions("ws"))?.billing).toBe("api");
    effective = "new";
    expect((await store.buildCreateSessionOptions("ws"))?.billing).toBe("plan");
    fail();
    await save;
    effective = "old";
    expect((await store.buildCreateSessionOptions("ws"))?.billing).toBe("api");
  });
}

test("a role thread of a project that is not loaded starts on its role model", async () => {
  const { store } = await storeWithHeldSave("app-global");
  let loads = 0;
  Object.assign(store, {
    state: {
      modelSettingsScopeMode: "app-global",
      workspaces: [{ id: "ws", kind: "worktree", usesOpenSpec: true }],
    },
    defaultModelBilling: { any: { provider: "anthropic", modelId: "old", billing: "api" } },
    runtimeGeneration: 0,
    seedSettingsMtimeBaseline: async () => undefined,
    isBuiltinExtensionEnabled: () => true,
    loadEffectiveModelSettingsForWorkspace: async () => ({
      defaultProvider: "anthropic",
      defaultModelId: "old",
    }),
    driver: {
      runtimeSupervisor: {
        getRuntimeSnapshot: async () => {
          loads += 1;
          return {
            providers: [{ id: "claude-bridge", billing: { plan: true, api: false } }],
            models: [{ providerId: "claude-bridge", modelId: "claude-opus-5-6", available: true }],
          };
        },
      },
    },
  });
  expect(await store.buildCreateSessionOptions("ws")).toMatchObject({
    initialModel: { provider: "claude-bridge", modelId: "claude-opus-5-6" },
    billing: "plan",
  });
  expect(loads).toBe(1);
});
