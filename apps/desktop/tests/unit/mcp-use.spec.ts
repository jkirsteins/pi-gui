import { expect, test } from "@playwright/test";
import { callNamesServer } from "../../electron/mcp/mcp-use";

test("a call names a server by its tool name or a word of its input", () => {
  const server = "chrome-devtools";
  expect(callNamesServer(server, "tool_search", { query: "chrome-devtools new page" })).toBe(true);
  expect(
    callNamesServer(server, "codemode", {
      code: "return await tools.mcp__chrome_devtools__new_page({});",
    }),
  ).toBe(true);
  expect(
    callNamesServer(server, "codemode", { code: 'return describeNamespace("Chrome_DevTools");' }),
  ).toBe(true);
  expect(callNamesServer(server, "mcp__chrome_devtools__take_snapshot", {})).toBe(true);
  expect(callNamesServer(server, "tool_search", { query: "read files" })).toBe(false);
  expect(callNamesServer(server, "bash", { command: "ls" })).toBe(false);
});
