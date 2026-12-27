#!/usr/bin/env node
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { runProof } from "./plan-billing.mjs";

const tempDirs = [];
let planRuntime;
let keyRuntime;

async function getRuntime(withKey) {
  if (!withKey) return (planRuntime ??= await ModelRuntime.create({ refreshOnCreate: false }));
  if (!keyRuntime) {
    const dir = await mkdtemp(path.join(os.tmpdir(), "plan-billing-"));
    tempDirs.push(dir);
    const authPath = path.join(dir, "auth.json");
    await writeFile(authPath, "{}");
    keyRuntime = await ModelRuntime.create({ refreshOnCreate: false, authPath });
  }
  return keyRuntime;
}

async function send({ provider, model: modelId, apiKey }) {
  const runtime = await getRuntime(Boolean(apiKey));
  const model = runtime.getModel(provider, modelId);
  if (!model) {
    throw Object.assign(new Error(`model not found: ${provider}/${modelId}`), {
      code: "MODEL_NOT_FOUND",
    });
  }
  let last;
  const message = await runtime.complete(
    model,
    {
      messages: [
        { role: "user", content: "Reply with the single word: ok", timestamp: Date.now() },
      ],
    },
    {
      ...(apiKey ? { apiKey } : {}),
      maxTokens: provider === "anthropic" ? 16 : 64,
      maxRetries: 0,
      cacheRetention: "none",
      transport: "sse",
      ...(provider === "anthropic" ? {} : { reasoningEffort: "low" }),
      onResponse: (r) => {
        last = r;
      },
    },
  );
  return {
    status: last?.status ?? 0,
    headers: last?.headers ?? {},
    stopReason: message.stopReason,
  };
}

async function hasPlanSignIn(provider) {
  const credentials = await (await getRuntime(false)).listCredentials();
  return credentials.some((c) => c.providerId === provider && c.type === "oauth");
}

let code = 1;
try {
  code = await runProof({ env: process.env, send, hasPlanSignIn, log: console.log });
} finally {
  await planRuntime?.settleCredentialWrites?.();
  await keyRuntime?.settleCredentialWrites?.();
  await Promise.all(tempDirs.map((d) => rm(d, { recursive: true, force: true })));
}
process.exit(code);
