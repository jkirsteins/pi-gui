import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  bundledMcpServers,
  resolveChromeDevtoolsMcpBin,
} from "../../electron/mcp/bundled-mcp-servers";

const execPath = "/Applications/pi-gui.app/Contents/MacOS/pi-gui";
const bin = "/app/node_modules/chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js";

/** The server file the installed `chrome-devtools-mcp` package declares as its `chrome-devtools-mcp` bin. */
function shippedChromeDevtoolsBin(): string {
  const packageJson = createRequire(__filename).resolve("chrome-devtools-mcp/package.json");
  const manifest = JSON.parse(readFileSync(packageJson, "utf8")) as {
    readonly bin: Record<string, string>;
  };
  const declared = manifest.bin["chrome-devtools-mcp"];
  if (!declared) throw new Error("chrome-devtools-mcp declares no chrome-devtools-mcp bin");
  return join(dirname(packageJson), declared);
}

test("the bundled list names the four servers", () => {
  // Built as the app builds it, with the server file the app ships.
  const servers = bundledMcpServers({
    env: {},
    execPath,
    chromeDevtoolsBin: resolveChromeDevtoolsMcpBin({ isPackaged: false }),
  });
  expect(servers.map((server) => server.name)).toEqual([
    "vercel",
    "cloudflare",
    "openrouter",
    "chrome-devtools",
  ]);
  const byName = new Map(servers.map((server) => [server.name, server.config]));
  expect(byName.get("vercel")).toMatchObject({
    url: "https://mcp.vercel.com",
    oauth: { scope: "openid offline_access" },
  });
  expect(byName.get("cloudflare")).toMatchObject({ url: "https://mcp.cloudflare.com/mcp" });
  expect(byName.get("openrouter")).toMatchObject({ url: "https://mcp.openrouter.ai/mcp" });
  for (const server of servers) {
    expect(server.config.exposure, server.name).toBe("deferred");
    expect(server.config.description, server.name).toBeTruthy();
  }

  expect(servers.map((server) => server.scope)).toEqual([
    undefined,
    undefined,
    undefined,
    "thread",
  ]);

  const chrome = byName.get("chrome-devtools");
  expect(chrome).toMatchObject({
    command: execPath,
    env: { ELECTRON_RUN_AS_NODE: "1", CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS: "1" },
  });
  const args = chrome && "args" in chrome ? (chrome.args ?? []) : [];
  expect(args[0]).toBe(shippedChromeDevtoolsBin());
  expect(existsSync(args[0] ?? ""), `${args[0]} exists`).toBe(true);
  expect(args).toEqual(
    expect.arrayContaining(["--headless", "--isolated", "--no-usage-statistics"]),
  );
});

test("the chrome devtools server file ships with the app", () => {
  const unpacked = resolveChromeDevtoolsMcpBin({ isPackaged: false });
  expect(unpacked).toMatch(
    /chrome-devtools-mcp[\\/]out[\\/]Default[\\/]gen[\\/]src[\\/]bin[\\/]chrome-devtools-mcp\.js$/,
  );
  expect(existsSync(unpacked)).toBe(true);
  const packaged = resolveChromeDevtoolsMcpBin({
    isPackaged: true,
    resolvePackageJson: () =>
      "/Applications/pi-gui.app/Contents/Resources/app.asar/node_modules/chrome-devtools-mcp/package.json",
  });
  expect(packaged).toBe(
    "/Applications/pi-gui.app/Contents/Resources/app.asar.unpacked/node_modules/chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js",
  );
});

test("test mode replaces the list with the test's servers", () => {
  const options = { execPath, chromeDevtoolsBin: bin };
  expect(bundledMcpServers({ ...options, env: { PI_APP_TEST_MODE: "background" } })).toEqual([]);
  const servers = bundledMcpServers({
    ...options,
    env: {
      PI_APP_TEST_MODE: "background",
      PI_APP_TEST_BUNDLED_MCP_SERVERS: JSON.stringify({
        local: { url: "http://127.0.0.1:1/mcp" },
        "chrome-devtools": true,
        projectwide: { command: "node", scope: "project" },
        unscoped: { command: "node" },
      }),
    },
  });
  expect(servers.map((server) => server.name)).toEqual([
    "local",
    "chrome-devtools",
    "projectwide",
    "unscoped",
  ]);
  expect(servers.map((server) => server.scope)).toEqual([undefined, "thread", "project", "thread"]);
  expect(servers[2]?.config).not.toHaveProperty("scope");
  expect(servers[0]?.config).toMatchObject({ url: "http://127.0.0.1:1/mcp", exposure: "deferred" });
  expect(servers[1]?.config).toMatchObject({ command: execPath });
});
