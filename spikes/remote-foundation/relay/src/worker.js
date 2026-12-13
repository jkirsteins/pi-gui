import { DurableObject } from "cloudflare:workers";

const ROLES = ["a", "b"];
const APNS_SANDBOX_ORIGIN = "https://api.sandbox.push.apple.com";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function base64url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function textBase64url(text) {
  return base64url(new TextEncoder().encode(text));
}

function constantTimeEqual(left, right) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index];
  return diff === 0;
}

async function signJwt({ keyPem, keyId, teamId }) {
  const der = Uint8Array.from(
    atob(keyPem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "")),
    (char) => char.charCodeAt(0),
  );
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const header = textBase64url(JSON.stringify({ alg: "ES256", kid: keyId }));
  const claims = textBase64url(JSON.stringify({ iss: teamId, iat: Math.floor(Date.now() / 1000) }));
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(`${header}.${claims}`),
  );
  return `${header}.${claims}.${base64url(signature)}`;
}

async function handlePush(request, env) {
  const authorization = request.headers.get("authorization") ?? "";
  if (!env.PUSH_BEARER || !constantTimeEqual(authorization, `Bearer ${env.PUSH_BEARER}`)) {
    return json({ error: "unauthorized" }, 401);
  }
  const { deviceToken, topic, keyId, teamId, keyPem } = await request.json();
  const jwt = await signJwt({ keyPem, keyId, teamId });
  const origin = env.APNS_ORIGIN ?? APNS_SANDBOX_ORIGIN;
  const response = await fetch(`${origin}/3/device/${encodeURIComponent(deviceToken)}`, {
    method: "POST",
    headers: {
      authorization: `bearer ${jwt}`,
      "apns-topic": topic,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      aps: { alert: { title: "pi-remote spike", body: "Sandbox push from the Worker" } },
    }),
  });
  return json({
    status: response.status,
    apnsId: response.headers.get("apns-id"),
    body: await response.text(),
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const room = /^\/room\/([^/]+)$/.exec(url.pathname);
    if (room) {
      const role = url.searchParams.get("role");
      if (!ROLES.includes(role)) return json({ error: "role must be a or b" }, 400);
      if (request.headers.get("upgrade") !== "websocket") {
        return json({ error: "websocket upgrade required" }, 426);
      }
      const stub = env.ROOM.get(env.ROOM.idFromName(decodeURIComponent(room[1])));
      return stub.fetch(request);
    }
    if (url.pathname === "/push" && request.method === "POST") return handlePush(request, env);
    return json({ error: "not found" }, 404);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS joins (role TEXT NOT NULL, at INTEGER NOT NULL)",
    );
  }

  async fetch(request) {
    const role = new URL(request.url).searchParams.get("role");
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [role]);
    this.ctx.storage.sql.exec("INSERT INTO joins (role, at) VALUES (?, ?)", role, Date.now());
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    const [role] = this.ctx.getTags(ws);
    for (const peer of this.ctx.getWebSockets(role === "a" ? "b" : "a")) peer.send(message);
  }

  webSocketClose(ws) {
    this.#announceLeft(ws);
    ws.close(1000, "closing");
  }

  webSocketError(ws) {
    this.#announceLeft(ws);
  }

  #announceLeft(ws) {
    const [role] = this.ctx.getTags(ws);
    const notice = JSON.stringify({ presence: "peer-left", role });
    for (const peer of this.ctx.getWebSockets(role === "a" ? "b" : "a")) peer.send(notice);
  }
}
