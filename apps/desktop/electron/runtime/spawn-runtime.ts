import { utilityProcess } from "electron";
import type { RuntimeProcessHandle } from "@pi-gui/pi-sdk-driver/process";
import { section } from "../diagnostics/lag-probe-active";
import { PROCESS_ROLE_ENV, RUNTIME_CONFIG_ENV, type RuntimeStaticConfig } from "./runtime-config";

/** Forwards a stream to the app's own output, one marked line at a time. */
function forwardLines(
  stream: NodeJS.ReadableStream | null | undefined,
  label: string,
  write: (line: string) => void,
): void {
  if (!stream) return;
  let pending = "";
  stream.setEncoding?.("utf8");
  stream.on("data", (chunk: string | Buffer) => {
    pending += chunk.toString();
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) write(`[pi-runtime ${label}] ${line}`);
  });
  stream.on("end", () => {
    if (pending) write(`[pi-runtime ${label}] ${pending}`);
  });
}

/** Starts runtime processes as Electron utility processes running the runtime bundle. */
export function createRuntimeSpawner(options: {
  readonly entryPath: string;
  readonly baseConfig: Omit<RuntimeStaticConfig, "kind" | "label">;
}): (spec: { kind: "family" | "workspace"; label: string }) => RuntimeProcessHandle {
  return ({ kind, label }) => {
    const config: RuntimeStaticConfig = { ...options.baseConfig, kind, label };
    const child = utilityProcess.fork(options.entryPath, [], {
      serviceName: `pi runtime (${kind})`,
      stdio: "pipe",
      env: {
        ...process.env,
        [PROCESS_ROLE_ENV]: "runtime",
        [RUNTIME_CONFIG_ENV]: JSON.stringify(config),
      },
    });
    forwardLines(child.stdout, label, (line) => console.log(line));
    forwardLines(child.stderr, label, (line) => console.error(line));
    return {
      get pid() {
        return child.pid;
      },
      postMessage: (message) => child.postMessage(message),
      onMessage: (handler) => {
        child.on("message", (message) =>
          section(`runtime.receive:${(message as { kind?: string })?.kind ?? "unknown"}`, () =>
            handler(message),
          ),
        );
      },
      onExit: (handler) => {
        child.on("exit", (code) => handler({ code, signal: null }));
      },
      kill: (signal = "SIGKILL") => {
        // SIGKILL does not depend on the process's own signal handling, which pi installs.
        if (child.pid !== undefined) {
          try {
            process.kill(child.pid, signal);
            return;
          } catch {
            // Already gone.
          }
        }
        child.kill();
      },
    };
  };
}
