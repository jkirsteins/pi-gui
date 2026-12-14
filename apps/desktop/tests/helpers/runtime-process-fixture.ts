import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * A project extension for the runtime-process specs. Its tools report the process they run in,
 * block or crash it on demand, and its desktop view reports its backend's process. Files in
 * the fixture folder (`RT_FIXTURE_DIR`) are the test's controls and records.
 */
export async function installRuntimeFixtureExtension(
  workspacePath: string,
  extensionUiModule: string,
  scriptedBaseUrl: string,
): Promise<void> {
  const directory = join(workspacePath, ".pi", "extensions", "runtime-fixture");
  await mkdir(join(directory, "dist"), { recursive: true });
  await writeFile(
    join(directory, "index.ts"),
    `import { appendFileSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { registerDesktopView } from ${JSON.stringify(extensionUiModule)};

const dir = process.env.RT_FIXTURE_DIR;
const record = (file, line) => dir && appendFileSync(join(dir, file), line + "\\n");
const text = (value) => ({ content: [{ type: "text", text: value }], details: {} });

export default function fixture(pi) {
  record("loads.log", "load " + process.pid);
  const instanceId = randomUUID();
  pi.on("session_start", () => {
    if (dir && existsSync(join(dir, "crash"))) {
      record("crashes.log", "crash " + process.pid);
      process.abort();
    }
  });
  pi.on("session_shutdown", () => record("shutdowns.log", "shutdown " + process.pid));
  const tool = (name, properties, run) =>
    pi.registerTool({
      name,
      label: name,
      description: "Runtime fixture tool " + name,
      parameters: { type: "object", properties, required: [] },
      execute: async (_id, params, _signal, _update, ctx) => run(params ?? {}, ctx),
    });
  tool("report_pid", {}, (_params, ctx) => {
    record("tool-pids.log", "tool " + process.pid + " " + ctx.sessionManager.getSessionId());
    return text("pid:" + process.pid);
  });
  tool("spin_until_released", { gate: { type: "string" } }, ({ gate }) => {
    while (existsSync(gate)) { /* busy */ }
    return text("released");
  });
  tool("crash_runtime", {}, () => {
    record("crashes.log", "crash " + process.pid);
    process.abort();
  });
  // Records that it runs, then aborts the process once the file named go exists, without blocking.
  tool("crash_on_signal", { started: { type: "string" }, go: { type: "string" } }, async ({ started, go }) => {
    appendFileSync(started, "started\\n");
    while (!existsSync(go)) await new Promise((resolve) => setTimeout(resolve, 20));
    process.abort();
  });
  // Waits without blocking until go exists, then blocks the process while gate exists.
  tool("spin_on_signal", { go: { type: "string" }, gate: { type: "string" } }, async ({ go, gate }) => {
    while (!existsSync(go)) await new Promise((resolve) => setTimeout(resolve, 20));
    while (existsSync(gate)) { /* busy */ }
    return text("released");
  });
  // While the file hold-runtime exists, this process's event loop is blocked, so main's calls wait.
  tool("pick_color", {}, async (_params, ctx) => {
    const hold = dir && join(dir, "hold-runtime");
    const timer = setInterval(() => {
      if (!hold || !existsSync(hold)) return;
      record("holds.log", "hold " + process.pid);
      while (existsSync(hold)) { /* busy */ }
    }, 20);
    try {
      const answer = await ctx.ui.select("Pick a color", ["red", "blue"]);
      return text(String(answer));
    } finally {
      clearInterval(timer);
    }
  });
  tool("set_env", { name: { type: "string" }, value: { type: "string" } }, ({ name, value }) => {
    process.env[name] = value;
    return text("set");
  });
  tool("read_env", { name: { type: "string" } }, ({ name }) => text("value:" + (process.env[name ?? "RT_PROBE"] ?? "")));
  tool("report_path", {}, () => text("PATH:" + (process.env.PATH ?? "")));
  tool("log_marker", { marker: { type: "string" } }, ({ marker }) => {
    console.log(marker);
    return text("logged");
  });
  tool("mute_notifications", {}, (_params, ctx) => {
    pi.events.emit("pi-gui:notifications-muted", { sessionId: ctx.sessionManager.getSessionId() });
    return text("muted");
  });
  pi.registerCommand("record-run", {
    description: "Records each run",
    handler: async () => record("command-runs.log", "run " + process.pid),
  });
  pi.registerProvider("rt-fixture-provider", {
    baseUrl: ${JSON.stringify(scriptedBaseUrl)},
    apiKey: "unused",
    api: "openai-completions",
    models: [{
      id: "rt-fixture-model", name: "Runtime fixture model", reasoning: false,
      input: ["text"], contextWindow: 128000, maxTokens: 4096,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    }],
  });
  registerDesktopView(pi, {
    id: "runtime-view", title: "Runtime view", source: import.meta.url,
    frontend: new URL("./dist/desktop.js", import.meta.url),
    backend: () => ({
      id: "runtime-fixture.backend",
      setup(env) {
        env.provide({ id: "runtime-fixture.info", local: false }, {
          async info() { return { pid: process.pid, instanceId }; },
        });
      },
    }),
  });
}
`,
  );
  await writeFile(
    join(directory, "dist", "desktop.js"),
    `export async function mount(root, host) {
  root.innerHTML = '<output id="info"></output><button id="draft">Prepare draft</button>';
  const Info = { id: 'runtime-fixture.info', local: false };
  const context = { abortSignal: host.signal, value() { return undefined; }, toString() { return 'runtime fixture'; } };
  const binding = host.services.open({ services: [Info], assertAccess: () => host.signal.throwIfAborted(), onError: error => { root.dataset.error = error.message; } });
  const service = binding.use(Info);
  await binding.ready(context);
  const info = await service.info(context);
  root.querySelector('#info').textContent = 'pid:' + info.pid + ' instance:' + info.instanceId;
  root.querySelector('#draft').onclick = () => host.actions.prepareTaskDraft({
    title: 'Runtime draft', prompt: 'pid ' + info.pid
  }).catch(error => { root.dataset.error = error.message; });
  return () => {};
}
`,
  );
}
