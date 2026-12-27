import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPiAuthStorage } from "../dist/pi-auth-storage.js";

await test("pi's auth file store loads from pi's package", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pi-auth-storage-"));
  const authPath = join(dir, "auth.json");
  const entry = { type: "oauth", access: "a", refresh: "r", expires: Date.now() + 86_400_000 };
  await writeFile(authPath, JSON.stringify({ anthropic: entry }));
  const store = await createPiAuthStorage(authPath);
  assert.deepEqual(await store.read("anthropic"), entry);
});
