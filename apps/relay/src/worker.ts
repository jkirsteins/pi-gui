import { DurableObject } from "cloudflare:workers";

import { APPLE_ROOT, clientData, verifyAssertion, verifyAttestation } from "./attest.ts";
import {
  CLOSE,
  admitExpiry,
  HEARTBEAT_CHECK_MS,
  HEARTBEAT_TIMEOUT_MS,
  MAX_FRAME_BYTES,
  PHONE_IDLE_MS,
  BADGE_BURST,
  PUSH_BURST,
  RATE_BURST,
  RATE_PER_SECOND,
  spendBadgeToken,
  spendPushToken,
} from "./limits.ts";
import {
  apnsSettings,
  sendBadge,
  sendPush,
  validBadge,
  validDone,
  validPushToken,
  validSealed,
  validThread,
} from "./push.ts";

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
  proven: boolean;
  device: string;
}

interface RelayVars {
  RELAY_MODE?: string;
  APP_ATTEST_TEST_ROOT?: string;
  APNS_KEY?: string;
  APNS_KEY_ID?: string;
  APNS_ENVIRONMENT?: string;
  APNS_ORIGIN?: string;
  PHONE_IDLE_MS?: string;
}

type PhoneRow = {
  phone: string;
  key: string;
  public_key: ArrayBuffer | null;
  counter: number;
};

interface Proof {
  type: "attest" | "assert";
  key: string;
  dev: boolean;
  devValue: unknown;
  attestation?: unknown;
  assertion?: unknown;
}

type Close = { readonly code: number; readonly reason: string };

const encoder = new TextEncoder();

function encodeBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  let text = "";
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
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
  private readonly buckets = new Map<string, { tokens: number; at: number }>();
  // The room's push bucket, in memory like the message buckets: it refills when the object sleeps.
  private readonly pushBucket = { tokens: PUSH_BURST, at: Date.now() };
  // Pushes are answered in the order they came, one after another.
  private readonly badgeBucket = { tokens: BADGE_BURST, at: Date.now() };
  private pushChain: Promise<void> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private get vars(): RelayVars {
    return this.env as Env & RelayVars;
  }

  private get development(): boolean {
    return this.vars.RELAY_MODE === "development";
  }

  private ensureTable(): void {
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS phone (id INTEGER PRIMARY KEY CHECK (id = 1), phone TEXT NOT NULL, key TEXT NOT NULL, public_key BLOB, counter INTEGER NOT NULL)",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS seen (id INTEGER PRIMARY KEY CHECK (id = 1), phone TEXT NOT NULL, at INTEGER NOT NULL)",
    );
  }

  private touch(phone: string): void {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO seen VALUES (1, ?, ?)", phone, Date.now());
  }

  // A stored phone with no seen time of its own (an older relay stored it) counts as seen now.
  private seenAt(row: PhoneRow): number {
    const seen = this.ctx.storage.sql
      .exec<{ phone: string; at: number }>("SELECT phone, at FROM seen WHERE id = 1")
      .toArray()[0];
    if (seen && seen.phone === row.phone) return seen.at;
    this.touch(row.phone);
    return Date.now();
  }

  private idleMs(): number {
    const given = Number(this.vars.PHONE_IDLE_MS);
    if (this.development && Number.isSafeInteger(given) && given > 0) return given;
    return PHONE_IDLE_MS;
  }

  private forgetRow(row: PhoneRow): void {
    this.buckets.delete(row.key);
    this.ctx.storage.sql.exec("DELETE FROM phone WHERE id = 1");
    this.ctx.storage.sql.exec("DELETE FROM seen WHERE id = 1");
  }

  private async expire(): Promise<void> {
    if (!this.hasTable()) return;
    this.ensureTable();
    const row = this.row();
    if (!row || this.seenAt(row) + this.idleMs() >= Date.now()) return;
    if (
      this.clients("phone").some(
        (ws) => this.attachment(ws)?.proven && this.attachment(ws)?.phone === row.phone,
      )
    ) {
      return;
    }
    this.forgetRow(row);
    this.send(this.desktop(), JSON.stringify({ type: "known", known: null }));
  }

  private hasTable(): boolean {
    return (
      this.ctx.storage.sql
        .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'phone'")
        .toArray().length > 0
    );
  }

  private row(): PhoneRow | undefined {
    return this.ctx.storage.sql
      .exec<PhoneRow>("SELECT phone, key, public_key, counter FROM phone WHERE id = 1")
      .toArray()[0];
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
    return this.clients("phone", except).find((ws) => this.attachment(ws)?.proven);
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
    await this.expire();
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
    const nonce = encodeBase64Url(crypto.getRandomValues(new Uint8Array(32)));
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
      proven: false,
      device: "",
    } satisfies Client);
    if (role === "desktop") {
      for (const old of this.clients("desktop", server)) {
        if (!this.attachment(old)!.authed) await this.closeClient(old, CLOSE.authFailed);
      }
    }
    server.send(JSON.stringify({ type: "challenge", nonce }));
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
    if (!this.spend(client)) {
      await this.closeClient(ws, CLOSE.rateLimited);
      return;
    }
    ws.serializeAttachment(client);
    if (client.role === "desktop" && !client.authed) {
      await this.authenticate(ws, client, message);
      return;
    }
    if (client.role === "phone" && !client.proven) {
      await this.prove(ws, client, message);
      return;
    }
    if (typeof message === "string") {
      if (client.role === "desktop") await this.control(ws, client, message);
      else await this.phoneControl(ws, client, message);
      return;
    }
    this.send(client.role === "phone" ? this.desktop() : this.phone(), message);
  }

  private spend(client: Client): boolean {
    const now = Date.now();
    const shared = client.role === "phone" && client.proven;
    const bucket = shared
      ? (this.buckets.get(client.device) ?? { tokens: RATE_BURST, at: now })
      : { tokens: client.tokens, at: client.tokensAt };
    bucket.tokens = Math.min(
      RATE_BURST,
      bucket.tokens + ((now - bucket.at) * RATE_PER_SECOND) / 1000,
    );
    bucket.at = now;
    const allowed = bucket.tokens >= 1;
    if (allowed) bucket.tokens -= 1;
    if (shared) {
      this.buckets.set(client.device, bucket);
    } else {
      client.tokens = bucket.tokens;
      client.tokensAt = bucket.at;
    }
    return allowed;
  }

  private parseProof(message: string | ArrayBuffer): Proof | null {
    if (typeof message !== "string") return null;
    try {
      const o = JSON.parse(message) as Record<string, unknown>;
      if (typeof o !== "object" || o === null) return null;
      if (o.type !== "attest" && o.type !== "assert") return null;
      if (typeof o.key !== "string" || !/^[A-Za-z0-9_-]{22,43}$/.test(o.key)) return null;
      return {
        type: o.type,
        key: o.key,
        dev: "dev" in o,
        devValue: o.dev,
        attestation: o.attestation,
        assertion: o.assertion,
      };
    } catch {
      return null;
    }
  }

  private admits(phoneId: string): boolean {
    const desktop = this.desktop();
    const desk = desktop ? this.attachment(desktop) : null;
    return desk !== null && desk.admit === phoneId && desk.admitUntil > Date.now();
  }

  private async prove(ws: WebSocket, client: Client, message: string | ArrayBuffer): Promise<void> {
    const proof = this.parseProof(message);
    if (!proof) {
      await this.closeClient(ws, CLOSE.proofMissing);
      return;
    }
    if (proof.dev && !this.development) {
      await this.closeClient(ws, CLOSE.bypassRefused);
      return;
    }
    if (proof.dev && proof.devValue !== true) {
      await this.closeClient(ws, CLOSE.proofMissing);
      return;
    }
    this.ensureTable();
    let publicKey: Uint8Array | null = null;
    let counter = 0;
    if (proof.type === "attest") {
      if (!this.admits(client.phone)) {
        await this.closeClient(ws, CLOSE.notAdmitted);
        return;
      }
      if (!proof.dev) {
        const roots = [APPLE_ROOT];
        const testRoot = this.vars.APP_ATTEST_TEST_ROOT;
        if (this.development && testRoot) {
          try {
            roots.push(decodeBase64(testRoot));
          } catch {
            // an unreadable test root adds no trust
          }
        }
        let result: Awaited<ReturnType<typeof verifyAttestation>> = { ok: false };
        try {
          if (typeof proof.attestation !== "string") throw new Error("attestation");
          result = await verifyAttestation({
            attestation: decodeBase64Url(proof.attestation),
            key: decodeBase64Url(proof.key),
            clientData: clientData(client.room, client.phone, client.nonce),
            roots,
            now: Date.now(),
          });
        } catch {
          // a bad encoding is an invalid attestation
        }
        if (!result.ok) {
          await this.closeClient(ws, CLOSE.attestationInvalid);
          return;
        }
        publicKey = result.publicKey;
      }
    } else {
      const row = this.row();
      if (!this.matches(row, client, proof)) {
        await this.closeClient(ws, CLOSE.notPaired);
        return;
      }
      if (!proof.dev) {
        let result: Awaited<ReturnType<typeof verifyAssertion>> = { ok: false, reason: "invalid" };
        try {
          if (typeof proof.assertion !== "string") throw new Error("assertion");
          result = await verifyAssertion({
            assertion: decodeBase64Url(proof.assertion),
            publicKey: new Uint8Array(row!.public_key!),
            clientData: clientData(client.room, client.phone, client.nonce),
            counter: row!.counter,
          });
        } catch {
          // a bad encoding is an invalid assertion
        }
        if (!result.ok) {
          await this.closeClient(
            ws,
            result.reason === "replayed" ? CLOSE.assertionReplayed : CLOSE.assertionInvalid,
          );
          return;
        }
        counter = result.counter;
      }
    }

    if (ws.readyState !== WebSocket.OPEN || this.attachment(ws)?.gone) return;
    const live = this.phone(ws);
    const admitted = this.admits(client.phone);
    if (proof.type === "attest" && !admitted) {
      await this.closeClient(ws, CLOSE.notAdmitted);
      return;
    }
    const liveClient = live ? this.attachment(live)! : null;
    if (liveClient && liveClient.phone !== client.phone && !admitted) {
      await this.closeClient(ws, CLOSE.anotherPhone);
      return;
    }
    if (proof.type === "attest") {
      const old = this.row();
      if (old) this.buckets.delete(old.key);
      this.ctx.storage.sql.exec(
        "INSERT OR REPLACE INTO phone VALUES (1, ?, ?, ?, 0)",
        client.phone,
        proof.key,
        publicKey
          ? publicKey.buffer.slice(
              publicKey.byteOffset,
              publicKey.byteOffset + publicKey.byteLength,
            )
          : null,
      );
    } else if (!proof.dev) {
      const changed = this.ctx.storage.sql.exec(
        "UPDATE phone SET counter = ? WHERE id = 1 AND phone = ? AND key = ? AND counter < ?",
        counter,
        client.phone,
        proof.key,
        counter,
      ).rowsWritten;
      if (changed === 0) {
        await this.closeClient(
          ws,
          this.matches(this.row(), client, proof) ? CLOSE.assertionReplayed : CLOSE.notPaired,
        );
        return;
      }
    } else if (!this.matches(this.row(), client, proof)) {
      await this.closeClient(ws, CLOSE.notPaired);
      return;
    }
    this.touch(client.phone);
    ws.serializeAttachment({ ...this.attachment(ws)!, proven: true, device: proof.key, nonce: "" });
    if (liveClient && live) {
      await this.closeClient(
        live,
        liveClient.phone === client.phone ? CLOSE.replaced : CLOSE.anotherPhone,
      );
    }
    this.send(ws, this.presence());
    this.send(this.desktop(), JSON.stringify({ type: "phone-joined" }));
    await this.updateAlarm();
  }

  private matches(row: PhoneRow | undefined, client: Client, proof: Proof): boolean {
    if (!row || row.phone !== client.phone || row.key !== proof.key) return false;
    return proof.dev ? row.public_key === null : row.public_key !== null;
  }

  private async phoneControl(ws: WebSocket, client: Client, text: string): Promise<void> {
    let control: { type?: unknown };
    try {
      control = JSON.parse(text) as typeof control;
    } catch {
      return;
    }
    if (typeof control !== "object" || control === null || control.type !== "unpair") return;
    const row = this.hasTable() ? this.row() : undefined;
    if (row && row.phone === client.phone && row.key === client.device) {
      this.forgetRow(row);
      this.send(this.desktop(), JSON.stringify({ type: "known", known: null }));
    }
    await this.closeClient(ws, CLOSE.dropped);
  }

  private async control(ws: WebSocket, client: Client, text: string): Promise<void> {
    let control: {
      type?: unknown;
      phone?: unknown;
      ms?: unknown;
      token?: unknown;
      thread?: unknown;
      sealed?: unknown;
      badge?: unknown;
      done?: unknown;
    };
    try {
      control = JSON.parse(text) as typeof control;
    } catch {
      return;
    }
    if (typeof control !== "object" || control === null) return;
    await this.expire();
    if (control.type === "push") {
      const { token, thread, sealed, badge } = control;
      this.pushChain = this.pushChain
        .then(() => this.push(ws, token, thread, sealed, badge))
        .catch(() => {});
      await this.pushChain;
      return;
    }
    if (control.type === "badge") {
      const { token, badge, done } = control;
      this.pushChain = this.pushChain
        .then(() => this.silentPush(ws, token, badge, done))
        .catch(() => {});
      await this.pushChain;
      return;
    }
    const id = control.phone;
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(id)) return;
    if (control.type === "admit") {
      const ms = control.ms;
      if (typeof ms !== "number" || !Number.isFinite(ms)) return;
      const until = admitExpiry(Date.now(), ms);
      ws.serializeAttachment({ ...client, admit: until > 0 ? id : "", admitUntil: until });
    } else if (control.type === "drop") {
      if (client.admit === id) {
        client.admit = "";
        client.admitUntil = 0;
        ws.serializeAttachment(client);
      }
      if (this.hasTable()) {
        const row = this.row();
        if (row && row.phone === id) this.forgetRow(row);
      }
      const live = this.phone();
      if (live && this.attachment(live)!.phone === id) await this.closeClient(live, CLOSE.dropped);
    }
  }

  private async push(
    ws: WebSocket,
    token: unknown,
    thread: unknown,
    sealed: unknown,
    badge: unknown,
  ): Promise<void> {
    const answer = (result: { status: number; reason?: string }) =>
      this.send(ws, JSON.stringify({ type: "push-result", ...result }));
    if (
      !validPushToken(token) ||
      !validThread(thread) ||
      (sealed !== undefined && !validSealed(sealed)) ||
      (badge !== undefined && !validBadge(badge))
    ) {
      answer({ status: 400, reason: "invalid" });
      return;
    }
    if (!spendPushToken(this.pushBucket, Date.now())) {
      answer({ status: 429, reason: "rate limited" });
      return;
    }
    const settings = await apnsSettings(this.vars);
    if (!settings) {
      answer({ status: 503, reason: "not configured" });
      return;
    }
    answer(await sendPush(settings, token, thread, sealed, badge));
  }

  private async silentPush(
    ws: WebSocket,
    token: unknown,
    badge: unknown,
    done: unknown,
  ): Promise<void> {
    const answer = (result: { status: number; reason?: string }) =>
      this.send(ws, JSON.stringify({ type: "push-result", ...result }));
    if (!validPushToken(token) || !validBadge(badge) || (done !== undefined && !validDone(done))) {
      answer({ status: 400, reason: "invalid" });
      return;
    }
    if (!spendBadgeToken(this.badgeBucket, Date.now())) {
      answer({ status: 429, reason: "rate limited" });
      return;
    }
    const settings = await apnsSettings(this.vars);
    if (!settings) {
      answer({ status: 503, reason: "not configured" });
      return;
    }
    answer(await sendBadge(settings, token, badge, done));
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
    const known = this.hasTable() ? (this.row()?.phone ?? null) : null;
    this.send(
      ws,
      JSON.stringify({ type: "ready", phone: this.phone() !== undefined, known, version: 2 }),
    );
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
    if (client.role === "phone" && client.proven && !this.phone(ws)) {
      if (this.hasTable() && this.row()?.phone === client.phone) this.touch(client.phone);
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
