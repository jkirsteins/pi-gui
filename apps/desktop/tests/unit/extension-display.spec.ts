import { expect, test } from "@playwright/test";
import type {
  RuntimeExtensionRecord,
  RuntimeSkillRecord,
} from "@pi-gui/session-driver/runtime-types";
import {
  extensionGroupLabel,
  skillGroupLabel,
} from "../../src/features/extensions/extension-display";

test("built-in extensions and skills are grouped without the app name", () => {
  const extension = {
    path: "/builtin/lifecycle",
    sourceInfo: { source: "builtin", origin: "top-level", scope: "temporary" },
  } as unknown as RuntimeExtensionRecord;
  const skill = { source: "builtin", scope: "temporary" } as unknown as RuntimeSkillRecord;
  expect(extensionGroupLabel(extension)).toBe("Built-in tools");
  expect(skillGroupLabel(skill)).toBe("Built-in skills");
});
