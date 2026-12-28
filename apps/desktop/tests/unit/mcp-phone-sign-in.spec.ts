import { spawn } from "node:child_process";
import { mkdtemp, readlink, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { inspect } from "node:util";
import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";
import {
  McpStatusOwner,
  type McpSignInResult,
  type McpStatusHost,
} from "../../electron/mcp/mcp-status-owner";
import { deliverRedirect, phoneSignInLink } from "../../electron/mcp/phone-sign-in";
import { startOAuthMcpServer } from "../helpers/oauth-mcp-server";
import { createStubBrowser } from "../helpers/stub-browser";

// The desktop Playwright harness uses CommonJS; pi's MCP runtime is ESM-only.
const jiti = createJiti(__filename);
let driver: typeof import("@pi-gui/pi-sdk-driver");
test.beforeAll(async () => {
  driver = await jiti.import<typeof import("@pi-gui/pi-sdk-driver")>("@pi-gui/pi-sdk-driver");
});

type Run = Awaited<ReturnType<McpStatusHost["runMcp"]>>;
type RunOptions = Parameters<McpStatusHost["runMcp"]>[2];

const WORKS_ONLY_ON_THE_MAC = "This server's sign-in works only on the Mac.";
const NOT_RUNNING = "This sign-in is no longer running. Try again.";
const UNEXPECTED = "The sign-in page returned an unexpected address. Try again.";
const NOT_FINISHED = "The Mac could not finish the sign-in. Try again.";

interface PendingRun {
  readonly args: readonly string[];
  readonly options: RunOptions;
  readonly finish: (result?: Partial<Run>) => void;
}

/** A host whose `pi mcp` runs end only when the test says so, even once aborted. */
function fakeHost(extra: Partial<McpStatusHost> = {}) {
  const runs: PendingRun[] = [];
  const host: McpStatusHost = {
    runMcp: (_workspaceId, args, options) =>
      new Promise<Run>((resolve) => {
        runs.push({
          args,
          options,
          finish: (result) => resolve({ stdout: "", stderr: "", exitCode: 0, ...result }),
        });
      }),
    hasEnabledServers: () => true,
    oauthServers: () => [{ name: "srv", scope: "global" as const }],
    publish: () => undefined,
    now: () => 1_000,
    ...extra,
  };
  return { host, runs };
}

const NEEDS_SIGN_IN = JSON.stringify({
  servers: [{ name: "srv", scope: "global", state: "needs-auth", tools: [] }],
  errors: [],
});

/** An owner that has read one server, "srv", which needs a sign-in. */
async function ownerWithServer() {
  const { host, runs } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 30_000 });
  const read = owner.refresh("w", "folder-shown");
  await expect.poll(() => runs.length).toBe(1);
  runs[0]!.finish({ stdout: NEEDS_SIGN_IN });
  await read;
  runs.length = 0;
  return { owner, runs };
}

const signInOutput = (link: string) => `Sign in to MCP server "srv" in your browser:\n${link}\n`;

function link(redirect: string, state = "s1"): string {
  const url = new URL("https://auth.example/authorize");
  url.searchParams.set("redirect_uri", redirect);
  url.searchParams.set("state", state);
  return url.href;
}

