import { expect, test } from "@playwright/test";
import type { McpWorkspaceStatus } from "../../contracts/ipc";
import {
  McpStatusOwner,
  parseMcpListing,
  signInUrl,
  type BundledMcpHost,
  type McpStatusHost,
} from "../../electron/mcp/mcp-status-owner";

type Run = Awaited<ReturnType<McpStatusHost["runMcp"]>>;
type RunOptions = Parameters<McpStatusHost["runMcp"]>[2];

interface PendingRun {
  readonly args: readonly string[];
  readonly options: RunOptions;
  readonly finish: (result: Partial<Run>) => void;
}

/** A host whose `pi mcp` runs end only when the test says so. */
function fakeHost(
  oauth: readonly string[] = ["oauth"],
  enabled = true,
  failWith?: (args: readonly string[]) => Error | undefined,
) {
  const runs: PendingRun[] = [];
  const published: McpWorkspaceStatus[] = [];
  let clock = 1_000;
  const host: McpStatusHost = {
    runMcp: (_workspaceId, args, options) =>
      new Promise<Run>((resolve, reject) => {
        const failure = failWith?.(args);
        if (failure) {
          reject(failure);
          return;
        }
        const run: PendingRun = {
          args,
          options,
          finish: (result) => resolve({ stdout: "", stderr: "", exitCode: 0, ...result }),
        };
        options.signal?.addEventListener("abort", () => run.finish({ exitCode: null }));
        runs.push(run);
      }),
    hasEnabledServers: () => enabled,
    oauthServers: () => oauth.map((name) => ({ name, scope: "global" as const })),
    publish: (status) => published.push(status),
    now: () => clock,
  };
  return {
    host,
    runs,
    published,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

function listing(
  servers: Array<{ name: string; state: string; tools?: string[]; error?: string }>,
) {
  return JSON.stringify({
    servers: servers.map((server) => ({
      scope: "global",
      tools: [],
      enabled: true,
      ...server,
    })),
    errors: [],
  });
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("the listing pi prints becomes server states, tool counts and errors", () => {
  const servers = parseMcpListing(
    listing([
      { name: "a", state: "connected", tools: ["x", "y"] },
      { name: "oauth", state: "needs-auth", error: "401" },
      { name: "off", state: "disabled" },
    ]),
    (name) => name === "oauth",
  );
  expect(servers).toEqual([
    { name: "a", scope: "global", state: "connected", toolCount: 2, usesOAuth: false },
    {
      name: "oauth",
      scope: "global",
      state: "needs-auth",
      toolCount: 0,
      error: "401",
      usesOAuth: true,
    },
    { name: "off", scope: "global", state: "disabled", toolCount: 0, usesOAuth: false },
  ]);
  expect(parseMcpListing("not json", () => false)).toBeUndefined();
  expect(
    parseMcpListing(JSON.stringify({ servers: [{ name: "a", state: "weird" }] }), () => false),
  ).toBeUndefined();
});

test("the authorization link is the line after pi's sign-in message", () => {
  expect(signInUrl('Sign in to MCP server "x" in your browser:\n')).toBeUndefined();
  expect(
    signInUrl('Sign in to MCP server "x" in your browser:\nhttps://a.example/auth?x=1&y=2\nmore'),
  ).toBe("https://a.example/auth?x=1&y=2");
});

test("reads of one folder run one at a time and a recent read can be skipped", async () => {
  const { host, runs, advance } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 30_000 });
  const first = owner.refresh("w", "folder-shown");
  const second = owner.refresh("w", "folder-shown");
  expect(runs).toHaveLength(1);
  expect(owner.get("w").checking).toBe(true);
  runs[0]!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
  const [a, b] = await Promise.all([first, second]);
  expect(a.servers?.[0]?.state).toBe("needs-auth");
  expect(b).toEqual(a);

  advance(10_000);
  await owner.refresh("w", "unless-recent");
  expect(runs).toHaveLength(1);
  advance(21_000);
  const stale = owner.refresh("w", "unless-recent");
  expect(runs).toHaveLength(2);
  runs[1]!.finish({ stdout: listing([{ name: "oauth", state: "connected", tools: ["t"] }]) });
  expect((await stale).servers?.[0]?.state).toBe("connected");
});

test("output that is not the list shows pi's last error line", async () => {
  const { host, runs } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 0 });
  const reading = owner.refresh("w", "check-again");
  runs[0]!.finish({ stdout: "", stderr: "boom\nreal reason\n", exitCode: 2 });
  const status = await reading;
  expect(status.servers).toEqual([]);
  expect(status.readError).toBe("real reason");
});

