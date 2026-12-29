import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";
import { START_GATE_ENV } from "../../electron/runtime/runtime-config";
import { waitForStartGate } from "../../electron/runtime/start-gate";

// The built-ins load the ESM-only driver package; the CommonJS test harness needs jiti for it.
const jiti = createJiti(__filename);
let buildRuntimeBuiltins: typeof import("../../electron/runtime/runtime-builtins").buildRuntimeBuiltins;
test.beforeAll(async () => {
  ({ buildRuntimeBuiltins } = await jiti.import<
    typeof import("../../electron/runtime/runtime-builtins")
  >("../../electron/runtime/runtime-builtins.ts"));
});

const services = {
  callMain: () => Promise.reject(new Error("unused")),
  notifyMain: () => undefined,
};

test("the runtime builds pi-gui's built-ins from its configuration", () => {
  const withBridge = buildRuntimeBuiltins(
    { claudeBridgeBundled: true, lifecycleRoot: "/tmp/lifecycle", bootstrapRoot: "/tmp/bootstrap" },
    services,
  );
  const without = buildRuntimeBuiltins(
    {
      claudeBridgeBundled: false,
      lifecycleRoot: "/tmp/lifecycle",
      bootstrapRoot: "/tmp/bootstrap",
    },
    services,
  );
  expect(withBridge.map((builtin) => builtin.name)).toEqual([
    "pi-gui-thread-orchestration",
    "pi-gui-scheduled-tasks",
    "pi-gui-workflows",
    "pi-gui-lifecycle",
    "pi-gui-git-safety",
    "pi-gui-project-bootstrap",
    "pi-gui-claude-bridge",
  ]);
  expect(without.map((builtin) => builtin.name)).toEqual([
    "pi-gui-thread-orchestration",
    "pi-gui-scheduled-tasks",
    "pi-gui-workflows",
    "pi-gui-lifecycle",
    "pi-gui-git-safety",
    "pi-gui-project-bootstrap",
  ]);
});

test("the runtime start gate is ignored outside test mode", async () => {
  const env = { [START_GATE_ENV]: "/tmp/gate-file" };
  const run = async (testMode: boolean): Promise<number> => {
    let pauses = 0;
    let checks = 0;
    await waitForStartGate({
      env,
      testMode,
      exists: () => (checks += 1) <= 3,
      pause: async () => {
        pauses += 1;
      },
    });
    return pauses;
  };
  expect(await run(true)).toBe(3);
  expect(await run(false)).toBe(0);
});
