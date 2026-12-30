import { join } from "node:path";
import { createJiti } from "jiti";
import { expect, test } from "@playwright/test";

/** The parts of the real store the test calls. */
interface Store {
  defaultModelBilling: Record<string, unknown>;
  setDefaultModel(ws: string, provider: string, modelId: string, billing: string): Promise<unknown>;
}

/** A store whose first driver call stays open until `fail` rejects it; later calls succeed. */
async function storeWithHeldSave(mode: "app-global" | "per-repo") {
  // jiti, because the module loads the ESM driver package. Uncached, so later specs do not get its copies.
  const { DesktopAppStore } = await createJiti(__filename, { moduleCache: false }).import<{
    DesktopAppStore: { prototype: object };
  }>(join(__dirname, "../../electron/application/app-store.ts"));
  let fail: ((error: Error) => void) | undefined;
  let calls = 0;
  const save = () => (calls++ ? Promise.resolve({}) : new Promise((_, reject) => (fail = reject)));
  const store = Object.assign(Object.create(DesktopAppStore.prototype) as Store, {
    state: { modelSettingsScopeMode: mode },
    defaultModelBilling: {},
    defaultModelSave: Promise.resolve(),
    runtimeByWorkspace: new Map(),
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
