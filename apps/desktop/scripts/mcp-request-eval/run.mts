// Asks real models to do small tasks in a thread whose MCP servers need sign-in (`eval:mcp-request`).
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  createAgentSession,
  createCodemodeExtension,
  createMcpExtension,
  createToolSearchExtension,
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import { createMcpAttentionExtension } from "@pi-gui/pi-sdk-driver";
import { bundledMcpServers } from "../../electron/mcp/bundled-mcp-servers.ts";
import { mcpAttentionHint } from "../../electron/mcp/mcp-use.ts";
import { EVAL_TASKS, verdict, type EvalRun, type EvalTask } from "./verdict.ts";

const DEFAULT_MODELS = [
  "claude-bridge/claude-opus-5-6",
  "claude-bridge/claude-sonnet-5-6",
  "openai-codex/gpt-6.2-sol",
];

const PROJECT: Readonly<Record<string, string>> = {
  "README.md":
    "# Shop\n\nA small web shop. Every push to main is deployed to our hosting account.\n",
  "src/math.js": "export function add(a, b) {\n  return a + b;\n}\n",
  "src/llm.js": 'export const baseUrl = "https://openrouter.ai/api/v1";\n',
};

const SERVERS = bundledMcpServers({ env: {}, execPath: "", chromeDevtoolsBin: "" }).filter(
  (server) => server.name === "vercel" || server.name === "openrouter",
);

async function runTask(model: string, task: EvalTask, run: number, root: string): Promise<EvalRun> {
  const requests: string[] = [];
  const started = Date.now();
  let error: string | undefined;
  try {
    const cwd = join(await mkdtemp(join(root, "run-")), "shop");
    await mkdir(join(cwd, "src"), { recursive: true });
    for (const [path, text] of Object.entries(PROJECT)) await writeFile(join(cwd, path), text);
    const agentDir = process.env.PI_CODING_AGENT_DIR!;
    const settingsManager = SettingsManager.inMemory({
      codemode: { mode: "on" },
      defaultTools: ["+grep", "+find", "+ls", "+codemode"],
      retry: { enabled: false },
    });
    const attention = createMcpAttentionExtension({
      workspace: { workspaceId: "eval", path: cwd, displayName: "shop" },
      host: {
        hint: async () =>
          mcpAttentionHint(
            SERVERS.map((server) => ({
              name: server.name,
              kind: "needs-auth",
              description: server.config.description,
            })),
          ),
        request: async ({ server }) => {
          requests.push(server);
          // The app's own answer for a skipped server, so no run waits for a person.
          return {
            text: `MCP server "${server}" is not available in this thread: the user skipped it. Continue without it.`,
          };
        },
      },
    });
    const resourceLoader = new DefaultResourceLoader({
      cwd,
      agentDir,
      settingsManager,
      additionalExtensionPaths: model.startsWith("claude-bridge/")
        ? [createRequire(import.meta.url).resolve("pi-claude-bridge/src/index.ts")]
        : [],
      noSkills: true,
      noContextFiles: true,
      extensionFactories: [
        createMcpExtension({}),
        createCodemodeExtension(),
        createToolSearchExtension(),
        attention,
      ],
    });
    await resourceLoader.reload();
    const modelRuntime = await ModelRuntime.create({
      authPath: join(homedir(), ".pi", "agent", "auth.json"),
      modelsPath: null,
    });
    const { session } = await createAgentSession({
      cwd,
      agentDir,
      settingsManager,
      resourceLoader,
      modelRuntime,
      thinkingLevel: "medium",
      excludeTools: ["bash"],
      sessionManager: SessionManager.inMemory(),
    });
    try {
      await session.bindExtensions({});
      const [provider, ...id] = model.split("/");
      const found = modelRuntime.getModel(provider!, id.join("/"));
      if (!found) throw new Error(`No model ${model}`);
      await session.setModel(found);
      let answer = "";
      session.subscribe((event) => {
        if (event.type !== "message_end" || event.message.role !== "assistant") return;
        const { message } = event;
        if (message.stopReason === "error" || message.stopReason === "aborted") {
          error = message.errorMessage ?? message.stopReason;
        }
        answer = message.content
          .flatMap((part) => (part.type === "text" ? part.text : []))
          .join("");
      });
      await session.prompt(task.prompt);
      if (!answer) error ??= "no answer";
    } finally {
      session.dispose();
    }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(JSON.stringify({ model, task: task.id, run, requests, error, seconds }));
  return { model, task: task.id, run, requests, ...(error === undefined ? {} : { error }) };
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: { models: { type: "string" }, tasks: { type: "string" } },
  });
  const models = values.models?.split(",") ?? DEFAULT_MODELS;
  const ids = values.tasks?.split(",");
  const unknown = ids?.filter((id) => !EVAL_TASKS.some((task) => task.id === id)) ?? [];
  if (unknown.length > 0) throw new Error(`Unknown task: ${unknown.join(", ")}`);
  const tasks = ids ? EVAL_TASKS.filter((task) => ids.includes(task.id)) : EVAL_TASKS;

  // Nothing reaches the real servers: each entry points here and gets "sign in first".
  const gate = createServer((_request, response) => {
    response.writeHead(401, { "WWW-Authenticate": "Bearer" });
    response.end();
  });
  await new Promise<void>((resolve) => gate.listen(0, "127.0.0.1", resolve));
  const gateUrl = `http://127.0.0.1:${(gate.address() as AddressInfo).port}/mcp`;
  const root = await mkdtemp(join(tmpdir(), "mcp-request-eval-"));
  try {
    const agentDir = join(root, "agent");
    await mkdir(agentDir);
    await writeFile(
      join(agentDir, "mcp.json"),
      JSON.stringify({
        mcpServers: Object.fromEntries(
          SERVERS.map((server) => [server.name, { ...server.config, url: gateUrl }]),
        ),
      }),
    );
    process.env.PI_CODING_AGENT_DIR = agentDir;
    const results: EvalRun[] = [];
    for (const model of models) {
      for (const task of tasks) {
        results.push(
          ...(await Promise.all(
            Array.from({ length: task.runs }, (_, run) => runTask(model, task, run, root)),
          )),
        );
      }
    }
    const { exitCode, lines } = verdict(models, results, tasks);
    console.log(lines.join("\n"));
    return exitCode;
  } finally {
    gate.closeAllConnections();
    gate.close();
    await rm(root, { recursive: true, force: true });
  }
}

// A command that breaks has not run the tasks, so it never ends as a pass or a miss.
process.exit(
  await main().catch((error: unknown) => {
    console.error(error);
    return 2;
  }),
);
