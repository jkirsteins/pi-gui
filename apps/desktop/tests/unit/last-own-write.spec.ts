import { expect, test } from "@playwright/test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lastOwnWrite } from "../../electron/orchestration/last-own-write";

const at = (time: string) => `2026-12-30T${time}:00.000Z`;
const line = (entry: object) => `${JSON.stringify(entry)}\n`;
const message = (time: string, role: string, text = "x") =>
  line({ type: "message", timestamp: at(time), message: { role, content: text } });

test("the last own entry is found behind entries that others wrote", async () => {
  const folder = await mkdtemp(join(tmpdir(), "last-own-write-"));
  const busy = join(folder, "busy.jsonl");
  await writeFile(
    busy,
    message("10:00", "assistant") +
      message("10:05", "toolResult", "é".repeat(100 * 1024)) +
      line({ type: "custom_message", timestamp: at("10:10"), content: "a thread message" }) +
      message("10:11", "user") +
      line({ type: "usage", timestamp: at("10:12") }) +
      `{"type":"message","timestamp":"${at("10:13")}","message":{"role":"assist`,
  );
  const asked = join(folder, "asked.jsonl");
  await writeFile(asked, message("10:00", "user"));

  expect(await lastOwnWrite(busy)).toBe(Date.parse(at("10:05")));
  expect(await lastOwnWrite(asked)).toBeUndefined();
  expect(await lastOwnWrite(join(folder, "missing.jsonl"))).toBeUndefined();
});
