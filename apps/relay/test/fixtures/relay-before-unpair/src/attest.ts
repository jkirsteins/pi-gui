// Apple App Attest checks with WebCrypto: a minimal CBOR and DER reader, no library.

export const TEAM_ID = "FN5YR78T7X";
export const BUNDLE_ID = "me.kirsteins.pi";
export const APP_ID = `${TEAM_ID}.${BUNDLE_ID}`;

// Apple App Attestation Root CA (https://www.apple.com/certificateauthority/Apple_App_Attestation_Root_CA.pem),
// valid 2020-03-18 to 2045-03-15, SHA-256 1cb9823ba28ba6ad2d33a006941de2ae4f513ef1d4e831b9f7e0fa7b6242c932.
const APPLE_ROOT_BASE64 =
  "MIICITCCAaegAwIBAgIQC/O+DvHN0uD7jG5yH2IXmDAKBggqhkjOPQQDAzBSMSYwJAYDVQQDDB1BcHBsZSBBcHAgQXR0ZXN0YXRpb24gUm9vdCBDQTETMBEGA1UECgwKQXBwbGUgSW5jLjETMBEGA1UECAwKQ2FsaWZvcm5pYTAeFw0yMDAzMTgxODMyNTNaFw00NTAzMTUwMDAwMDBaMFIxJjAkBgNVBAMMHUFwcGxlIEFwcCBBdHRlc3RhdGlvbiBSb290IENBMRMwEQYDVQQKDApBcHBsZSBJbmMuMRMwEQYDVQQIDApDYWxpZm9ybmlhMHYwEAYHKoZIzj0CAQYFK4EEACIDYgAERTHhmLW07ATaFQIEVwTtT4dyctdhNbJhFs/Ii2FdCgAHGbpphY3+d8qjuDngIN3WVhQUBHAoMeQ/cLiP1sOUtgjqK9auYen1mMEvRq9Sk3Jm5X8U62H+xTD3FE9TgS41o0IwQDAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQWBBSskRBTM72+aEH/pwyp5frq5eWKoTAOBgNVHQ8BAf8EBAMCAQYwCgYIKoZIzj0EAwMDaAAwZQIwQgFGnByvsiVbpTKwSga0kP0e8EeDS4+sQmTvb7vn53O5+FRXgeLhpJ06ysC5PrOyAjEAp5U4xDgEgllF7En3VcE3iexZZtKeYnpqtijVoyFraWVIyd/dganmrduC1bmTBGwD";

export const APPLE_ROOT: Uint8Array = Uint8Array.from(atob(APPLE_ROOT_BASE64), (c) =>
  c.charCodeAt(0),
);

const encoder = new TextEncoder();

export function clientData(room: string, phone: string, nonce: string): Uint8Array {
  return encoder.encode(`pi-relay-phone-v1\n${room}\n${phone}\n${nonce}`);
}

type Cbor = number | Uint8Array | string | Cbor[] | Map<Cbor, Cbor>;

function cbor(buf: Uint8Array): Cbor {
  let i = 0;
  const length = (info: number): number => {
    if (info < 24) return info;
    const n = info === 24 ? 1 : info === 25 ? 2 : info === 26 ? 4 : -1;
    if (n < 0 || i + n > buf.length) throw new Error("cbor length");
    let v = 0;
    for (let k = 0; k < n; k++) v = v * 256 + buf[i++]!;
    return v;
  };
  const item = (depth: number): Cbor => {
    if (depth > 8 || i >= buf.length) throw new Error("cbor");
    const b = buf[i++]!;
    const n = length(b & 31);
    switch (b >> 5) {
      case 0:
        return n;
      case 2: {
        if (i + n > buf.length) throw new Error("cbor");
        const v = buf.subarray(i, i + n);
        i += n;
        return v;
      }
      case 3: {
        if (i + n > buf.length) throw new Error("cbor");
        const v = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
          buf.subarray(i, i + n),
        );
        i += n;
        return v;
      }
      case 4: {
        const a: Cbor[] = [];
        for (let k = 0; k < n; k++) a.push(item(depth + 1));
        return a;
      }
      case 5: {
        const m = new Map<Cbor, Cbor>();
        for (let k = 0; k < n; k++) {
          const key = item(depth + 1);
          m.set(key, item(depth + 1));
        }
        return m;
      }
      default:
        throw new Error("cbor type");
    }
  };
  const v = item(0);
  if (i !== buf.length) throw new Error("cbor trailing");
  return v;
}

