import { createHash } from "node:crypto";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";

const keyCache = new WeakMap<object, string>();

function contentKey(value: object): string {
  let key = keyCache.get(value);
  if (key === undefined) {
    key = createHash("sha1").update(JSON.stringify(value)).digest("base64");
    keyCache.set(value, key);
  }
  return key;
}

interface SharingMaps {
  readonly records: Map<string, object>;
  readonly lists: Map<string, readonly object[]>;
}

function shareList<T extends object>(list: readonly T[], maps: SharingMaps): readonly T[] {
  const listKey = contentKey(list);
  const known = maps.lists.get(listKey);
  if (known) {
    return known as readonly T[];
  }
  let changed = false;
  const mapped = list.map((record) => {
    const recordKey = contentKey(record);
    const stored = maps.records.get(recordKey);
    if (stored === undefined) {
      maps.records.set(recordKey, record);
      return record;
    }
    if (stored !== record) {
      changed = true;
    }
    return stored as T;
  });
  const result = changed ? mapped : list;
  maps.lists.set(listKey, result);
  return result;
}

/**
 * Makes equal model, provider, skill and extension lists and records the same object, so IPC
 * (structured clone keeps shared objects shared) sends one copy to a window.
 */
export function shareEqualRuntimeParts(
  runtimes: Record<string, RuntimeSnapshot>,
): Record<string, RuntimeSnapshot> {
  const maps: SharingMaps = { records: new Map(), lists: new Map() };
  const result: Record<string, RuntimeSnapshot> = {};
  for (const [workspaceId, runtime] of Object.entries(runtimes)) {
    result[workspaceId] = {
      ...runtime,
      models: shareList(runtime.models, maps),
      providers: shareList(runtime.providers, maps),
      skills: shareList(runtime.skills, maps),
      extensions: shareList(runtime.extensions, maps),
    };
  }
  return result;
}
