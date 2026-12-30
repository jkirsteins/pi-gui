import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { keepOutOfGit, taskDir } from "./state.ts";

export interface ModelRef {
  provider: string;
  modelId: string;
}
export interface PendingSwitch {
  model: string;
  reason: string;
}

/** "provider/model-id", split at the first "/". Undefined when either part is empty. */
export function parseModelRef(text: string): ModelRef | undefined {
  const trimmed = text.trim();
  const slash = trimmed.indexOf("/");
  if (slash <= 0 || slash === trimmed.length - 1) return undefined;
  return { provider: trimmed.slice(0, slash), modelId: trimmed.slice(slash + 1) };
}

const pendingPath = (root: string, sessionId: string) =>
  join(taskDir(root), "model-switches", `${sessionId}.json`);
const modelPath = (root: string, sessionId: string) =>
  join(taskDir(root), "worker-models", `${sessionId}.json`);

const raisePath = (root: string, sessionId: string) =>
  join(taskDir(root), "effort-raises", `${sessionId}.json`);

function readJson(path: string): Record<string, unknown> | undefined {
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
    return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function writeJson(root: string, path: string, value: unknown): void {
  mkdirSync(join(path, ".."), { recursive: true });
  keepOutOfGit(root);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export function readPendingSwitch(root: string, sessionId: string): PendingSwitch | undefined {
  const raw = readJson(pendingPath(root, sessionId));
  if (typeof raw?.model !== "string" || typeof raw.reason !== "string") return undefined;
  return { model: raw.model, reason: raw.reason };
}

export function writePendingSwitch(root: string, sessionId: string, value: PendingSwitch): void {
  writeJson(root, pendingPath(root, sessionId), value);
}

export function clearPendingSwitch(root: string, sessionId: string): void {
  rmSync(pendingPath(root, sessionId), { force: true });
}

export function readWorkerModel(root: string, sessionId: string): string | undefined {
  const raw = readJson(modelPath(root, sessionId));
  return typeof raw?.model === "string" ? raw.model : undefined;
}

export function writeWorkerModel(root: string, sessionId: string, model: string): void {
  writeJson(root, modelPath(root, sessionId), { model });
}

/** Why the worker's effort is raised for the rest of the task, or undefined when it is not. */
export function readEffortRaise(root: string, sessionId: string): string | undefined {
  const raw = readJson(raisePath(root, sessionId));
  return typeof raw?.reason === "string" ? raw.reason : undefined;
}

export function writeEffortRaise(root: string, sessionId: string, reason: string): void {
  writeJson(root, raisePath(root, sessionId), { reason });
}
