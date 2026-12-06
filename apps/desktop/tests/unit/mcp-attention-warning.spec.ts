import { expect, test } from "@playwright/test";
import { parseMcpAttentionWarning } from "../../electron/mcp/mcp-attention-warning";

// The text pi's MCP extension sends (`reportProblems`), as seen against the bundled pi.
const warning = (...lines: string[]) =>
  `MCP servers need attention:\n${lines.map((line) => `  ${line}`).join("\n")}\nRun /mcp to fix.`;

test("reads a server that needs sign-in", () => {
  expect(parseMcpAttentionWarning(warning("oauth: needs sign-in"))).toEqual({
    configLines: [],
    servers: [{ name: "oauth", kind: "needs-auth" }],
  });
});

test("reads a failed server with the first line of pi's error", () => {
  expect(parseMcpAttentionWarning(warning("late: failed: fetch failed"))).toEqual({
    configLines: [],
    servers: [{ name: "late", kind: "failed", error: "fetch failed" }],
  });
  expect(parseMcpAttentionWarning(warning("late: failed: HTTP 500: boom: again"))).toEqual({
    configLines: [],
    servers: [{ name: "late", kind: "failed", error: "HTTP 500: boom: again" }],
  });
});

test("reads config lines apart from servers, in pi's order", () => {
  const configLine =
    'config: /home/me/.pi/agent/mcp.json: server "bad" needs either "command" (stdio) or "url" (streamable HTTP)';
  expect(
    parseMcpAttentionWarning(
      warning(
        configLine,
        "config: /p/.pi/mcp.json: Unexpected end of JSON input",
        "a: needs sign-in",
        "b: failed: nope",
      ),
    ),
  ).toEqual({
    configLines: [configLine, "config: /p/.pi/mcp.json: Unexpected end of JSON input"],
    servers: [
      { name: "a", kind: "needs-auth" },
      { name: "b", kind: "failed", error: "nope" },
    ],
  });
});

test("keeps an unindented continuation of a config error with its line", () => {
  expect(
    parseMcpAttentionWarning(
      "MCP servers need attention:\n  config: /m.json: first\nsecond\nRun /mcp to fix.",
    ),
  ).toEqual({ configLines: ["config: /m.json: first\nsecond"], servers: [] });
});

test("drops credentials from URLs in an error", () => {
  const parsed = parseMcpAttentionWarning(
    warning("late: failed: connect to https://user:secret@example.com/mcp?token=abc failed"),
  );
  expect(parsed?.servers[0]?.error).not.toContain("secret");
  expect(parsed?.servers[0]?.error).not.toContain("token=abc");
});

test("returns undefined for anything that is not pi's warning, so the toast shows", () => {
  expect(parseMcpAttentionWarning("Something else")).toBeUndefined();
  expect(parseMcpAttentionWarning("MCP servers need attention:\nRun /mcp to fix.")).toBeUndefined();
  expect(
    parseMcpAttentionWarning("MCP servers need attention:\n  a: needs sign-in"),
  ).toBeUndefined();
  // A line in a form this does not know, such as a future state.
  expect(parseMcpAttentionWarning(warning("a: needs sign-in", "b: starting"))).toBeUndefined();
  expect(parseMcpAttentionWarning(warning("a: needs sign-in\nstray"))).toBeUndefined();
});