test("a sign-in shows its link while it waits, then reads the state again", async () => {
  const { host, runs, published } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 0 });
  const reading = owner.refresh("w", "check-again");
  runs[0]!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
  await reading;

  expect(owner.signIn("w", "global", "oauth").signIns).toEqual([
    { name: "oauth", phase: "starting" },
  ]);
  expect(runs[1]!.args).toEqual(["login", "--", "oauth"]);
  runs[1]!.options.onStdout?.(
    'Sign in to MCP server "oauth" in your browser:\nhttp://127.0.0.1:1/authorize',
  );
  expect(published.at(-1)?.signIns).toEqual([
    { name: "oauth", phase: "waiting", url: "http://127.0.0.1:1/authorize" },
  ]);
  expect(owner.signIn("w", "global", "oauth").signIns).toHaveLength(1);
  expect(runs).toHaveLength(2);

  runs[1]!.finish({});
  await settle();
  expect(runs[2]!.args).toEqual(["list", "--json"]);
  runs[2]!.finish({ stdout: listing([{ name: "oauth", state: "connected", tools: ["t"] }]) });
  await settle();
  const last = published.at(-1)!;
  expect(last.signIns).toEqual([]);
  expect(last.servers?.[0]).toMatchObject({ state: "connected", toolCount: 1 });
});

test("cancelling ends the sign-in without an error, and a failed one shows the last stderr line", async () => {
  const { host, runs } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 0 });
  const reading = owner.refresh("w", "check-again");
  runs[0]!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
  await reading;

  owner.signIn("w", "global", "oauth");
  const cancelled = owner.cancelSignIn("w", "oauth");
  expect(cancelled.signIns).toHaveLength(1);
  expect(runs[1]!.options.signal?.aborted).toBe(true);
  await settle();
  runs[2]!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
  await settle();
  expect(owner.get("w").servers?.[0]?.error).toBeUndefined();
  expect(owner.get("w").signIns).toEqual([]);

  owner.signIn("w", "global", "oauth");
  runs[3]!.finish({ stderr: "noise\nSign-in failed: denied\n", exitCode: 1 });
  await settle();
  runs[4]!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
  await settle();
  expect(owner.get("w").servers?.[0]?.error).toBe("Sign-in failed: denied");
});

test("only OAuth servers the last read listed can be signed in or out", async () => {
  const { host, runs } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 0 });
  expect(() => owner.signIn("w", "global", "oauth")).toThrow("does not sign in with OAuth");
  const reading = owner.refresh("w", "check-again");
  runs[0]!.finish({
    stdout: listing([
      { name: "plain", state: "connected" },
      { name: "oauth", state: "connected" },
    ]),
  });
  await reading;
  expect(() => owner.signIn("w", "global", "plain")).toThrow("does not sign in with OAuth");
  await expect(owner.signOut("w", "global", "plain")).rejects.toThrow(
    "does not sign in with OAuth",
  );
  const signingOut = owner.signOut("w", "project", "oauth");
  await expect(signingOut).rejects.toThrow("does not sign in with OAuth");
});

test("quitting ends running reads and sign-ins and publishes nothing more", async () => {
  const { host, runs, published } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 0 });
  const reading = owner.refresh("w", "check-again");
  runs[0]!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
  await reading;
  owner.signIn("w", "global", "oauth");
  const secondRead = owner.refresh("w", "check-again");
  const before = published.length;
  owner.dispose();
  expect(runs[1]!.options.signal?.aborted).toBe(true);
  expect(runs[2]!.options.signal?.aborted).toBe(true);
  await secondRead;
  expect(published).toHaveLength(before);
});

