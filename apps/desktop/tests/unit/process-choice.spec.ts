import { expect, test } from "@playwright/test";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { showsProcessChoice } from "../../contracts/new-thread";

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

test("the Lifecycle and Freeform choice needs a worktree, an OpenSpec project and the lifecycle", () => {
  const on = runtimeWith(true);
  expect(showsProcessChoice({ environment: "worktree", usesOpenSpec: true, runtime: on })).toBe(
    true,
  );
  expect(showsProcessChoice({ environment: "local", usesOpenSpec: true, runtime: on })).toBe(false);
  expect(showsProcessChoice({ environment: "worktree", usesOpenSpec: false, runtime: on })).toBe(
    false,
  );
  expect(
    showsProcessChoice({
      environment: "worktree",
      usesOpenSpec: true,
      runtime: runtimeWith(false),
    }),
  ).toBe(false);
});
