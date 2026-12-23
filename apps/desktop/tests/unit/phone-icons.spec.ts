import { inflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import type {
  ImageSource,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import { workspaceIconUrl } from "../../contracts/workspace-icon";
import { MAX_PLAINTEXT_BYTES, messageBytes } from "../../electron/remote/phone-projection";
import { iconFileVersion } from "../../electron/workspace/workspace-icons/store";
import { projectIconMessage } from "../../electron/remote/phone-images";

function workspace(id: string, extra: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    id,
    name: id,
    path: `/tmp/${id}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions: [],
    ...extra,
  };
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const stored = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(100_000 - 8, 7)]);
const SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="red"/></svg>',
);

const V1 = iconFileVersion("P1", stored);
const V2 = iconFileVersion("P2", SVG);
const icons = new Map<string, { bytes: Buffer; contentType: string }>([
  ["P1", { bytes: stored, contentType: "image/png" }],
  ["P2", { bytes: SVG, contentType: "image/svg+xml" }],
]);

const state = {
  ...createEmptyDesktopAppState(),
  workspaces: [
    workspace("P1", { iconUrl: workspaceIconUrl("P1", V1) }),
    workspace("P2", { iconUrl: workspaceIconUrl("P2", V2) }),
    workspace("P3"),
  ],
  workspaceOrder: ["P1", "P2", "P3"],
} as DesktopAppState;

const readIcon = async (workspaceId: string) => icons.get(workspaceId);

const source = (project: string, icon: string): { project: string; icon: string } => ({
  project,
  icon,
});
const ask = (project: string, icon: string, offset: number, attempt = 7) =>
  projectIconMessage(state, "", source(project, icon), offset, attempt, readIcon);
const wire = (project: string, icon: string): ImageSource => ({
  type: "project_icon",
  content: source(project, icon),
});

async function download(project: string, icon: string): Promise<Buffer> {
  const parts: Buffer[] = [];
  let offset = 0;
  for (;;) {
    const answer = await ask(project, icon, offset);
    expect(answer.type).toBe("image_page");
    if (answer.type !== "image_page") throw new Error("not a page");
    expect(answer.content).toMatchObject({
      thread: "",
      image: wire(project, icon),
      attempt: 7,
      offset,
    });
    expect(messageBytes(answer)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);
    const bytes = Buffer.from(answer.content.data, "base64");
    parts.push(bytes);
    offset += bytes.length;
    if (offset >= answer.content.total) break;
  }
  return Buffer.concat(parts);
}

function firstPixel(png: Buffer): { width: number; height: number; pixel: number[] } {
  expect(png.subarray(0, 8)).toEqual(PNG_SIGNATURE);
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  expect(png[24]).toBe(8);
  const channels = png[25] === 6 ? 4 : 3;
  const data: Buffer[] = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") {
      data.push(png.subarray(at + 8, at + 8 + length));
    }
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  return { width, height, pixel: [...raw.subarray(1, 1 + channels)] };
}

test("a project's icon is sent in pages and an svg icon goes as png", async () => {
  const joined = await download("P1", V1);
  expect(joined.equals(stored)).toBe(true);

  if (process.platform === "darwin") {
    const converted = await download("P2", V2);
    const { width, height, pixel } = firstPixel(converted);
    expect([width, height]).toEqual([64, 64]);
    expect(pixel[0]).toBeGreaterThan(200);
    expect(pixel[1]).toBeLessThan(50);
    expect(pixel[2]).toBeLessThan(50);
  } else {
    expect(await ask("P2", V2, 0)).toEqual({
      type: "image_missing",
      content: { thread: "", image: wire("P2", V2), offset: 0, attempt: 7 },
    });
  }

  const huge = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="30000" height="30000"><rect width="30000" height="30000" fill="red"/></svg>',
  );
  const hugeState = {
    ...state,
    workspaces: [workspace("P4", { iconUrl: workspaceIconUrl("P4", iconFileVersion("P4", huge)) })],
    workspaceOrder: ["P4"],
  } as DesktopAppState;
  const started = Date.now();
  const hugeAnswer = await projectIconMessage(
    hugeState,
    "",
    source("P4", iconFileVersion("P4", huge)),
    0,
    7,
    async () => ({ bytes: huge, contentType: "image/svg+xml" }),
  );
  expect(Date.now() - started).toBeLessThan(3000);
  expect(hugeAnswer.type).toBe(process.platform === "darwin" ? "image_page" : "image_missing");
  if (hugeAnswer.type === "image_page") {
    const scaled = firstPixel(Buffer.from(hugeAnswer.content.data, "base64"));
    expect(Math.max(scaled.width, scaled.height)).toBe(128);
  }

  const replacement = Buffer.from(stored);
  replacement[50_000] = 9;
  icons.set("P1", { bytes: replacement, contentType: "image/png" });
  const replaced = await ask("P1", V1, 0);
  expect(replaced).toEqual({
    type: "image_missing",
    content: { thread: "", image: wire("P1", V1), offset: 0, attempt: 7 },
  });
  icons.set("P1", { bytes: stored, contentType: "image/png" });

  const missing: [string, string, number][] = [
    ["P1", "old", 0],
    ["P3", V1, 0],
    ["nope", V1, 0],
    ["P1", V1, 100_000],
  ];
  for (const [project, icon, offset] of missing) {
    const answer: Message = await ask(project, icon, offset);
    expect(answer).toEqual({
      type: "image_missing",
      content: { thread: "", image: wire(project, icon), offset, attempt: 7 },
    });
  }
});
