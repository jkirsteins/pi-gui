import { workspaceIconUrl, workspaceIdFromIconUrl } from "../../../contracts/workspace-icon";
import { chooseWorkspaceIcons, type WorkspaceIconPickRequest } from "./choose";
import { normalizeIcon, normalizeIconBytes, type NormalizeIconOptions } from "./normalize";
import {
  isTransientFilesystemError,
  scanWorkspaceIcons,
  type WorkspaceIconScanOptions,
} from "./scan";
import { WorkspaceIconStore } from "./store";

export interface IconWorkspace {
  readonly id: string;
  readonly path: string;
  readonly name: string;
}

export interface WorkspaceIconOwnerOptions {
  readonly userDataDir: string;
  /** Asks the title model to choose among several candidates; null when it cannot. */
  readonly pick: (
    workspace: IconWorkspace,
    request: WorkspaceIconPickRequest,
    signal: AbortSignal,
  ) => Promise<string | null>;
  /** Called after an outcome changes, so the window can show it. */
  readonly onChanged: () => void;
  /** Called when a scan of a project folder starts. */
  readonly onScan?: (projectPath: string) => void;
  readonly rasterFallback?: NormalizeIconOptions["rasterFallback"];
  readonly scanOptions?: WorkspaceIconScanOptions;
  /** Reads candidate image files; tests replace it to simulate read errors. */
  readonly readFile?: NormalizeIconOptions["readFile"];
  /** How long automatic detection waits after an incomplete scan that found no icon. */
  readonly retryDelayMs?: number;
}

const PICK_TIMEOUT_MS = 20_000;
const DEFAULT_RETRY_DELAY_MS = 60_000;

/** Finds, stores and serves each project's icon. Detection runs one project at a time. */
export class WorkspaceIconOwner {
  private readonly store: WorkspaceIconStore;
  private readonly queued = new Set<string>();
  private queue: Promise<void> = Promise.resolve();
  private readonly lastIncomplete = new Map<string, number>();
  private usable = false;

  constructor(private readonly options: WorkspaceIconOwnerOptions) {
    this.store = new WorkspaceIconStore(options.userDataDir);
  }

  /** Loads saved outcomes. When the saved file is invalid, icons stay off and it is left as is. */
  async initialize(): Promise<void> {
    try {
      await this.store.load();
      this.usable = true;
    } catch (error) {
      console.error("[workspace-icons] saved icons are unavailable", error);
    }
  }

  iconUrlFor(workspaceId: string): string | undefined {
    const entry = this.usable ? this.store.get(workspaceId) : undefined;
    return entry?.status === "icon" && entry.file
      ? workspaceIconUrl(workspaceId, entry.file.replace(/\.[a-z]+$/, ""))
      : undefined;
  }

  /** Queues detection for projects that have no saved outcome. */
  ensureDetected(workspaces: readonly IconWorkspace[]): void {
    if (!this.usable) return;
    for (const workspace of workspaces) {
      if (this.store.get(workspace.id) || this.queued.has(workspace.id)) continue;
      const incompleteAt = this.lastIncomplete.get(workspace.id);
      if (
        incompleteAt !== undefined &&
        Date.now() - incompleteAt < (this.options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS)
      ) {
        continue;
      }
      this.enqueue(workspace).catch(() => undefined);
    }
  }

  /** Resolves once every queued detection has finished. */
  async idle(): Promise<void> {
    let current: Promise<void>;
    do {
      current = this.queue;
      await current;
    } while (current !== this.queue);
  }

  /** Runs a fresh scan and choice, replacing the saved outcome. */
  detect(workspace: IconWorkspace): Promise<void> {
    return this.usable ? this.enqueue(workspace) : Promise.resolve();
  }

  async hide(workspaceId: string): Promise<void> {
    if (!this.usable) return;
    await this.store.setHidden(workspaceId);
    this.options.onChanged();
  }

  async iconResponse(url: string): Promise<Response> {
    const workspaceId = workspaceIdFromIconUrl(url);
    const icon = workspaceId && this.usable ? await this.store.readIcon(workspaceId) : undefined;
    if (!icon) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(icon.bytes), {
      headers: {
        "content-type": icon.contentType,
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
        "x-content-type-options": "nosniff",
      },
    });
  }

  private enqueue(workspace: IconWorkspace): Promise<void> {
    this.queued.add(workspace.id);
    const run = this.queue.then(async () => {
      try {
        await this.detectNow(workspace);
        this.options.onChanged();
      } catch (error) {
        console.warn(`[workspace-icons] detection failed for ${workspace.path}`, error);
      } finally {
        this.queued.delete(workspace.id);
      }
    });
    this.queue = run;
    return run;
  }

  private async detectNow(workspace: IconWorkspace): Promise<void> {
    this.options.onScan?.(workspace.path);
    const { candidates, incomplete } = await scanWorkspaceIcons(
      workspace.path,
      this.options.scanOptions,
    );
    const ordered = await chooseWorkspaceIcons(candidates, {
      projectName: workspace.name,
      pick: async (request) => {
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), PICK_TIMEOUT_MS);
        try {
          return await this.options.pick(workspace, request, abort.signal);
        } finally {
          clearTimeout(timer);
        }
      },
    });
    let unreadable = false;
    for (const candidate of ordered) {
      const normalizeOptions: NormalizeIconOptions = {
        ...(this.options.rasterFallback ? { rasterFallback: this.options.rasterFallback } : {}),
        ...(this.options.readFile ? { readFile: this.options.readFile } : {}),
        containedIn: workspace.path,
        onError: (error) => {
          if (isTransientFilesystemError(error)) unreadable = true;
        },
      };
      const icon = candidate.inline
        ? normalizeIconBytes(candidate.inline.bytes, candidate.inline.extension, normalizeOptions)
        : await normalizeIcon(candidate.absolutePath, normalizeOptions);
      if (icon) {
        await this.store.setIcon(workspace.id, icon, candidate.path);
        this.lastIncomplete.delete(workspace.id);
        return;
      }
    }
    if (incomplete || unreadable) {
      this.lastIncomplete.set(workspace.id, Date.now());
      return;
    }
    this.lastIncomplete.delete(workspace.id);
    await this.store.setNone(workspace.id);
  }
}
