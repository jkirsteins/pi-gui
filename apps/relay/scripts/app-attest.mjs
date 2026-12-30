import { createHash, randomBytes, webcrypto } from "node:crypto";

import * as x509 from "@peculiar/x509";

x509.cryptoProvider.set(webcrypto);

const P384 = { name: "ECDSA", namedCurve: "P-384" };
const P256 = { name: "ECDSA", namedCurve: "P-256" };
const SHA384 = { name: "ECDSA", hash: "SHA-384" };
const SHA256 = { name: "ECDSA", hash: "SHA-256" };

const sha256 = (...parts) => createHash("sha256").update(Buffer.concat(parts)).digest();

export function clientData(room, phone, nonce) {
  return Buffer.from(`pi-relay-phone-v1\n${room}\n${phone}\n${nonce}`);
}

function head(major, n) {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  if (n < 65536) return Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
  const out = Buffer.alloc(5);
  out[0] = (major << 5) | 26;
  out.writeUInt32BE(n, 1);
  return out;
}

// A CBOR writer for maps with text keys, byte strings, text and arrays.
function cbor(value) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return Buffer.concat([head(2, value.length), Buffer.from(value)]);
  }
  if (typeof value === "string") {
    const text = Buffer.from(value);
    return Buffer.concat([head(3, text.length), text]);
  }
  if (Array.isArray(value)) return Buffer.concat([head(4, value.length), ...value.map(cbor)]);
  const entries = Object.entries(value);
  return Buffer.concat([
    head(5, entries.length),
    ...entries.flatMap(([k, v]) => [cbor(k), cbor(v)]),
  ]);
}

function derInteger(raw) {
  let i = 0;
  while (i < raw.length - 1 && raw[i] === 0) i++;
  let body = raw.subarray(i);
  if (body[0] & 0x80) body = Buffer.concat([Buffer.from([0]), body]);
  return Buffer.concat([Buffer.from([0x02, body.length]), body]);
}

function rawToDer(raw) {
  const half = raw.length / 2;
  const body = Buffer.concat([derInteger(raw.subarray(0, half)), derInteger(raw.subarray(half))]);
  return Buffer.concat([Buffer.from([0x30, body.length]), body]);
}

const flipLast = (buffer) => {
  const copy = Buffer.from(buffer);
  copy[copy.length - 1] ^= 0x01;
  return copy;
};

export async function createTestAuthority() {
  const notBefore = new Date(Date.now() - 24 * 3600 * 1000);
  const notAfter = new Date(Date.now() + 20 * 365 * 24 * 3600 * 1000);
  const rootKeys = await webcrypto.subtle.generateKey(P384, true, ["sign", "verify"]);
  const root = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: "01",
    name: "CN=Test App Attest Root",
    notBefore,
    notAfter,
    keys: rootKeys,
    signingAlgorithm: SHA384,
    extensions: [new x509.BasicConstraintsExtension(true, undefined, true)],
  });
  const midKeys = await webcrypto.subtle.generateKey(P384, true, ["sign", "verify"]);
  const mid = await x509.X509CertificateGenerator.create({
    serialNumber: "02",
    subject: "CN=Test App Attest CA 1",
    issuer: root.subject,
    notBefore,
    notAfter,
    publicKey: midKeys.publicKey,
    signingKey: rootKeys.privateKey,
    signingAlgorithm: SHA384,
    extensions: [new x509.BasicConstraintsExtension(true, 0, true)],
  });
  const authority = {
    root: Buffer.from(root.rawData),
    mid,
    midKeys,
    async device({
      appId = "FN5YR78T7X.me.kirsteins.pi",
      aaguid = "appattestdevelop",
      signer,
    } = {}) {
      const issuer = signer ?? authority;
      const keys = await webcrypto.subtle.generateKey(P256, true, ["sign", "verify"]);
      const point = Buffer.from(await webcrypto.subtle.exportKey("raw", keys.publicKey));
      const keyId = sha256(point);
      return {
        key: keyId.toString("base64url"),
        publicKey: point,
        async attest(data, tweak = {}) {
          const credential = tweak.keyId ? Buffer.from(tweak.keyId, "base64url") : keyId;
          const counter = Buffer.alloc(4);
          counter.writeUInt32BE(tweak.counter ?? 0);
          const length = Buffer.alloc(2);
          length.writeUInt16BE(credential.length);
          const authData = Buffer.concat([
            sha256(Buffer.from(appId)),
            Buffer.from([0x40]),
            counter,
            Buffer.from(aaguid.padEnd(16, "\0"), "latin1"),
            length,
            credential,
            Buffer.from("a50102032620012158200000", "hex"),
          ]);
          const nonce = sha256(authData, sha256(data));
          const extension = Buffer.concat([
            Buffer.from([0x30, 0x24, 0xa1, 0x22, 0x04, 0x20]),
            nonce,
          ]);
          const leaf = await x509.X509CertificateGenerator.create({
            serialNumber: randomBytes(8).toString("hex"),
            subject: `CN=${keyId.toString("hex")}`,
            issuer: issuer.mid.subject,
            notBefore,
            notAfter,
            publicKey: keys.publicKey,
            signingKey: issuer.midKeys.privateKey,
            signingAlgorithm: SHA256,
            extensions: [new x509.Extension("1.2.840.113635.100.8.2", false, extension)],
          });
          const leafDer = Buffer.from(leaf.rawData);
          const object = cbor({
            fmt: "apple-appattest",
            attStmt: {
              x5c: [
                tweak.flip === "signature" ? flipLast(leafDer) : leafDer,
                Buffer.from(issuer.mid.rawData),
              ],
              receipt: Buffer.alloc(8),
            },
            authData,
          });
          return tweak.truncate ? object.subarray(0, Math.floor(object.length / 2)) : object;
        },
        async assert(data, counter, tweak = {}) {
          const count = Buffer.alloc(4);
          count.writeUInt32BE(counter);
          const authenticatorData = Buffer.concat([
            sha256(Buffer.from(appId)),
            Buffer.from([0x40]),
            count,
          ]);
          const raw = Buffer.from(
            await webcrypto.subtle.sign(
              SHA256,
              keys.privateKey,
              sha256(authenticatorData, sha256(data)),
            ),
          );
          const signature = rawToDer(raw);
          return cbor({
            signature: tweak.flip === "signature" ? flipLast(signature) : signature,
            authenticatorData,
          });
        },
      };
    },
  };
  return authority;
}
