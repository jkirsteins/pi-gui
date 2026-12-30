import { APPLE_ROOT, clientData, verifyAssertion, verifyAttestation } from "../../src/attest.ts";

const decode = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

interface Body {
  object: string;
  key?: string;
  publicKey?: string;
  room: string;
  phone: string;
  nonce: string;
  now?: number;
  counter?: number;
}

export default {
  async fetch(request: Request): Promise<Response> {
    const body = (await request.json()) as Body;
    const data = clientData(body.room, body.phone, body.nonce);
    const path = new URL(request.url).pathname;
    if (path === "/attestation") {
      const result = await verifyAttestation({
        attestation: decode(body.object),
        key: decode(body.key!),
        clientData: data,
        roots: [APPLE_ROOT],
        now: body.now!,
      });
      return Response.json(
        result.ok
          ? { ok: true, environment: result.environment, publicKey: encode(result.publicKey) }
          : { ok: false },
      );
    }
    if (path === "/assertion") {
      const result = await verifyAssertion({
        assertion: decode(body.object),
        publicKey: decode(body.publicKey!),
        clientData: data,
        counter: body.counter!,
      });
      return Response.json(result);
    }
    return new Response("not found", { status: 404 });
  },
};
