import { expect, test } from "@playwright/test";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { lifecycleBlock } from "../../contracts/new-thread";

function runtimeWith(enabled: boolean): RuntimeSnapshot {
  return {
    extensions: [
      {
        path: "/lifecycle.ts",
        displayName: "lifecycle",
        enabled,
        flags: ["pi-gui-started-by"],
        flagDetails: [{ name: "pi-gui-started-by", type: "string" }],
      },
    ],
  } as unknown as RuntimeSnapshot;
}

test("Lifecycle is blocked for Local, without OpenSpec and with the lifecycle off, and not while the runtime is not loaded", () => {
  const on = runtimeWith(true);
  expect(lifecycleBlock({ environment: "worktree", usesOpenSpec: true, runtime: on })).toBe(
    undefined,
  );
  expect(lifecycleBlock({ environment: "worktree", usesOpenSpec: true, runtime: undefined })).toBe(
    undefined,
  );
  expect(lifecycleBlock({ environment: "local", usesOpenSpec: true, runtime: on })).toBe("local");
  expect(lifecycleBlock({ environment: "worktree", usesOpenSpec: false, runtime: on })).toBe(
    "no-openspec",
  );
  expect(
    lifecycleBlock({ environment: "worktree", usesOpenSpec: true, runtime: runtimeWith(false) }),
  ).toBe("off");
});