test("a folder with no enabled server is read as an empty list without starting pi", async () => {
  const { host, runs } = fakeHost([], false);
  const owner = new McpStatusOwner(host, { staleAfterMs: 0 });
  const status = await owner.refresh("w", "check-again");
  expect(status.servers).toEqual([]);
  expect(status.readError).toBeUndefined();
  expect(runs).toHaveLength(0);
});

test("a change made in one folder makes every other folder read again, even within the skip window", async () => {
  const { host, runs } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 30_000 });
  for (const folder of ["a", "b"]) {
    const reading = owner.refresh(folder, "folder-shown");
    runs.at(-1)!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
    await reading;
  }
  const readsBefore = runs.length;
  await owner.refresh("b", "unless-recent");
  expect(runs).toHaveLength(readsBefore);

  owner.signIn("a", "global", "oauth");
  runs.at(-1)!.finish({});
  await settle();
  runs.at(-1)!.finish({ stdout: listing([{ name: "oauth", state: "connected", tools: ["t"] }]) });
  await settle();

  const folderB = owner.refresh("b", "unless-recent");
  expect(runs.at(-1)!.args).toEqual(["list", "--json"]);
  runs.at(-1)!.finish({ stdout: listing([{ name: "oauth", state: "connected", tools: ["t"] }]) });
  expect((await folderB).servers?.[0]?.state).toBe("connected");

  const readsAfter = runs.length;
  await owner.refresh("b", "unless-recent");
  expect(runs).toHaveLength(readsAfter);
});

test("URLs in pi's error text lose their credentials, user info and query before they leave main", async () => {
  const leaked =
    "Request cannot be constructed from a URL that includes credentials: http://user:SECRETPW@127.0.0.1:1/mcp?api_key=SECRETQUERY";
  const { host, runs } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 0 });
  const reading = owner.refresh("w", "check-again");
  runs[0]!.finish({
    stdout: listing([{ name: "oauth", state: "failed", error: leaked }]),
    exitCode: 1,
  });
  const error = (await reading).servers?.[0]?.error;
  expect(error).toBe(
    "Request cannot be constructed from a URL that includes credentials: http://127.0.0.1:1/mcp?\u2026",
  );
  expect(error).not.toContain("SECRET");

  const failedRead = owner.refresh("w", "check-again");
  runs[1]!.finish({
    stdout: "",
    stderr: "bad https://a:SECRETPW@h.example/x?t=SECRETQUERY.\n",
    exitCode: 2,
  });
  const readError = (await failedRead).readError;
  expect(readError).toBe("bad https://h.example/x?\u2026.");

  expect(
    parseMcpListing(
      listing([{ name: "oauth", state: "failed", error: "see https://h.example/docs" }]),
      () => false,
    )?.[0]?.error,
  ).toBe("see https://h.example/docs");
});

test("showing a folder always reads it, a view showing again does not, and neither marks other folders out of date", async () => {
  const { host, runs } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 30_000 });
  for (const folder of ["a", "b"]) {
    const reading = owner.refresh(folder, "folder-shown");
    runs.at(-1)!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
    await reading;
  }
  const primed = runs.length;

  await owner.refresh("b", "unless-recent");
  expect(runs).toHaveLength(primed);

  const shown = owner.refresh("b", "folder-shown");
  expect(runs).toHaveLength(primed + 1);
  runs.at(-1)!.finish({ stdout: listing([{ name: "oauth", state: "connected", tools: ["t"] }]) });
  expect((await shown).servers?.[0]?.state).toBe("connected");

  // Folder a was read a moment ago and nothing changed in the app: showing it again is not a change.
  await owner.refresh("a", "unless-recent");
  expect(runs).toHaveLength(primed + 1);
});

