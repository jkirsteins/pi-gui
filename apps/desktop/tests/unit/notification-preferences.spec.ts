import { expect, test } from "@playwright/test";
import { decodePersistedUiState } from "../../electron/persistence/app-store-persistence";

test("old saved preferences still load", () => {
  const decoded = decodePersistedUiState({
    version: 19,
    notificationPreferences: {
      backgroundCompletion: true,
      backgroundFailure: false,
      attentionNeeded: true,
    },
  });
  expect(decoded.notificationPreferences).toEqual({
    backgroundFailure: false,
    attentionNeeded: true,
  });
});
