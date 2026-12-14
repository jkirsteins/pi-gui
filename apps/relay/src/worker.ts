import { DurableObject } from "cloudflare:workers";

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

export class Room extends DurableObject<Env> {}