test("the sign-in and read error paths that throw also lose URL credentials", async () => {
  const leaked = "connect failed: https://user:SECRETPW@h.example/mcp?api_key=SECRETQUERY";
  const readFails = fakeHost(["oauth"], true, () => new Error(leaked));
  const owner = new McpStatusOwner(readFails.host, { staleAfterMs: 0 });
  expect((await owner.refresh("w", "check-again")).readError).toBe(
    "connect failed: https://h.example/mcp?\u2026",
  );

  const { host, runs, published } = fakeHost(["oauth"], true, (args) =>
    args[0] === "login" ? new Error(leaked) : undefined,
  );
  const signIns = new McpStatusOwner(host, { staleAfterMs: 0 });
  const reading = signIns.refresh("w", "check-again");
  runs[0]!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
  await reading;
  signIns.signIn("w", "global", "oauth");
  await settle();
  runs.at(-1)!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
  await settle();
  const error = published.at(-1)?.servers?.[0]?.error;
  expect(error).toBe("connect failed: https://h.example/mcp?\u2026");
  expect(error).not.toContain("SECRET");
});

test("check again after a config change never takes the answer of a read that started before it", async () => {
  let configured = ["a"];
  const { host, runs } = fakeHost();
  const owner = new McpStatusOwner(host, { staleAfterMs: 30_000 });
  const shown = owner.refresh("w", "folder-shown");
  expect(runs).toHaveLength(1);

  // Settings adds server b while that read is still running.
  configured = ["a", "b"];
  const checked = owner.refresh("w", "check-again");
  expect(runs).toHaveLength(1);

  runs[0]!.finish({ stdout: listing([{ name: "a", state: "connected", tools: ["t"] }]) });
  await shown;
  await settle();
  expect(runs).toHaveLength(2);
  runs[1]!.finish({
    stdout: listing(configured.map((name) => ({ name, state: "connected", tools: ["t"] }))),
  });
  const status = await checked;
  expect(status.servers?.map((server) => server.name)).toEqual(["a", "b"]);
  expect(runs).toHaveLength(2);
});

/** A bundled-server host whose reads, sign-ins and sign-outs the test records. */
function fakeBundled(
  servers: readonly { name: string; enabled: boolean }[],
  configuredNames: readonly string[] = [],
) {
  const reads: (readonly string[])[] = [];
  const signIns: {
    readonly name: string;
    readonly signal: AbortSignal;
    readonly onUrl: (url: string) => void;
    readonly finish: (error?: Error) => void;
  }[] = [];
  const signOuts: string[] = [];
  let state: "connected" | "needs-auth" = "needs-auth";
  const bundled: BundledMcpHost = {
    servers: () => servers,
    configuredNames: () => configuredNames,
    read: (_workspaceId, names) => {
      reads.push(names);
      return Promise.resolve(
        names.map((name) => ({
          name,
          state,
          toolCount: state === "connected" ? 3 : 0,
          usesOAuth: true,
        })),
      );
    },
    signIn: (_workspaceId, name, options) =>
      new Promise<void>((resolve, reject) => {
        signIns.push({
          name,
          ...options,
          finish: (error) => (error ? reject(error) : resolve()),
        });
        options.signal.addEventListener("abort", () => reject(new Error("cancelled")));
      }),
    signOut: (_workspaceId, name) => {
      signOuts.push(name);
      state = "needs-auth";
      return Promise.resolve();
    },
  };
  return {
    bundled,
    reads,
    signIns,
    signOuts,
    setState: (next: "connected" | "needs-auth") => {
      state = next;
    },
  };
}

