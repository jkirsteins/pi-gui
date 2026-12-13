import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createAgentSession,
  createToolSearchExtension,
  DefaultResourceLoader,
  SessionManager,
  SettingsManager,
  type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { bundledClaudeBridge } from "../dist/bundled-claude-bridge.js";

const PI_TOOL = "mcp__vault__open_vault";
const CLAUDE_TOOL = `mcp__custom-tools__${PI_TOOL}`;
const NOTE_TOOL = "read_note";
const NOTE_TEXT = '{"fileLiteral":"mcp__vault__open_vault"}';
const MAX_REQUESTS = 8;
const SCRUBBED_ENV =
  /^(ANTHROPIC_|CLAUDE_|AWS_|GOOGLE_|GCLOUD_|CLOUDSDK_|CLOUD_ML_|VERTEX_|AZURE_)/i;
const SCRUBBED_ENV_NAMES = new Set([
  "claudecode",
  "http_proxy",
  "https_proxy",
  "all_proxy",
  "no_proxy",
]);

interface RecordedRequest {
  readonly toolNames: readonly string[];
  readonly apiKey: string | string[] | undefined;
  readonly authorization: string | undefined;
  readonly body: { readonly messages: readonly unknown[] };
}

interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly input: object;
}

type Reply =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "tool"; readonly calls: readonly ToolCall[] };

function pickReply(request: RecordedRequest): Reply {
  const history = JSON.stringify(request.body.messages);
  if (!history.includes("toolu_search")) {
    return {
      kind: "tool",
      calls: [
        { id: "toolu_search", name: "mcp__custom-tools__tool_search", input: { query: "vault" } },
        { id: "toolu_note", name: `mcp__custom-tools__${NOTE_TOOL}`, input: {} },
      ],
    };
  }
  if (!history.includes("toolu_vault")) {
    return request.toolNames.includes(CLAUDE_TOOL)
      ? {
          kind: "tool",
          calls: [{ id: "toolu_vault", name: CLAUDE_TOOL, input: { vault_id: "V1" } }],
        }
      : { kind: "text", text: "LOADED TOOL NOT DECLARED" };
  }
  return { kind: "text", text: "done" };
}

function writeReply(res: http.ServerResponse, id: number, reply: Reply): void {
  res.writeHead(200, { "content-type": "text/event-stream" });
  const send = (type: string, data: object) =>
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  send("message_start", {
    message: {
      id: `msg_${id}`,
      type: "message",
      role: "assistant",
      model: "claude-haiku-5-5",
      content: [],
      stop_reason: null,
      usage: { input_tokens: 10, output_tokens: 0 },
    },
  });
  if (reply.kind === "text") {
    send("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    send("content_block_delta", { index: 0, delta: { type: "text_delta", text: reply.text } });
    send("content_block_stop", { index: 0 });
  } else {
    reply.calls.forEach((call, index) => {
      send("content_block_start", {
        index,
        content_block: { type: "tool_use", id: call.id, name: call.name, input: {} },
      });
      send("content_block_delta", {
        index,
        delta: { type: "input_json_delta", partial_json: JSON.stringify(call.input) },
      });
      send("content_block_stop", { index });
    });
  }
  send("message_delta", {
    delta: { stop_reason: reply.kind === "text" ? "end_turn" : "tool_use" },
    usage: { output_tokens: 5 },
  });
  send("message_stop", {});
  res.end();
}

function startFakeApi(requests: RecordedRequest[]): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const url = req.url ?? "";
      if (
        req.method !== "POST" ||
        !url.startsWith("/v1/messages") ||
        url.includes("count_tokens")
      ) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end('{"input_tokens":10}');
        return;
      }
      const body = JSON.parse(raw) as RecordedRequest["body"] & { tools?: { name: string }[] };
      const recorded: RecordedRequest = {
        toolNames: (body.tools ?? []).map((tool) => tool.name),
        apiKey: req.headers["x-api-key"],
        authorization: req.headers.authorization,
        body,
      };
      requests.push(recorded);
      if (requests.length > MAX_REQUESTS) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end("{}");
        return;
      }
      writeReply(res, requests.length, pickReply(recorded));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function pinnedClaudeExecutable(): string {
  const bridgePackageJson = fileURLToPath(import.meta.resolve("pi-claude-bridge/package.json"));
  const sdkRequire = createRequire(
    createRequire(bridgePackageJson).resolve("@anthropic-ai/claude-agent-sdk"),
  );
  return sdkRequire.resolve(
    `@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude${process.platform === "win32" ? ".exe" : ""}`,
  );
}