interface Der {
  tag: number;
  body: Uint8Array;
  all: Uint8Array;
  end: number;
}

function der(buf: Uint8Array, at = 0): Der {
  if (at >= buf.length) throw new Error("der");
  const tag = buf[at]!;
  let i = at + 1;
  let n = buf[i++]!;
  if (n & 0x80) {
    const k = n & 0x7f;
    if (k > 3) throw new Error("der");
    n = 0;
    for (let j = 0; j < k; j++) n = n * 256 + buf[i++]!;
  }
  if (!(n >= 0) || i + n > buf.length) throw new Error("der");
  return { tag, body: buf.subarray(i, i + n), all: buf.subarray(at, i + n), end: i + n };
}

function children(d: Uint8Array): Der[] {
  const out: Der[] = [];
  let i = 0;
  while (i < d.length) {
    const c = der(d, i);
    out.push(c);
    i = c.end;
  }
  return out;
}

function oid(d: Uint8Array): string {
  const p = [Math.floor(d[0]! / 40), d[0]! % 40];
  let v = 0;
  for (const b of d.subarray(1)) {
    v = v * 128 + (b & 0x7f);
    if (!(b & 0x80)) {
      p.push(v);
      v = 0;
    }
  }
  return p.join(".");
}

function time(d: Der): number {
  const s = new TextDecoder().decode(d.body);
  const full = d.tag === 0x17 ? (Number(s.slice(0, 2)) >= 50 ? "19" : "20") + s : s;
  return Date.UTC(
    +full.slice(0, 4),
    +full.slice(4, 6) - 1,
    +full.slice(6, 8),
    +full.slice(8, 10),
    +full.slice(10, 12),
    +full.slice(12, 14),
  );
}

interface Cert {
  tbs: Uint8Array;
  sigAlg: string;
  sig: Uint8Array;
  notBefore: number;
  notAfter: number;
  spki: Uint8Array;
  curve: string;
  point: Uint8Array;
  ext: Map<string, Uint8Array>;
}

function cert(bytes: Uint8Array): Cert {
  const [tbs, alg, sig] = children(der(bytes).body);
  const t = children(tbs!.body);
  const off = t[0]!.tag === 0xa0 ? 1 : 0;
  const validity = children(t[off + 3]!.body);
  const spki = t[off + 5]!;
  const [spkiAlg, bits] = children(spki.body);
  const ext = new Map<string, Uint8Array>();
  for (const x of t.slice(off + 6)) {
    if (x.tag !== 0xa3) continue;
    for (const e of children(children(x.body)[0]!.body)) {
      const parts = children(e.body);
      ext.set(oid(parts[0]!.body), parts.at(-1)!.body);
    }
  }
  return {
    tbs: tbs!.all,
    sigAlg: oid(children(alg!.body)[0]!.body),
    sig: sig!.body.subarray(1),
    notBefore: time(validity[0]!),
    notAfter: time(validity[1]!),
    spki: spki.all,
    curve: oid(children(spkiAlg!.body)[1]!.body),
    point: bits!.body.subarray(1),
    ext,
  };
}

const CURVES: Record<string, string> = { "1.2.840.10045.3.1.7": "P-256", "1.3.132.0.34": "P-384" };
const HASHES: Record<string, string> = {
  "1.2.840.10045.4.3.2": "SHA-256",
  "1.2.840.10045.4.3.3": "SHA-384",
};

function rawSignature(d: Uint8Array, size: number): Uint8Array {
  const [r, s] = children(der(d).body);
  const out = new Uint8Array(size * 2);
  const put = (v: Uint8Array, at: number) => {
    const t = v.subarray(Math.max(0, v.length - size));
    out.set(t, at + size - t.length);
  };
  put(r!.body, 0);
  put(s!.body, size);
  return out;
}

async function ecVerify(
  key: Uint8Array,
  format: "spki" | "raw",
  curve: string,
  hash: string,
  signatureDer: Uint8Array,
  data: Uint8Array,
): Promise<boolean> {
  const imported = await crypto.subtle.importKey(
    format,
    key as BufferSource,
    { name: "ECDSA", namedCurve: curve },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    { name: "ECDSA", hash },
    imported,
    rawSignature(signatureDer, curve === "P-384" ? 48 : 32) as BufferSource,
    data as BufferSource,
  );
}

function validAt(c: Cert, now: number): boolean {
  return now >= c.notBefore && now <= c.notAfter;
}

