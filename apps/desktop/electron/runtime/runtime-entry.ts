import {
  PiSdkDriver,
  type BundledMcpServers,
  type McpServerRequestAnswer,
  type McpUseAnswer,
  type SharedMcpServerAddress,
  createRemoteCatalogStorage,
  createRuntimeViewHost,
  electronParentPort,
  nodeParentPort,
  startRuntimeHost,
  type RuntimePort,
} from "@pi-gui/pi-sdk-driver";
import { buildRuntimeBuiltins } from "./runtime-builtins";
import { endTrackedChildGroups, trackChildProcessGroups } from "./child-tracking";
import { RUNTIME_CONFIG_ENV, type RuntimeStaticConfig } from "./runtime-config";
import { waitForStartGate } from "./start-gate";

function parentPort(): RuntimePort {
  const electronPort = (
    process as NodeJS.Process & { parentPort?: Parameters<typeof electronParentPort>[0] }
  ).parentPort;
  return electronPort ? electronParentPort(electronPort) : nodeParentPort(process);
}

let runtimeViews: ReturnType<typeof createRuntimeViewHost> | undefined;

// Children started before the host can talk to main are reported once it can.
let notifyMain: ((method: string, params: unknown[]) => void) | undefined;
const unreported: [string, unknown[]][] = [];
const reportChild = (method: string, params: unknown[]): void => {
  if (notifyMain) notifyMain(method, params);
  else unreported.push([method, params]);
};
trackChildProcessGroups((pgid) => reportChild("runtime.childStarted", [pgid]));

const rawConfig = process.env[RUNTIME_CONFIG_ENV];
if (!rawConfig) throw new Error(`${RUNTIME_CONFIG_ENV} is not set`);
const config = JSON.parse(rawConfig) as RuntimeStaticConfig;

startRuntimeHost({
  port: parentPort(),
  beforeReady: () => waitForStartGate({ env: process.env, testMode: config.testMode }),
  onShutdown: () => {
    endTrackedChildGroups();
    process.exit(0);
  },
  buildDriver: (services) => {
    notifyMain = (method, params) => services.notifyMain(method, params);
    for (const [method, params] of unreported.splice(0)) notifyMain(method, params);
    const views = createRuntimeViewHost(services);
    runtimeViews = views;
    return new PiSdkDriver({
      ...(config.agentDir ? { agentDir: config.agentDir } : {}),
      catalogStorage: createRemoteCatalogStorage((method, params) =>
        services.callMain(method, params),
      ),
      additionalSkillPaths: [...config.additionalSkillPaths],
      turnCaptureTimeoutMs: config.turnCaptureTimeoutMs,
      builtinExtensions: buildRuntimeBuiltins(config, services),
      isBuiltinExtensionEnabled: services.config.isBuiltinEnabled,
      providerApiKey: services.config.providerApiKey,
      claudeCodeReady: services.config.claudeCodeReady,
      bundledMcpServers: () => services.config.bundledMcpServers() as ReturnType<BundledMcpServers>,
      extensionFlagValuesForSession: (ref) => services.config.extensionFlagValuesFor(ref),
      // Shared MCP servers run in main's hub; main gives their addresses and refuses the rest.
      mcpAttention: {
        wait: (request, signal) =>
          services.callMain("mcpUse.wait", [request], { signal }) as Promise<McpUseAnswer>,
        hint: (sessionRef) =>
          services.callMain("mcpUse.hint", [sessionRef]) as Promise<string | undefined>,
        request: (request, signal) =>
          services.callMain("mcpUse.request", [request], {
            signal,
          }) as Promise<McpServerRequestAnswer>,
      },
      sharedMcpServer: (request) =>
        services.callMain("mcpHub.server", [request]) as Promise<SharedMcpServerAddress>,
      onSharedMcpServersLost: services.config.onSharedMcpServersLost,
      desktopExtensions: views.observer,
      openUrl: (url) => services.notifyMain("openUrl", [url]),
      queuedStartGate: {
        acquire: async (request, signal) => {
          await services.callMain("turnGate.acquire", [request], { signal });
        },
        release: (sessionRef, messageId) =>
          services.notifyMain("turnGate.release", [sessionRef, messageId]),
      },
      onSlowEndOfRunStep: (step) => services.notifyMain("endOfRun.slowStep", [step]),
      onTurnCaptureBoundary: async (boundary, signal) => {
        await services.callMain("turnCapture.boundary", [boundary], { signal });
      },
    });
  },
  extraHandlers: () => runtimeViews?.handlers ?? {},
});