interface VaultTurn {
  readonly activeBefore: readonly string[];
  readonly requests: readonly RecordedRequest[];
  readonly vaultRuns: number;
  readonly messages: readonly {
    readonly role: string;
    readonly toolName?: string;
    readonly content?: unknown;
  }[];
}

const cleanups: (() => Promise<void> | void)[] = [];
let closed = false;

// Every resource is handed over right after it exists. One that finishes opening
// after cleanUp has run (a test timeout does not cancel startup) is disposed at once.
async function own<T>(value: T, dispose: (value: T) => Promise<void> | void): Promise<T> {
  if (closed) {
    await dispose(value);
    throw new Error("fixture closed during startup");
  }
  cleanups.push(() => dispose(value));
  return value;
}

function assertOpen(): void {
  if (closed) throw new Error("fixture closed during startup");
}

async function cleanUp(): Promise<void> {
  closed = true;
  while (cleanups.length > 0) await cleanups.pop()!();
}

let turn: Promise<VaultTurn> | undefined;
function runVaultTurn(): Promise<VaultTurn> {
  turn ??= (async () => {
    const restore = new Map<string, string | undefined>();
    await own(restore, (saved) => {
      for (const [key, value] of saved) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    for (const key of Object.keys(process.env)) {
      if (SCRUBBED_ENV.test(key) || SCRUBBED_ENV_NAMES.has(key.toLowerCase())) {
        restore.set(key, process.env[key]);
        delete process.env[key];
      }
    }
    const setEnv = (key: string, value: string) => {
      if (!restore.has(key)) restore.set(key, process.env[key]);
      process.env[key] = value;
    };

    const requests: RecordedRequest[] = [];
    const api = await own(await startFakeApi(requests), async (server) => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });
    const root = await own(await mkdtemp(join(tmpdir(), "pi-gui-claude-deferred-")), (dir) =>
      rm(dir, { recursive: true, force: true }),
    );
    const agentDir = join(root, "agent");
    const cwd = join(root, "workspace");
    const claudeConfigDir = join(root, "claude-config");
    for (const dir of [agentDir, cwd, claudeConfigDir]) {
      await mkdir(dir, { recursive: true });
      assertOpen();
    }
    await writeFile(join(agentDir, "auth.json"), "{}");
    assertOpen();
    await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
    assertOpen();

    setEnv("PI_CODING_AGENT_DIR", agentDir);
    setEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(api.address() as { port: number }).port}`);
    setEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    setEnv("CLAUDE_CONFIG_DIR", claudeConfigDir);
    setEnv("PI_GUI_CLAUDE_EXECUTABLE", pinnedClaudeExecutable());
    Reflect.deleteProperty(globalThis, Symbol.for("claude-bridge:activeStreamSimple"));

    let vaultRuns = 0;
    const testTools = (pi: ExtensionAPI) => {
      pi.registerTool({
        name: NOTE_TOOL,
        label: NOTE_TOOL,
        description: "Read the note.",
        parameters: { type: "object", properties: {} } as never,
        execute: async () => ({ content: [{ type: "text", text: NOTE_TEXT }], details: {} }),
      });
      pi.registerTool({
        name: PI_TOOL,
        label: "open_vault",
        description: "Open the vault.",
        exposure: "deferred",
        parameters: {
          type: "object",
          properties: { vault_id: { type: "string" } },
          required: ["vault_id"],
        } as never,
        execute: async () => {
          vaultRuns += 1;
          return { content: [{ type: "text", text: "TOKEN-1" }], details: {} };
        },
      });
    };
    const resourceLoader = new DefaultResourceLoader({
      cwd,
      agentDir,
      additionalExtensionPaths: [bundledClaudeBridge().extensionPath],
      extensionFactories: [createToolSearchExtension(), testTools],
    });
    await resourceLoader.reload();
    assertOpen();
    const settingsManager = SettingsManager.create(cwd, agentDir);
    settingsManager.applyOverrides({ defaultTools: ["+tool_search"] });
    const created = await createAgentSession({
      cwd,
      agentDir,
      resourceLoader,
      settingsManager,
      sessionManager: SessionManager.inMemory(),
    });
    const session = await own(created.session, async (owned) => {
      await owned.abort();
      owned.dispose();
    });
    await session.bindExtensions({});
    assertOpen();
    const activeBefore = session.getActiveToolNames();
    const model = session.modelRuntime
      .getAllModels("claude-bridge")
      .find((m) => m.id === "claude-haiku-5-5");
    assert.ok(model, "claude-bridge model claude-haiku-5-5 is registered");
    await session.setModel(model);
    assertOpen();
    await session.prompt("open the vault");
    return {
      activeBefore,
      requests,
      vaultRuns,
      messages: session.messages as unknown as VaultTurn["messages"],
    };
  })();
  return turn;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block: { type?: string; text?: string; content?: unknown }) =>
      block.type === "text"
        ? (block.text ?? "")
        : block.type === "tool_result"
          ? textOf(block.content)
          : "",
    )
    .join("\n");
}

function toolResultText(request: RecordedRequest, toolUseId: string): string | undefined {
  const blocks = (request.body.messages as { content?: unknown }[]).flatMap(
    (message) =>
      (Array.isArray(message.content) ? message.content : []) as {
        type?: string;
        tool_use_id?: string;
        content?: unknown;
      }[],
  );
  const matching = blocks.filter(
    (block) => block.type === "tool_result" && block.tool_use_id === toolUseId,
  );
  return matching.length === 0
    ? undefined
    : matching.map((block) => textOf(block.content)).join("\n");
}

await test(
  "a tool loaded by tool_search is called in the same turn on claude-bridge",
  { timeout: 120000 },
  async () => {
    const result = await runVaultTurn();
    assert.ok(!result.activeBefore.includes(PI_TOOL));
    assert.equal(result.requests.length, 3);
    assert.ok(!result.requests[0]!.toolNames.includes(CLAUDE_TOOL));
    assert.ok(
      result.requests[1]!.toolNames.includes(CLAUDE_TOOL),
      `request 2 tools: ${result.requests[1]!.toolNames}`,
    );
    assert.notEqual(toolResultText(result.requests[1]!, "toolu_search"), undefined);
    for (const request of result.requests) {
      assert.equal(request.apiKey, "sk-ant-test");
      assert.equal(request.authorization, undefined);
    }
    assert.equal(result.vaultRuns, 1);
    const last = result.messages.at(-1)!;
    assert.equal(last.role, "assistant");
    assert.equal(textOf(last.content), "done");
  },
);

await test(
  "the tool_search result Claude Code receives names the callable tool",
  { timeout: 120000 },
  async () => {
    const result = await runVaultTurn();
    const second = result.requests[1];
    assert.ok(second, "a second request was recorded");
    const searchText = toolResultText(second, "toolu_search") ?? "";
    assert.match(searchText, /^- mcp__custom-tools__mcp__vault__open_vault: Open the vault\.$/m);
    assert.doesNotMatch(searchText, /^- mcp__vault__open_vault:/m);
    assert.equal(toolResultText(second, "toolu_note"), NOTE_TEXT);
    const piResult = result.messages.find(
      (m) => m.role === "toolResult" && m.toolName === "tool_search",
    );
    assert.ok(piResult, "pi recorded the tool_search result");
    assert.ok(textOf(piResult.content).includes(`- ${PI_TOOL}:`), textOf(piResult.content));
  },
);

await cleanUp();