async function signedBy(child: Cert, parent: Cert, now: number): Promise<boolean> {
  if (!validAt(child, now) || !validAt(parent, now)) return false;
  const curve = CURVES[parent.curve];
  const hash = HASHES[child.sigAlg];
  if (!curve || !hash) return false;
  return ecVerify(parent.spki, "spki", curve, hash, child.sig, child.tbs);
}

async function sha256(...parts: Uint8Array[]): Promise<Uint8Array> {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  return new Uint8Array(await crypto.subtle.digest("SHA-256", all));
}

const equal = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

const map = (value: Cbor | undefined): Map<Cbor, Cbor> => {
  if (!(value instanceof Map)) throw new Error("cbor map");
  return value;
};
const bytes = (value: Cbor | undefined): Uint8Array => {
  if (!(value instanceof Uint8Array)) throw new Error("cbor bytes");
  return value;
};

export async function verifyAttestation(o: {
  attestation: Uint8Array;
  key: Uint8Array;
  clientData: Uint8Array;
  roots: Uint8Array[];
  now: number;
}): Promise<
  { ok: true; publicKey: Uint8Array; environment: "appattestdevelop" | "appattest" } | { ok: false }
> {
  try {
    const a = map(cbor(o.attestation));
    if (a.get("fmt") !== "apple-appattest") return { ok: false };
    const x5c = map(a.get("attStmt")).get("x5c");
    if (!Array.isArray(x5c) || x5c.length !== 2) return { ok: false };
    const authData = bytes(a.get("authData"));
    const leaf = cert(bytes(x5c[0]));
    const mid = cert(bytes(x5c[1]));
    if (!(await signedBy(leaf, mid, o.now))) return { ok: false };
    let trusted = false;
    for (const root of o.roots) {
      try {
        if (await signedBy(mid, cert(root), o.now)) {
          trusted = true;
          break;
        }
      } catch {
        // an unreadable root cannot sign anything
      }
    }
    if (!trusted) return { ok: false };
    const ext = leaf.ext.get("1.2.840.113635.100.8.2");
    if (!ext) return { ok: false };
    const nonce = await sha256(authData, await sha256(o.clientData));
    if (!equal(children(children(der(ext).body)[0]!.body)[0]!.body, nonce)) return { ok: false };
    if (leaf.point.length !== 65 || !equal(await sha256(leaf.point), o.key)) return { ok: false };
    if (authData.length < 55) return { ok: false };
    if (!equal(authData.subarray(0, 32), await sha256(encoder.encode(APP_ID))))
      return { ok: false };
    const view = new DataView(authData.buffer, authData.byteOffset, authData.byteLength);
    if (view.getUint32(33) !== 0) return { ok: false };
    const aaguid = new TextDecoder().decode(authData.subarray(37, 53));
    const environment =
      aaguid === "appattestdevelop"
        ? "appattestdevelop"
        : aaguid === "appattest\0\0\0\0\0\0\0"
          ? "appattest"
          : null;
    if (!environment) return { ok: false };
    const credentialLength = view.getUint16(53);
    if (!equal(authData.subarray(55, 55 + credentialLength), o.key)) return { ok: false };
    return { ok: true, publicKey: leaf.point, environment };
  } catch {
    return { ok: false };
  }
}

export async function verifyAssertion(o: {
  assertion: Uint8Array;
  publicKey: Uint8Array;
  clientData: Uint8Array;
  counter: number;
}): Promise<{ ok: true; counter: number } | { ok: false; reason: "invalid" | "replayed" }> {
  try {
    const a = map(cbor(o.assertion));
    const signature = bytes(a.get("signature"));
    const authData = bytes(a.get("authenticatorData"));
    if (authData.length < 37) return { ok: false, reason: "invalid" };
    const counter = new DataView(
      authData.buffer,
      authData.byteOffset,
      authData.byteLength,
    ).getUint32(33);
    if (counter <= o.counter) return { ok: false, reason: "replayed" };
    if (!equal(authData.subarray(0, 32), await sha256(encoder.encode(APP_ID)))) {
      return { ok: false, reason: "invalid" };
    }
    const nonce = await sha256(authData, await sha256(o.clientData));
    if (!(await ecVerify(o.publicKey, "raw", "P-256", "SHA-256", signature, nonce))) {
      return { ok: false, reason: "invalid" };
    }
    return { ok: true, counter };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}
