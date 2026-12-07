import { expect, test } from "@playwright/test";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { showsTaskKindChoice } from "../../src/features/threads/task-kind-choice";

function runtimeWith(enabled: boolean): RuntimeSnapshot {
  return {
    extensions: [
      {
        path: "/lifecycle.ts",
        displayName: "lifecycle",
        enabled,
        flags: ["pi-gui-task-kind"],
        flagDetails: [{ name: "pi-gui-task-kind", type: "string" }],
      },
    ],
  } as unknown as RuntimeSnapshot;
}

test("the Spec and Plan choice needs a worktree, an OpenSpec project and the lifecycle", () => {
  const on = runtimeWith(true);
  expect(showsTaskKindChoice({ environment: "worktree", usesOpenSpec: true, runtime: on })).toBe(
    true,
  );
  expect(showsTaskKindChoice({ environment: "local", usesOpenSpec: true, runtime: on })).toBe(
    false,
  );
  expect(showsTaskKindChoice({ environment: "worktree", usesOpenSpec: false, runtime: on })).toBe(
    false,
  );
  expect(
    showsTaskKindChoice({
      environment: "worktree",
      usesOpenSpec: true,
      runtime: runtimeWith(false),
    }),
  ).toBe(false);
  expect(
    showsTaskKindChoice({ environment: "worktree", usesOpenSpec: true, runtime: undefined }),
  ).toBe(false);
});