/** A server on 127.0.0.1 that records each request and answers with `respond`. */
async function recordingServer(location?: () => string) {
  const requests: string[] = [];
  const server: Server = createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    if (location) response.writeHead(302, { location: location() });
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: (server.address() as AddressInfo).port,
    requests,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test("a bundled server signs in from the phone without the Mac's browser", async () => {
  const oauth = await startOAuthMcpServer();
  const stub = await createStubBrowser("approve");
  const agentDir = await mkdtemp(join(tmpdir(), "pi-gui-phone-sign-in-"));
  const environment = {
    PATH: process.env.PATH,
    PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR,
  };
  process.env.PATH = stub.env.PATH;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  const server = { name: "srv", config: { url: oauth.url } };
  const results: McpSignInResult[] = [];
  const { host } = fakeHost({
    hasEnabledServers: () => false,
    signInFinished: (result) => results.push(result),
    bundled: {
      servers: () => [{ name: "srv", enabled: true }],
      configuredNames: () => [],
      read: () => driver.readBundledMcpStatus([server], { cwd: agentDir }),
      signIn: (_workspaceId, _name, options) =>
        driver.signInBundledMcpServer(server, {
          cwd: agentDir,
          signal: options.signal,
          onAuthorizationUrl: options.onUrl,
          openBrowser: options.openBrowser,
        }),
      signOut: async () => {
        await driver.signOutBundledMcpServer(server, { cwd: agentDir });
      },
    },
  });
  const owner = new McpStatusOwner(host, { staleAfterMs: 30_000 });
  try {
    await owner.refresh("w", "folder-shown");
    owner.signIn("w", "global", "srv", { onPhone: true });
    await expect.poll(() => owner.get("w").signIns[0]?.url).toBeTruthy();
    const answer = await fetch(owner.get("w").signIns[0]!.url!, { redirect: "manual" });
    await owner.finishSignIn("w", "global", "srv", answer.headers.get("location")!);
    await expect.poll(() => results.length).toBe(1);
    expect(owner.get("w").servers?.[0]?.state).toBe("connected");
    expect(oauth.tokensIssued()).toBe(1);
    expect(await stub.openedUrls()).toEqual([]);

    await owner.signOut("w", "global", "srv");
    owner.signIn("w", "global", "srv");
    await expect.poll(() => results.length).toBe(2);
    expect(results[1]?.connected).toBe(true);
    expect(await stub.openedUrls()).toHaveLength(1);
  } finally {
    owner.dispose();
    process.env.PATH = environment.PATH;
    if (environment.PI_CODING_AGENT_DIR === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = environment.PI_CODING_AGENT_DIR;
    await oauth.close();
    await rm(agentDir, { recursive: true, force: true });
  }
});

test("a phone sign-in takes over from one on the Mac and refuses a link it cannot catch", async () => {
  const { owner, runs } = await ownerWithServer();

  owner.signIn("w", "global", "srv");
  await expect.poll(() => runs.length).toBe(1);
  const mac = runs[0]!;
  expect(mac.options.env).toBeUndefined();

  owner.signIn("w", "global", "srv", { onPhone: true });
  owner.signIn("w", "global", "srv", { onPhone: true });
  expect(mac.options.signal?.aborted).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(runs).toHaveLength(1);
  mac.finish({ exitCode: null });

  await expect.poll(() => runs.filter((run) => run.args[0] === "login").length).toBe(2);
  const phone = runs.filter((run) => run.args[0] === "login")[1]!;
  const [folder] = phone.options.env!.PATH!.split(delimiter);
  expect(await readlink(join(folder!, "open"))).toBe("/usr/bin/true");
  expect(owner.get("w").signIns).toEqual([{ name: "srv", phase: "starting", onPhone: true }]);
  expect(owner.get("w").servers?.[0]?.error).toBeUndefined();

  owner.signIn("w", "global", "srv", { onPhone: true });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(runs.filter((run) => run.args[0] === "login")).toHaveLength(2);
  owner.dispose();

  const unusable = [
    link("https://127.0.0.1:4567/cb"),
    link("http://example.com:4567/cb"),
    link("http://127.0.0.1/cb"),
    link("myapp://callback"),
  ];
  for (const bad of unusable) {
    const next = await ownerWithServer();
    next.owner.signIn("w", "global", "srv", { onPhone: true });
    await expect.poll(() => next.runs.length).toBe(1);
    const login = next.runs[0]!;
    login.options.onStdout?.(signInOutput(bad));
    expect(login.options.signal?.aborted, bad).toBe(true);
    expect(next.owner.get("w").signIns.filter((signIn) => signIn.url)).toEqual([]);
    login.finish({ exitCode: null });
    await expect.poll(() => next.runs.length).toBe(2);
    next.runs[1]!.finish({ stdout: NEEDS_SIGN_IN });
    await expect.poll(() => next.owner.get("w").servers?.[0]?.error).toBe(WORKS_ONLY_ON_THE_MAC);
    expect(next.owner.get("w").signIns).toEqual([]);
    next.owner.dispose();
  }

  // pi prints only http(s) links, so a file: link can reach the owner from a bundled sign-in alone.
  const given: AbortSignal[] = [];
  const { host } = fakeHost({
    hasEnabledServers: () => false,
    bundled: {
      servers: () => [{ name: "srv", enabled: true }],
      configuredNames: () => [],
      read: () =>
        Promise.resolve([{ name: "srv", state: "needs-auth", toolCount: 0, usesOAuth: true }]),
      signIn: (_workspaceId, _name, options) => {
        given.push(options.signal);
        options.onUrl("file:///etc/passwd?redirect_uri=http%3A%2F%2F127.0.0.1%3A4567%2Fcb");
        return Promise.reject(new Error("cancelled"));
      },
      signOut: () => Promise.resolve(),
    },
  });
  const bundled = new McpStatusOwner(host, { staleAfterMs: 30_000 });
  await bundled.refresh("w", "folder-shown");
  bundled.signIn("w", "global", "srv", { onPhone: true });
  await expect.poll(() => bundled.get("w").servers?.[0]?.error).toBe(WORKS_ONLY_ON_THE_MAC);
  expect(given[0]?.aborted).toBe(true);
  bundled.dispose();
});

test("only the running phone sign-in's own redirect is delivered", async () => {
  const other = await recordingServer();
  const target = await recordingServer(() => `http://127.0.0.1:${other.port}/followed`);
  const own = `http://localhost:${target.port}/cb/x`;
  const { owner, runs } = await ownerWithServer();
  const finish = (redirected: string) => owner.finishSignIn("w", "global", "srv", redirected);
  const output: unknown[][] = [];
  const originals = { log: console.log, warn: console.warn, error: console.error };
  console.log =
    console.warn =
    console.error =
      (...args: unknown[]) => {
        output.push(args);
      };
  try {
    await expect(finish(`${own}?code=c1&state=s1`)).rejects.toThrow(NOT_RUNNING);
    owner.signIn("w", "global", "srv");
    await expect.poll(() => runs.length).toBe(1);
    runs[0]!.options.onStdout?.(signInOutput(link(own)));
    await expect(finish(`${own}?code=c1&state=s1`)).rejects.toThrow(NOT_RUNNING);
    owner.signIn("w", "global", "srv", { onPhone: true });
    runs[0]!.finish({ exitCode: null });
    await expect.poll(() => runs.filter((run) => run.args[0] === "login").length).toBe(2);
    runs.filter((run) => run.args[0] === "login")[1]!.options.onStdout?.(signInOutput(link(own)));

    const port = target.port;
    const refused = [
      `http://localhost:${other.port}/cb/x?code=c1&state=s1`,
      `http://localhost:${port}/cb/y?code=c1&state=s1`,
      `https://localhost:${port}/cb/x?code=c1&state=s1`,
      `http://127.0.0.1:${port}/cb/x?code=c1&state=s1`,
      `http://example.com:${port}/cb/x?code=c1&state=s1`,
      `http://someone@localhost:${port}/cb/x?code=c1&state=s1`,
      `${own}?code=c1&state=s2`,
      `${own}?code=c1`,
      `${own}?code=c1&state=s1&state=s1`,
    ];
    for (const redirected of refused) {
      await expect(finish(redirected), redirected).rejects.toThrow(UNEXPECTED);
    }
    expect([...target.requests, ...other.requests]).toEqual([]);
    expect(owner.get("w").signIns).toMatchObject([{ name: "srv", onPhone: true }]);

    await finish(`${own}?code=c1&state=s1`);
    expect(target.requests).toEqual(["GET /cb/x?code=c1&state=s1"]);
    expect(other.requests).toEqual([]);

    await expect(owner.finishSignIn("w", "global", "absent", own)).rejects.toThrow(NOT_RUNNING);
    await target.close();
    const failure = await finish(`${own}?code=c0de-secret&state=s1`).then(
      () => undefined,
      (error: unknown) => error as Error,
    );
    expect(failure?.message).toBe(NOT_FINISHED);
    output.push([failure, failure?.stack, failure?.cause]);
  } finally {
    Object.assign(console, originals);
    owner.dispose();
    await target.close().catch(() => undefined);
    await other.close();
  }
  const text = (arg: unknown) =>
    typeof arg === "string"
      ? arg
      : inspect(arg, { depth: Infinity, showHidden: true, breakLength: Infinity });
  expect(output.map((args) => args.map(text).join(" ")).join("\n")).not.toContain("c0de-secret");
});

test("a cancelled phone sign-in takes no redirect", async () => {
  const target = await recordingServer();
  const own = `http://localhost:${target.port}/cb/x`;
  const { owner, runs } = await ownerWithServer();
  try {
    owner.signIn("w", "global", "srv", { onPhone: true });
    await expect.poll(() => runs.length).toBe(1);
    runs[0]!.options.onStdout?.(signInOutput(link(own)));
    await expect.poll(() => owner.get("w").signIns[0]?.url).toBeTruthy();
    owner.cancelSignIn("w", "srv");
    // pi has not exited yet: the run is not finished.
    await expect(
      owner.finishSignIn("w", "global", "srv", `${own}?code=c1&state=s1`),
    ).rejects.toThrow(NOT_RUNNING);
    expect(target.requests).toEqual([]);
  } finally {
    owner.dispose();
    await target.close();
  }
});

test("the phone gets the redirect in its normal form", () => {
  expect(phoneSignInLink(link("http://LOCALHOST:8080/callback"))?.redirect).toBe(
    "http://localhost:8080/callback",
  );
  expect(phoneSignInLink(link("http://[0:0:0:0:0:0:0:1]:5/cb"))?.redirect).toBe(
    "http://[::1]:5/cb",
  );
});

test("delivering a redirect prints no code with every debug output on", async () => {
  const server = await recordingServer();
  const script = `
    const jiti = require(${JSON.stringify(require.resolve("jiti"))}).createJiti(${JSON.stringify(__filename)});
    jiti
      .import(${JSON.stringify(join(__dirname, "../../electron/mcp/phone-sign-in.ts"))})
      .then((m) => m.deliverRedirect(new URL("http://127.0.0.1:${server.port}/cb/x?code=c0de-secret&state=s1"), 10_000))
      .then(() => console.log("delivered"));
  `;
  try {
    const child = spawn(process.execPath, ["-e", script], {
      env: { ...process.env, NODE_DEBUG: "*", NODE_OPTIONS: "" },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    const code = await new Promise<number | null>((resolve) => child.on("close", resolve));
    expect(code, stderr).toBe(0);
    expect(stdout).toContain("delivered");
    expect(server.requests).toEqual(["GET /cb/x?code=c0de-secret&state=s1"]);
    expect(stdout).not.toContain("c0de-secret");
    expect(stderr).not.toContain("c0de-secret");
  } finally {
    await server.close();
  }
});

test("a sign-in error never shows the submitted code", async () => {
  const refused = "OAuthError Server refused code [redacted]";
  const target = await recordingServer();
  const own = `http://localhost:${target.port}/cb/x`;
  try {
    const { owner, runs } = await ownerWithServer();
    owner.signIn("w", "global", "srv", { onPhone: true });
    await expect.poll(() => runs.length).toBe(1);
    const login = runs[0]!;
    login.options.onStdout?.(signInOutput(link(own)));
    await owner.finishSignIn("w", "global", "srv", `${own}?code=fixture-code-42&state=s1`);
    login.finish({ exitCode: 1, stderr: "OAuthError Server refused code fixture-code-42\n" });
    await expect.poll(() => runs.length).toBe(2);
    runs[1]!.finish({ stdout: NEEDS_SIGN_IN });
    await expect.poll(() => owner.get("w").servers?.[0]?.error).toBe(refused);
    expect(JSON.stringify(owner.get("w"))).not.toContain("fixture-code-42");
    owner.dispose();

    let fail: (error: Error) => void = () => undefined;
    const { host } = fakeHost({
      hasEnabledServers: () => false,
      bundled: {
        servers: () => [{ name: "srv", enabled: true }],
        configuredNames: () => [],
        read: () =>
          Promise.resolve([{ name: "srv", state: "needs-auth", toolCount: 0, usesOAuth: true }]),
        signIn: (_workspaceId, _name, options) => {
          options.onUrl(link(own));
          return new Promise<void>((_resolve, reject) => {
            fail = reject;
          });
        },
        signOut: () => Promise.resolve(),
      },
    });
    const bundled = new McpStatusOwner(host, { staleAfterMs: 30_000 });
    await bundled.refresh("w", "folder-shown");
    bundled.signIn("w", "global", "srv", { onPhone: true });
    await expect.poll(() => bundled.get("w").signIns[0]?.url).toBeTruthy();
    await bundled.finishSignIn("w", "global", "srv", `${own}?code=fixture-code-42&state=s1`);
    fail(new Error("OAuthError Server refused code fixture-code-42"));
    await expect.poll(() => bundled.get("w").servers?.[0]?.error).toBe(refused);
    expect(JSON.stringify(bundled.get("w"))).not.toContain("fixture-code-42");
    bundled.dispose();
  } finally {
    await target.close();
  }
});

test("a cancel from the phone ends only a phone sign-in", async () => {
  const { owner, runs } = await ownerWithServer();
  try {
    owner.signIn("w", "global", "srv");
    await expect.poll(() => runs.length).toBe(1);
    const mac = runs[0]!;
    owner.cancelSignIn("w", "srv", { onPhone: true });
    expect(mac.options.signal?.aborted).toBe(false);

    owner.signIn("w", "global", "srv", { onPhone: true });
    mac.finish({ exitCode: null });
    await expect.poll(() => runs.filter((run) => run.args[0] === "login").length).toBe(2);
    const phone = runs.filter((run) => run.args[0] === "login")[1]!;
    owner.cancelSignIn("w", "srv", { onPhone: true });
    expect(phone.options.signal?.aborted).toBe(true);
  } finally {
    owner.dispose();
  }
});

test("delivering a redirect ignores a proxy from the environment", async () => {
  const target = await recordingServer();
  const proxy = await recordingServer();
  const proxyAddress = `http://127.0.0.1:${proxy.port}`;
  const script = `
    const jiti = require(${JSON.stringify(require.resolve("jiti"))}).createJiti(${JSON.stringify(__filename)});
    jiti
      .import(${JSON.stringify(join(__dirname, "../../electron/mcp/phone-sign-in.ts"))})
      .then((m) => m.deliverRedirect(new URL("http://127.0.0.1:${target.port}/cb/x?code=c0de-secret&state=s1"), 10_000))
      .then(() => console.log("delivered"));
  `;
  try {
    const child = spawn(process.execPath, ["-e", script], {
      env: {
        ...process.env,
        NODE_OPTIONS: "",
        NODE_USE_ENV_PROXY: "1",
        HTTP_PROXY: proxyAddress,
        http_proxy: proxyAddress,
        NO_PROXY: "",
        no_proxy: "",
      },
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    const code = await new Promise<number | null>((resolve) => child.on("close", resolve));
    expect(code, stderr).toBe(0);
    expect(target.requests).toEqual(["GET /cb/x?code=c0de-secret&state=s1"]);
    expect(proxy.requests).toEqual([]);
  } finally {
    await target.close();
    await proxy.close();
  }
});

test("a sign-in error never shows the submitted code in any encoding", async () => {
  const target = await recordingServer();
  const own = `http://localhost:${target.port}/cb/x`;
  const { owner, runs } = await ownerWithServer();
  try {
    owner.signIn("w", "global", "srv", { onPhone: true });
    await expect.poll(() => runs.length).toBe(1);
    const login = runs[0]!;
    login.options.onStdout?.(signInOutput(link(own)));
    await owner.finishSignIn("w", "global", "srv", `${own}?code=fixture%2Bcode+a%2Fb&state=s1`);
    login.finish({
      exitCode: 1,
      stderr:
        "Server refused code=fixture%2Bcode+a%2Fb, fixture%2bcode%20a%2fb and fixture+code a/b\n",
    });
    await expect.poll(() => runs.length).toBe(2);
    runs[1]!.finish({ stdout: NEEDS_SIGN_IN });
    await expect
      .poll(() => owner.get("w").servers?.[0]?.error)
      .toBe("Server refused code=[redacted], [redacted] and [redacted]");
  } finally {
    owner.dispose();
    await target.close();
  }
});
