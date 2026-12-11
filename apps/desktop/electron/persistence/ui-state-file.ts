import { randomUUID } from "node:crypto";
import { basename, dirname, join } from "node:path";
import {
  decodePersistedUiState,
  type LegacyPersistedUiState,
  type PersistedUiState,
} from "./app-store-persistence";
import { writeFileAtomicQueued } from "./atomic-file-write";

/** Writes ui-state.json. Only the UI state owner may call it (scripts/check-host-boundary.mjs). */
export async function writePersistedUiState(
  uiStateFilePath: string,
  payload: PersistedUiState,
): Promise<void> {
  const serialized = `${JSON.stringify({ ...payload, version: 19 } satisfies PersistedUiState)}\n`;
  decodePersistedUiState(payload);
  await writeFileAtomicQueued(uiStateFilePath, serialized, decodePersistedUiState, {
    validateExistingOnce: true,
    preserveExistingAs: (validated) => {
      const existing = validated as LegacyPersistedUiState;
      if (existing.version === 19) {
        // Children moved to their own store; keep the exact old bytes once.
        if (existing.orchestrationChildren === undefined) return undefined;
        return join(
          dirname(uiStateFilePath),
          `${basename(uiStateFilePath, ".json")}.pre-child-store.${randomUUID()}.json`,
        );
      }
      return join(
        dirname(uiStateFilePath),
        `${basename(uiStateFilePath, ".json")}.pre-workbench-v${existing.version ?? "legacy"}.${randomUUID()}.json`,
      );
    },
  });
}
