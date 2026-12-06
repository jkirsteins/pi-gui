import type { McpCliResult, RunMcpCliOptions } from "@pi-gui/pi-sdk-driver";

/** Runs the bundled pi's `mcp` subcommand as a terminal user would, outside the app. */
export async function runPiMcp(
  args: readonly string[],
  options: RunMcpCliOptions,
): Promise<McpCliResult> {
  // pi's package is ESM-only, so the driver loads through a real dynamic import.
  const { runMcpCli } = await import("@pi-gui/pi-sdk-driver");
  return runMcpCli(args, options);
}
