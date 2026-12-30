import { createServer, type Server } from "node:http";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  setDeferredThreadTitleMode,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "./electron-app";

export const PLAN_TOKEN = "sk-ant-oat01-TESTPLAN";

export interface Recorded {
  readonly xApiKey: string | undefined;
  readonly authorization: string | undefined;
}

export interface Answer {
  readonly status: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body: string;
}

const UNIFIED = "anthropic-ratelimit-unified-";

export const EXTRA_USAGE_HEADERS = {
  [`${UNIFIED}status`]: "rejected",
  [`${UNIFIED}representative-claim`]: "overage",
  [`${UNIFIED}overage-status`]: "allowed",
};

export const PLAN_HEADERS = {
  [`${UNIFIED}status`]: "allowed",
  [`${UNIFIED}representative-claim`]: "five_hour",
};

function eventStream(events: readonly Record<string, unknown>[]): string {
  return events
    .map((event) => `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");
}

/** A complete Messages API stream with one text reply, or one tool call. */
export function streamedReply(
  headers: Readonly<Record<string, string>>,
  content: { readonly text: string } | { readonly tool: string; readonly input: object },
): Answer {
  const toolUse = "tool" in content;
  return {
    status: 200,
    headers: { "content-type": "text/event-stream", ...headers },
    body: eventStream([
      {
        type: "message_start",
        message: {
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "claude-haiku-4-5",
          content: [],
          stop_reason: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      },
      {
        type: "content_block_start",
        index: 0,
        content_block: toolUse
          ? { type: "tool_use", id: "toolu_1", name: content.tool, input: {} }
          : { type: "text", text: "" },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: toolUse
          ? { type: "input_json_delta", partial_json: JSON.stringify(content.input) }
          : { type: "text_delta", text: content.text },
      },
      { type: "content_block_stop", index: 0 },
      {
        type: "message_delta",
        delta: { stop_reason: toolUse ? "tool_use" : "end_turn" },
        usage: { output_tokens: 1 },
      },
      { type: "message_stop" },
    ]),
  };
}

export interface FakeAnthropic {
  readonly requests: Recorded[];
  /** The request bodies, in the same order as `requests`. */
  readonly bodies: string[];
  /** Replace to change what the next request gets. */
  answer: (body: string) => Answer | Promise<Answer>;
  readonly userDataDir: string;
  readonly launch: (options?: {
    readonly notificationLogPath?: string;
  }) => Promise<{ harness: DesktopHarness; window: Page }>;
  readonly close: () => Promise<void>;
}

/** A plan sign-in in auth.json and a fake Anthropic server, which answers with 500 by default. */
export async function setupFakeAnthropic(
  name: string,
  enabledModels: readonly string[],
): Promise<FakeAnthropic> {
  const requests: Recorded[] = [];
  const bodies: string[] = [];
  let running: DesktopHarness | undefined;
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      requests.push({
        xApiKey: req.headers["x-api-key"] as string | undefined,
        authorization: req.headers.authorization,
      });
      bodies.push(body);
      Promise.resolve(fake.answer(body)).then(
        (answer) => {
          res.writeHead(answer.status, {
            "content-type": "application/json",
            ...answer.headers,
          });
          res.end(answer.body);
        },
        () => res.destroy(),
      );
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no server address");

  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace(name);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({ providers: { anthropic: { baseUrl: `http://127.0.0.1:${address.port}` } } }),
  );
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "anthropic",
      defaultModel: "claude-haiku-4-5",
      enabledModels,
      retry: { enabled: false },
      packages: [],
    }),
  );
  await writeFile(
    join(agentDir, "auth.json"),
    JSON.stringify({
      anthropic: {
        type: "oauth",
        access: PLAN_TOKEN,
        refresh: "refresh-unused",
        expires: Date.now() + 86_400_000,
      },
    }),
  );

  const fake: FakeAnthropic = {
    requests,
    bodies,
    answer: () => ({ status: 500, body: JSON.stringify({ error: { message: "test server" } }) }),
    userDataDir,
    launch: async (options) => {
      await running?.close();
      running = await launchDesktop(userDataDir, {
        agentDir,
        initialWorkspaces: [workspacePath],
        scrubProviderEnv: true,
        testMode: "background",
        ...options,
      });
      const window = await running.firstWindow();
      await waitForWorkspaceByPath(window, workspacePath);
      // The thread title would be a second request to the fake server.
      await setDeferredThreadTitleMode(running);
      return { harness: running, window };
    },
    close: async () => {
      await running?.close();
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
  return fake;
}
