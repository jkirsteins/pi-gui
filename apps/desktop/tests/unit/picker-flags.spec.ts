import { expect, test } from "@playwright/test";
import { pickerFlags } from "../../src/features/threads/picker-flags";

test("only the pickers the user touched are marked", () => {
  expect(pickerFlags({ modelId: undefined, thinkingLevel: undefined })).toEqual({});
  expect(pickerFlags({ modelId: "m", thinkingLevel: undefined })).toEqual({
    "pi-gui-model-picked": true,
  });
  expect(pickerFlags({ modelId: undefined, thinkingLevel: "low" })).toEqual({
    "pi-gui-effort-picked": true,
  });
  expect(pickerFlags({ modelId: "m", thinkingLevel: "low" })).toEqual({
    "pi-gui-model-picked": true,
    "pi-gui-effort-picked": true,
  });
});
