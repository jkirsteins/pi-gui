import { writeFileSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";

// The desktop Playwright harness uses CommonJS; the driver package is ESM-only.
const jiti = createJiti(__filename);
type KeysModule = typeof import("../../electron/providers/provider-api-keys");
type SecretBox = import("../../electron/providers/provider-api-keys").SecretBox;
let ProviderApiKeyStore: KeysModule["ProviderApiKeyStore"];
let moveAuthFileApiKeys: KeysModule["moveAuthFileApiKeys"];
test.beforeAll(async () => {
  ({ ProviderApiKeyStore, moveAuthFileApiKeys } = await jiti.import<KeysModule>(
    "../../electron/providers/provider-api-keys.ts",
  ));
});

const plainBox = (onEncrypt?: () => void): SecretBox => {
  let first = true;
  return {
    isEncryptionAvailable: () => true,
    encryptString: (text) => {
      if (first && onEncrypt) {
        first = false;
        onEncrypt();
      }
      return Buffer.from(text);
    },
    decryptString: (data) => data.toString(),
  };
};

async function reload(dir: string, box: SecretBox): Promise<Readonly<Record<string, string>>> {
  const store = new ProviderApiKeyStore(dir, box);
  await store.load();
  return store.all();
}

test("overlapping key saves and removes keep every change", async () => {
  const dir = await mkdtemp(join(tmpdir(), "provider-api-keys-"));
  const box = plainBox();
  const store = new ProviderApiKeyStore(dir, box);
  await Promise.all([store.set("anthropic", "a-1"), store.set("openai", "o-1")]);
  expect(await reload(dir, box)).toEqual({ anthropic: "a-1", openai: "o-1" });
  await Promise.all([store.delete("anthropic"), store.set("openai", "o-2")]);
  expect(await reload(dir, box)).toEqual({ openai: "o-2" });
});

test("the move leaves an auth entry that changed while it saved the key", async () => {
  const dir = await mkdtemp(join(tmpdir(), "provider-api-keys-"));
  const authPath = join(dir, "auth.json");
  await writeFile(
    authPath,
    JSON.stringify({ anthropic: { type: "api_key", key: "sk-ant-api03-OLD" } }),
  );
  const oauth = { type: "oauth", access: "new", refresh: "r", expires: 1 };
  // The pi CLI replaces the entry while the key is being saved.
  const box = plainBox(() => writeFileSync(authPath, JSON.stringify({ anthropic: oauth })));
  const store = new ProviderApiKeyStore(dir, box);
  await store.load();
  await moveAuthFileApiKeys(authPath, store);
  const auth = JSON.parse(await readFile(authPath, "utf8")) as Record<string, unknown>;
  expect(auth.anthropic).toEqual(oauth);
  expect((await reload(dir, box)).anthropic).toBe("sk-ant-api03-OLD");
});
