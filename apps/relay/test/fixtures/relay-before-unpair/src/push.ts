// APNs pushes from the Worker: settings from secrets, one reused ES256 JWT, a fixed generic body.
// The token, the thread id and the sealed notice live only in local variables: never stored, never logged.

import { BUNDLE_ID, TEAM_ID } from "./attest.ts";

export interface ApnsSettings {
  origin: string;
  keyId: string;
  key: CryptoKey;
}

export interface ApnsEnv {
  APNS_KEY?: string;
  APNS_KEY_ID?: string;
  APNS_ENVIRONMENT?: string;
  APNS_ORIGIN?: string;
}

export const APNS_JWT_REUSE_MS = 1_800_000;

export const PUSH_TITLE = "pi-gui";
export const PUSH_BODY = "A thread needs your attention.";

export function validPushToken(token: unknown): token is string {
  return typeof token === "string" && /^(?:[0-9a-f]{2}){32,100}$/.test(token);
}

export function validThread(thread: unknown): thread is string {
  return typeof thread === "string" && thread.length >= 1 && thread.length <= 200;
}

export function validSealed(sealed: unknown): sealed is string {
  return typeof sealed === "string" && /^[A-Za-z0-9_-]{1,3000}$/.test(sealed);
}

export function validBadge(badge: unknown): badge is number {
  return typeof badge === "number" && Number.isInteger(badge) && badge >= 0 && badge <= 9999;
}

export function validDone(done: unknown): done is string[] {
  return Array.isArray(done) && done.length >= 1 && done.length <= 20 && done.every(validThread);
}

// `APNS_KEY` is the .p8 file's PEM text or just its base64 body.
function decodeKey(text: string): Uint8Array<ArrayBuffer> | undefined {
  const body = text
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("-----"))
    .join("")
    .replace(/\s+/g, "");
  if (body.length === 0) return undefined;
  try {
    return Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
  } catch {
    return undefined;
  }
}

export async function apnsSettings(env: ApnsEnv): Promise<ApnsSettings | undefined> {
  const environment = env.APNS_ENVIRONMENT;
  const base =
    environment === "production"
      ? "https://api.push.apple.com"
      : environment === "sandbox"
        ? "https://api.sandbox.push.apple.com"
        : undefined;
  if (!base || !env.APNS_KEY || !env.APNS_KEY_ID) return undefined;
  const keyDer = decodeKey(env.APNS_KEY);
  if (!keyDer) return undefined;
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "pkcs8",
      keyDer,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
  } catch {
    return undefined;
  }
  return { origin: env.APNS_ORIGIN || base, keyId: env.APNS_KEY_ID, key };
}

const encoder = new TextEncoder();

function base64url(bytes: Uint8Array | ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

let cached: { keyId: string; jwt: string; madeAt: number } | undefined;

async function providerJwt(settings: ApnsSettings): Promise<string> {
  const now = Date.now();
  if (cached && cached.keyId === settings.keyId && now - cached.madeAt < APNS_JWT_REUSE_MS) {
    return cached.jwt;
  }
  const header = base64url(encoder.encode(JSON.stringify({ alg: "ES256", kid: settings.keyId })));
  const claims = base64url(
    encoder.encode(JSON.stringify({ iss: TEAM_ID, iat: Math.floor(now / 1000) })),
  );
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    settings.key,
    encoder.encode(`${header}.${claims}`),
  );
  const jwt = `${header}.${claims}.${base64url(signature)}`;
  cached = { keyId: settings.keyId, jwt, madeAt: now };
  return jwt;
}

export interface PushOutcome {
  status: number;
  reason?: string;
}

async function postApns(
  settings: ApnsSettings,
  token: string,
  body: unknown,
): Promise<PushOutcome> {
  let response: Response;
  try {
    const jwt = await providerJwt(settings);
    response = await fetch(`${settings.origin}/3/device/${token}`, {
      method: "POST",
      headers: {
        authorization: `bearer ${jwt}`,
        "apns-topic": BUNDLE_ID,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    return { status: 502, reason: "unreachable" };
  }
  let reason: string | undefined;
  try {
    const text = await response.text();
    if (text) {
      const parsed = JSON.parse(text) as { reason?: unknown };
      if (typeof parsed.reason === "string") reason = parsed.reason;
    }
  } catch {
    // no JSON body
  }
  return reason === undefined ? { status: response.status } : { status: response.status, reason };
}

export function sendPush(
  settings: ApnsSettings,
  token: string,
  thread: string,
  sealed?: string,
  badge?: number,
): Promise<PushOutcome> {
  const aps: Record<string, unknown> = {
    alert: { title: PUSH_TITLE, body: PUSH_BODY },
    sound: "default",
  };
  if (sealed !== undefined) aps["mutable-content"] = 1;
  if (badge !== undefined) aps.badge = badge;
  return postApns(
    settings,
    token,
    sealed === undefined ? { aps, thread } : { aps, thread, sealed },
  );
}

export function sendBadge(
  settings: ApnsSettings,
  token: string,
  badge: number,
  done?: string[],
): Promise<PushOutcome> {
  return postApns(
    settings,
    token,
    done === undefined ? { aps: { badge } } : { aps: { badge, "content-available": 1 }, done },
  );
}
