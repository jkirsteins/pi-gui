import { expect, test } from "@playwright/test";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { lifecycleBlock, processChoice } from "../../contracts/new-thread";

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

test("a blocked Lifecycle is a disabled button next to a pressed Freeform, with the reason", () => {
  const flags = (choice: ReturnType<typeof processChoice>) =>
    choice.buttons.map((button) => [button.label, button.pressed, button.disabled]);
  const open = processChoice(undefined, "lifecycle");
  expect(open.reason).toBe(undefined);
  expect(flags(open)).toEqual([
    ["Lifecycle", true, false],
    ["Freeform", false, false],
  ]);
  expect(flags(processChoice(undefined, "freeform"))).toEqual([
    ["Lifecycle", false, false],
    ["Freeform", true, false],
  ]);
  const blocked = processChoice("no-openspec", "lifecycle");
  expect(blocked.reason).toBe("Lifecycle needs OpenSpec in this project.");
  expect(flags(blocked)).toEqual([
    ["Lifecycle", false, true],
    ["Freeform", true, false],
  ]);
  expect(processChoice("local", "lifecycle").reason).toBe(
    "Lifecycle runs only in a Worktree thread.",
  );
  expect(processChoice("off", "lifecycle").reason).toBe(
    "The lifecycle is switched off in Settings.",
  );
});
