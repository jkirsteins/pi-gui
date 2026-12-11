import { expect, test } from "@playwright/test";
import { DEFAULT_TURN_SLOT_SETTINGS } from "../../contracts/desktop-state";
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

test("a saved turn setting out of range is refused", () => {
  expect(() =>
    decodePersistedUiState({
      version: 19,
      turnSlots: { ...DEFAULT_TURN_SLOT_SETTINGS, cap: 0 },
    }),
  ).toThrow(/turnSlots/);
  expect(() => decodePersistedUiState({ version: 19, turnSlots: { resumeBelow: 2.5 } })).toThrow(
    /turnSlots/,
  );
  expect(decodePersistedUiState({ version: 19, turnSlots: { cap: 3 } }).turnSlots).toEqual({
    ...DEFAULT_TURN_SLOT_SETTINGS,
    cap: 3,
  });
});