test("bundled servers join the mcp.json servers, minus the names mcp.json defines", async () => {
  const { host, runs } = fakeHost(["oauth"]);
  const fake = fakeBundled(
    [
      { name: "vercel", enabled: true },
      { name: "chrome-devtools", enabled: false },
      { name: "my_server", enabled: true },
    ],
    ["oauth", "my-server"],
  );
  const owner = new McpStatusOwner({ ...host, bundled: fake.bundled }, { staleAfterMs: 0 });
  const reading = owner.refresh("w", "check-again");
  runs[0]!.finish({ stdout: listing([{ name: "oauth", state: "needs-auth" }]), exitCode: 1 });
  const status = await reading;
  // Only the switched-on server no mcp.json name replaces is connected to.
  expect(fake.reads).toEqual([["vercel"]]);
  expect(status.servers).toEqual([
    { name: "oauth", scope: "global", state: "needs-auth", toolCount: 0, usesOAuth: true },
    {
      name: "vercel",
      scope: "global",
      origin: "bundled",
      enabled: true,
      state: "needs-auth",
      toolCount: 0,
      usesOAuth: true,
    },
    {
      name: "chrome-devtools",
      scope: "global",
      origin: "bundled",
      enabled: false,
      state: "disabled",
      toolCount: 0,
      usesOAuth: false,
    },
  ]);
});

test("a failed mcp.json read keeps the bundled servers listed with the error", async () => {
  const { host, runs } = fakeHost(["oauth"]);
  const fake = fakeBundled([{ name: "vercel", enabled: true }]);
  const owner = new McpStatusOwner({ ...host, bundled: fake.bundled }, { staleAfterMs: 0 });
  const reading = owner.refresh("w", "check-again");
  runs[0]!.finish({ stdout: "", stderr: "boom\nreal reason\n", exitCode: 2 });
  const status = await reading;
  expect(status.servers?.map((server) => server.name)).toEqual(["vercel"]);
  expect(status.readError).toBe("real reason");
});

test("bundled servers are read when no mcp.json server is switched on", async () => {
  const { host, runs } = fakeHost([], false);
  const fake = fakeBundled([{ name: "vercel", enabled: true }]);
  const owner = new McpStatusOwner({ ...host, bundled: fake.bundled }, { staleAfterMs: 0 });
  const status = await owner.refresh("w", "check-again");
  expect(runs).toHaveLength(0);
  expect(status.servers?.map((server) => server.name)).toEqual(["vercel"]);
});

test("sign-in, cancel and sign-out of a bundled server run in-process, not through pi mcp", async () => {
  const { host, runs, published } = fakeHost([], false);
  const fake = fakeBundled([{ name: "vercel", enabled: true }]);
  const owner = new McpStatusOwner({ ...host, bundled: fake.bundled }, { staleAfterMs: 0 });
  await owner.refresh("w", "check-again");

  expect(owner.signIn("w", "global", "vercel").signIns).toEqual([
    { name: "vercel", phase: "starting" },
  ]);
  expect(fake.signIns.map((signIn) => signIn.name)).toEqual(["vercel"]);
  fake.signIns[0]!.onUrl("https://vercel.example/authorize");
  expect(published.at(-1)?.signIns).toEqual([
    { name: "vercel", phase: "waiting", url: "https://vercel.example/authorize" },
  ]);

  owner.cancelSignIn("w", "vercel");
  expect(fake.signIns[0]!.signal.aborted).toBe(true);
  await settle();
  await settle();
  expect(owner.get("w").signIns).toEqual([]);
  expect(owner.get("w").servers?.[0]?.error).toBeUndefined();

  owner.signIn("w", "global", "vercel");
  fake.setState("connected");
  fake.signIns[1]!.finish();
  await settle();
  await settle();
  expect(owner.get("w").servers?.[0]).toMatchObject({ state: "connected", toolCount: 3 });

  const signedOut = await owner.signOut("w", "global", "vercel");
  expect(fake.signOuts).toEqual(["vercel"]);
  expect(signedOut.servers?.[0]?.state).toBe("needs-auth");

  owner.signIn("w", "global", "vercel");
  fake.signIns[2]!.finish(new Error('Sign-in to MCP server "vercel" failed: denied'));
  await settle();
  await settle();
  expect(owner.get("w").servers?.[0]?.error).toBe('Sign-in to MCP server "vercel" failed: denied');
  expect(runs).toHaveLength(0);
});
