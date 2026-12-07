import { createRequire } from "node:module";
import { basename, dirname, join, sep } from "node:path";
import type { McpServerConfig } from "@earendil-works/pi-coding-agent";
import type { SharedMcpScope } from "@pi-gui/pi-sdk-driver";

/** An MCP server pi-gui adds to every thread without an `mcp.json` entry. */
export interface BundledMcpServer {
  readonly name: string;
  readonly config: McpServerConfig;
  /** How many copies of a local server run (see the MCP hub); remote servers have none. */
  readonly scope?: SharedMcpScope;
}

export interface BundledMcpServerOptions {
  /** The environment the app started with; test mode replaces the list (see below). */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** The app's own executable, which runs local servers as Node (`ELECTRON_RUN_AS_NODE=1`). */
  readonly execPath: string;
  /** The `chrome-devtools-mcp` server file shipped with the app. */
  readonly chromeDevtoolsBin: string;
}

const CHROME_DEVTOOLS_BIN = join("out", "Default", "gen", "src", "bin", "chrome-devtools-mcp.js");

/**
 * The servers pi-gui ships. Their tools are found with `tool_search` (`deferred`), so they are not
 * declared in every thread. When `PI_APP_TEST_MODE` is set the list is empty, unless the test sets
 * `PI_APP_TEST_BUNDLED_MCP_SERVERS` to a JSON object of name -> config, where `true` takes the real
 * entry of that name. A local test server may set `scope`.
 */
export function bundledMcpServers(options: BundledMcpServerOptions): BundledMcpServer[] {
  const real = realServers(options);
  if (!options.env.PI_APP_TEST_MODE) return real;
  const raw = options.env.PI_APP_TEST_BUNDLED_MCP_SERVERS;
  if (!raw) return [];
  const parsed = JSON.parse(raw) as Record<
    string,
    true | (McpServerConfig & { readonly scope?: SharedMcpScope })
  >;
  return Object.entries(parsed).flatMap(([name, definition]): BundledMcpServer[] => {
    if (definition !== true) {
      // A local test server that names no scope gets the one that never shares state.
      const { scope = "thread", ...config } = definition;
      return [
        {
          name,
          config: { exposure: "deferred", ...config },
          ...("command" in config ? { scope } : {}),
        },
      ];
    }
    const entry = real.find((server) => server.name === name);
    if (!entry) throw new Error(`No bundled MCP server named "${name}"`);
    return [entry];
  });
}

function realServers(options: BundledMcpServerOptions): BundledMcpServer[] {
  return [
    {
      name: "vercel",
      config: {
        url: "https://mcp.vercel.com",
        // Vercel's resource metadata lists only `openid`, which gets no refresh token, so the
        // sign-in would end after an hour.
        oauth: { scope: "openid offline_access" },
        exposure: "deferred",
        description: "Vercel: projects, deployments, logs, domains and environment variables.",
      },
    },
    {
      name: "cloudflare",
      config: {
        url: "https://mcp.cloudflare.com/mcp",
        exposure: "deferred",
        description:
          "Cloudflare: the Cloudflare API (Workers, DNS, R2, KV, D1 and the rest of the account).",
      },
    },
    {
      name: "openrouter",
      config: {
        url: "https://mcp.openrouter.ai/mcp",
        exposure: "deferred",
        description:
          "OpenRouter: model list, prices, credit balance, rankings, docs search and test messages.",
      },
    },
    {
      name: "chrome-devtools",
      // One chrome-devtools-mcp process cannot keep clients apart: it has one selected page.
      scope: "thread",
      config: {
        command: options.execPath,
        args: [
          options.chromeDevtoolsBin,
          // A throwaway profile in a Chrome without a window, and nothing sent to Google.
          "--headless",
          "--isolated",
          "--no-usage-statistics",
          "--no-performance-crux",
        ],
        // The server is pinned inside the app, so it has no use for npm's latest version, which
        // it would otherwise look up once a day in a detached child process.
        env: { ELECTRON_RUN_AS_NODE: "1", CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS: "1" },
        exposure: "deferred",
        description:
          "Chrome DevTools: opens web pages in a headless Chrome to read, click, screenshot, debug and profile them.",
      },
    },
  ];
}

/** What Settings shows a bundled server connects to: its URL, or the program it runs. */
export function bundledMcpServerTarget(server: BundledMcpServer): string {
  const { config } = server;
  if ("url" in config) return config.url;
  // Local servers run with the app's own executable; the server file names what runs.
  const [file, ...args] = config.args ?? [];
  return [file ? basename(file, ".js") : config.command, ...args].join(" ");
}

/** pi treats server names that differ only in "-" and "_" as one (its tool namespace). */
export function mcpNamespace(name: string): string {
  return name.replace(/-/g, "_");
}

/**
 * The `chrome-devtools-mcp` server file. A child process runs it from disk, so a packaged app uses
 * the copy unpacked beside `app.asar`.
 */
export function resolveChromeDevtoolsMcpBin(options: {
  readonly isPackaged: boolean;
  readonly resolvePackageJson?: () => string;
}): string {
  const packageJson =
    options.resolvePackageJson?.() ??
    createRequire(__filename).resolve("chrome-devtools-mcp/package.json");
  const packageDir = dirname(packageJson);
  const onDisk = options.isPackaged
    ? packageDir.replace(`${sep}app.asar${sep}`, `${sep}app.asar.unpacked${sep}`)
    : packageDir;
  return join(onDisk, CHROME_DEVTOOLS_BIN);
}
