// App Store Connect API helpers shared by ios.mjs and store.mjs.
import crypto from "node:crypto";
import fs from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

export const ascAppId = "6848133447";
export const ascKeyId = process.env.ASC_KEY_ID ?? "3VV9UBJX9L";
export const ascIssuerId = process.env.ASC_ISSUER_ID ?? "7c4a2934-306b-4167-b087-30af3e9dea1c";
export const ascKeyPath = path.join(
  homedir(),
  ".appstoreconnect",
  "private_keys",
  `AuthKey_${ascKeyId}.p8`,
);
function requireAscKey() {
  if (!fs.existsSync(ascKeyPath)) fail(`The App Store Connect API key is missing: ${ascKeyPath}`);
}

// Calls the App Store Connect API with an ES256 token made from the key file. Prints no key material.
// `fetchImpl` and `token` exist for tests.
export async function ascRequest(
  method,
  apiPath,
  body,
  { allow404 = false, fetchImpl = fetch, token = null } = {},
) {
  let bearer = token;
  if (!bearer) {
    requireAscKey();
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const head = `${encode({ alg: "ES256", kid: ascKeyId, typ: "JWT" })}.${encode({
      iss: ascIssuerId,
      iat: now,
      exp: now + 1200,
      aud: "appstoreconnect-v1",
    })}`;
    const signature = crypto
      .sign("sha256", Buffer.from(head), {
        key: crypto.createPrivateKey(fs.readFileSync(ascKeyPath)),
        dsaEncoding: "ieee-p1363",
      })
      .toString("base64url");
    bearer = `${head}.${signature}`;
  }
  const url = apiPath.startsWith("https://")
    ? apiPath
    : `https://api.appstoreconnect.apple.com${apiPath}`;
  const response = await fetchImpl(url, {
    method,
    headers: {
      Authorization: `Bearer ${bearer}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (allow404 && response.status === 404) return null;
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const details = (json.errors ?? []).map((error) => error.detail).join("; ");
    fail(`App Store Connect answered ${response.status} for ${method} ${apiPath}: ${details}`);
  }
  return json;
}

export const ascGet = (apiPath, options) => ascRequest("GET", apiPath, undefined, options);

export async function ascAll(apiPath, options) {
  const items = [];
  for (let next = apiPath; next; ) {
    const page = await ascGet(next, options);
    items.push(...(page.data ?? []));
    next = page.links?.next;
  }
  return items;
}
