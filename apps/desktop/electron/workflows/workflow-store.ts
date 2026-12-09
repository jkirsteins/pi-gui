import { WORKFLOWS_FILE_VERSION, type WorkflowRecord } from "../../contracts/workflows";
import { readJsonWithBackup, writeFileAtomicQueued } from "../persistence/atomic-file-write";

function decode(value: unknown): { readonly workflows: readonly WorkflowRecord[] } {
  const file = value as { version?: unknown; workflows?: unknown } | null;
  if (file?.version !== WORKFLOWS_FILE_VERSION || !Array.isArray(file.workflows)) {
    throw new Error("Invalid workflows.json; original data was retained.");
  }
  return { workflows: file.workflows as WorkflowRecord[] };
}

export async function readWorkflowsFile(filePath: string): Promise<readonly WorkflowRecord[]> {
  const result = await readJsonWithBackup(filePath);
  if (result.value === undefined && !result.corrupted) return [];
  if (result.corrupted && !result.recovered) {
    throw new Error(`Invalid workflows at ${filePath}; original data was retained.`);
  }
  return decode(result.value).workflows;
}

export async function writeWorkflowsFile(
  filePath: string,
  workflows: readonly WorkflowRecord[],
): Promise<void> {
  const payload = { version: WORKFLOWS_FILE_VERSION, workflows };
  await writeFileAtomicQueued(filePath, `${JSON.stringify(payload, null, 2)}\n`, decode);
}
