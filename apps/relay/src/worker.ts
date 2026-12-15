import { DurableObject } from "cloudflare:workers";

import {
  CLOSE,
  admitExpiry,
  HEARTBEAT_CHECK_MS,
  HEARTBEAT_TIMEOUT_MS,
  MAX_FRAME_BYTES,
  RATE_BURST,
  RATE_PER_SECOND,
} from "./limits.ts";

interface Client {
  role: "desktop" | "phone";
  room: string;
  phone: string;
  nonce: string;
  admit: string;
  admitUntil: number;
  authed: boolean;
  connectedAt: number;
  tokens: number;
  tokensAt: number;
  gone: boolean;
}

type Close = { readonly code: number; readonly reason: string };

const encoder = new TextEncoder();

function encodeBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  let text = "";
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const m = /^\/v1\/rooms\/([A-Za-z0-9_-]{43})\/(desktop|phone\/[A-Za-z0-9_-]{22})$/.exec(
      new URL(request.url).pathname,
    );
    if (!m) return new Response("not found", { status: 404 });
    if (request.headers.get("upgrade") !== "websocket") {
      return new Response("upgrade required", { status: 426 });
    }
    return env.ROOM.get(env.ROOM.idFromName(m[1]!)).fetch(request);
  },
};

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private attachment(ws: WebSocket): Client | null {
    return ws.deserializeAttachment() as Client | null;
  }

  private clients(tag?: string, except?: WebSocket): WebSocket[] {
    return this.ctx
      .getWebSockets(tag)
      .filter(
        (ws) => ws !== except && ws.readyState === WebSocket.OPEN && !this.attachment(ws)?.gone,
      );
  }

  private desktop(except?: WebSocket): WebSocket | undefined {
    return this.clients("desktop", except).find((ws) => this.attachment(ws)?.authed);
  }

  private phone(except?: WebSocket): WebSocket | undefined {
    return this.clients("phone", except)[0];
  }

  private send(ws: WebSocket | undefined, data: string | ArrayBuffer): void {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(data);
  }

  private presence(): string {
    return JSON.stringify({ type: "presence", desktop: this.desktop() ? "online" : "offline" });
  }

  override async fetch(request: Request): Promise<Response> {
    const parts = new URL(request.url).pathname.split("/");
    const room = parts[3]!;
    const role = parts[4] as "desktop" | "phone";
    const phoneId = parts[5] ?? "";
    await this.sweep();
    const pair = new WebSocketPair();
    const server = pair[1];
    if (role === "phone") {
      const live = this.phone();
      const desktop = this.desktop();
      const desk = desktop ? this.attachment(desktop) : null;
      const admitted = desk !== null && desk.admit === phoneId && desk.admitUntil > Date.now();
      if (live && this.attachment(live)!.phone !== phoneId && !admitted) {
        server.accept();
        server.close(CLOSE.anotherPhone.code, CLOSE.anotherPhone.reason);
        return new Response(null, { status: 101, webSocket: pair[0] });
      }
    }
    this.ctx.acceptWebSocket(server, [role]);
    const now = Date.now();
    const nonce =
      role === "desktop" ? encodeBase64Url(crypto.getRandomValues(new Uint8Array(32))) : "";
    server.serializeAttachment({
      role,
      room,
      phone: phoneId,
      nonce,
      admit: "",
      admitUntil: 0,
      authed: false,
      connectedAt: now,
      tokens: RATE_BURST,
      tokensAt: now,
      gone: false,
    } satisfies Client);
    if (role === "desktop") {
      for (const old of this.clients("desktop", server)) {
        if (!this.attachment(old)!.authed) await this.closeClient(old, CLOSE.authFailed);
      }
      server.send(JSON.stringify({ type: "challenge", nonce }));
    } else {
      const old = this.phone(server);
      if (old) {
        const same = this.attachment(old)!.phone === phoneId;
        await this.closeClient(old, same ? CLOSE.replaced : CLOSE.anotherPhone);
      }
      this.send(this.desktop(), JSON.stringify({ type: "phone-joined" }));
      server.send(this.presence());
      await this.updateAlarm();
    }
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const client = this.attachment(ws);
    if (!client || client.gone) return;
    const size =
      typeof message === "string" ? encoder.encode(message).byteLength : message.byteLength;
    if (size > MAX_FRAME_BYTES) {
      await this.closeClient(ws, CLOSE.frameTooLarge);
      return;
    }
    const now = Date.now();
    client.tokens = Math.min(
      RATE_BURST,
      client.tokens + ((now - client.tokensAt) * RATE_PER_SECOND) / 1000,
    );
    client.tokensAt = now;
    if (client.tokens < 1) {
      await this.closeClient(ws, CLOSE.rateLimited);
      return;
    }
    client.tokens -= 1;
    ws.serializeAttachment(client);
    if (client.role === "desktop" && !client.authed) {
      await this.authenticate(ws, client, message);
      return;
    }
    if (typeof message === "string") {
      if (client.role === "desktop") await this.control(ws, client, message);
      return;
    }
    this.send(client.role === "phone" ? this.desktop() : this.phone(), message);
  }

  private async control(ws: WebSocket, client: Client, text: string): Promise<void> {
    let control: { type?: unknown; phone?: unknown; ms?: unknown };
    try {
      control = JSON.parse(text) as typeof control;
    } catch {
      return;
    }
    if (typeof control !== "object" || control === null) return;
    const id = control.phone;
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(id)) return;
    if (control.type === "admit") {
      const ms = control.ms;
      if (typeof ms !== "number" || !Number.isFinite(ms)) return;
      const until = admitExpiry(Date.now(), ms);
      ws.serializeAttachment({ ...client, admit: until > 0 ? id : "", admitUntil: until });
    } else if (control.type === "drop") {
      const live = this.phone();
      if (live && this.attachment(live)!.phone === id) await this.closeClient(live, CLOSE.dropped);
    }
  }

  private async authenticate(
    ws: WebSocket,
    client: Client,
    message: string | ArrayBuffer,
  ): Promise<void> {
    try {
      if (typeof message !== "string") throw new Error("binary");
      const auth = JSON.parse(message) as { type: string; key: string; signature: string };
      if (auth.type !== "auth") throw new Error("type");
      const key = decodeBase64Url(auth.key);
      if (encodeBase64Url(await crypto.subtle.digest("SHA-256", key)) !== client.room) {
        throw new Error("room");
      }
      const publicKey = await crypto.subtle.importKey("raw", key, { name: "Ed25519" }, false, [
        "verify",
      ]);
      const signed = encoder.encode(`pi-relay-auth-v1\n${client.room}\n${client.nonce}`);
      if (
        !(await crypto.subtle.verify("Ed25519", publicKey, decodeBase64Url(auth.signature), signed))
      ) {
        throw new Error("signature");
      }
    } catch {
      await this.closeClient(ws, CLOSE.authFailed);
      return;
    }
    const old = this.desktop(ws);
    ws.serializeAttachment({ ...this.attachment(ws)!, authed: true, nonce: "" });
    if (old) await this.closeClient(old, CLOSE.replaced);
    this.send(ws, JSON.stringify({ type: "ready", phone: this.phone() !== undefined, version: 2 }));
    this.send(this.phone(), this.presence());
    await this.updateAlarm();
  }

  private async closeClient(ws: WebSocket, { code, reason }: Close): Promise<void> {
    ws.close(code, reason);
    await this.left(ws);
  }

  private async left(ws: WebSocket): Promise<void> {
    const client = this.attachment(ws);
    if (!client || client.gone) return;
    ws.serializeAttachment({ ...client, gone: true });
    if (client.role === "desktop" && client.authed && !this.desktop(ws)) {
      this.send(this.phone(), this.presence());
    }
    if (client.role === "phone" && !this.phone(ws)) {
      this.send(this.desktop(), JSON.stringify({ type: "phone-left" }));
    }
    await this.updateAlarm();
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    await this.left(ws);
    try {
      ws.close(code === 1005 ? 1000 : code, "closing");
    } catch {
      // the socket is already closed
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  private async sweep(): Promise<void> {
    const now = Date.now();
    for (const ws of this.clients()) {
      const client = this.attachment(ws)!;
      const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (now - Math.max(lastPing, client.connectedAt) > HEARTBEAT_TIMEOUT_MS) {
        await this.closeClient(ws, CLOSE.heartbeatTimeout);
      }
    }
  }

  private async updateAlarm(): Promise<void> {
    const wanted = this.desktop() !== undefined && this.phone() !== undefined;
    const has = (await this.ctx.storage.getAlarm()) !== null;
    if (wanted && !has) await this.ctx.storage.setAlarm(Date.now() + HEARTBEAT_CHECK_MS);
    if (!wanted && has) await this.ctx.storage.deleteAlarm();
  }

  override async alarm(): Promise<void> {
    await this.sweep();
    await this.updateAlarm();
  }
}
