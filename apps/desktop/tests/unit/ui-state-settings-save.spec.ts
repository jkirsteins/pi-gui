import { existsSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  UiStatePersistence,
  type UiStateSnapshot,
} from "../../electron/persistence/ui-state-persistence";

const MESSAGE = "Settings cannot change while saved settings cannot be written.";

test("the settings save rejects while not ready and other saves stay silent", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ui-state-settings-save-"));
  const snapshot = (): UiStateSnapshot =>
    ({ uiState: { themeMode: "dark" }, children: [] }) as unknown as UiStateSnapshot;
  const file = join(dir, "ui-state.json");

  const owner = new UiStatePersistence(dir, snapshot);
  const error = await owner.flushNow({ uiStateOnly: true }).then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).toBe(MESSAGE);
  owner.block();
  const blockedError = await owner.flushNow({ uiStateOnly: true }).then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(blockedError).toBeInstanceOf(Error);
  expect((blockedError as Error).message).toBe(MESSAGE);
  await owner.flushNow();
  expect(existsSync(file)).toBe(false);

  const second = new UiStatePersistence(dir, snapshot);
  second.markReady();
  await second.flushNow({ uiStateOnly: true });
  expect((JSON.parse(await readFile(file, "utf8")) as { themeMode?: string }).themeMode).toBe(
    "dark",
  );
});
