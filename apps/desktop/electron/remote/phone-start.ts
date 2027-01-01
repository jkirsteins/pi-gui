import { dirname } from "node:path";
import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type {
  ComposerAttachment,
  CreateProjectInput,
  DesktopAppState,
  StartThreadInput,
} from "../../contracts/desktop-state";
import { THINKING_OPTIONS, pickerModels } from "../../contracts/model-options";
import { getEffectiveModelRuntime } from "../../contracts/model-runtime";
import {
  lifecycleBlock,
  newThreadDefaults,
  newThreadStartInput,
  pickerFlags,
} from "../../contracts/new-thread";
import { findSessionByKey } from "./phone-projection";
import { buildThreadSidebarModel } from "../../contracts/thread-groups";
import { expectPhoneCreateProject, expectPhoneStartThread } from "../ipc/request-validation";
import { defaultNewProjectBaseFolder } from "../workspace/new-project";
import type { WorkspaceOwner } from "../workspace/app-store-workspace";
import { MAX_COMMAND_ID_CHARS, commandResult } from "./phone-commands";
import { MAX_PLAINTEXT_BYTES, messageBytes } from "./phone-projection";
import { cutChars } from "./phone-questions";
import type { TakeResult } from "./phone-uploads";

export const MODEL_LABEL_MAX_CHARS = 120;
export const MAX_REMEMBERED_STARTS = 100;
export const MAX_SUGGESTED_FOLDERS = 20;
export const MAX_FOLDER_PROJECT_NAMES = 3;

// Lives as long as the main process, so a repeat on a new phone connection finds the first answer.
const answers = new Map<string, Promise<Message>>();
const RETRY_START_ID = /^s-[A-Za-z0-9_-]{22}$/;

export interface PhoneStartHost {
  snapshot(): DesktopAppState;
  startThread(input: StartThreadInput): Promise<SessionRef>;
  takeAttachments(command: string, project: string, ids: readonly string[]): Promise<TakeResult>;
  dropAttachments(command: string): void;
  /** Sends the project's New thread options again, after a start that was checked against old ones. */
  sendOptions(project: string): void;
  /** Whether the phone shows New thread options; older ones never ask for them. */
  readonly showsOptions?: boolean;
}

type PhoneModel = NonNullable<ReturnType<typeof expectPhoneStartThread>["model"]>;

// What each project's last sent list showed. The phone's form outlives a connection, so this does too.
const sentOptions = new Map<string, ReturnType<typeof optionsOf>>();
// A built list counts only once it is sent: one built before its models loaded never leaves.
const builtOptions = new WeakMap<Message, [string, ReturnType<typeof optionsOf>]>();

export function recordSentOptions(message: Message): void {
  const list = builtOptions.get(message);
  if (list) sentOptions.set(...list);
}

function optionsOf(runtime: Parameters<typeof newThreadDefaults>[0]) {
  const saved = newThreadDefaults(runtime);
  const models = pickerModels(runtime, saved);
  // With no saved billing type, the default bills to the one its label shows.
  const billing =
    saved.billing ??
    models.find((model) => model.providerId === saved.provider && model.modelId === saved.modelId)
      ?.billing;
  return { defaults: { ...saved, ...(billing ? { billing } : {}) }, models };
}

/** The provider, model and billing type a start uses, with a pick or without one. */
function startsOn(
  { defaults, models }: ReturnType<typeof optionsOf>,
  picked: PhoneModel | undefined,
): string {
  if (!picked) return [defaults.provider, defaults.modelId, defaults.billing].join("/");
  const model = models.find(
    (entry) => entry.providerId === picked.provider && entry.modelId === picked.model,
  );
  return [model?.providerId, model?.modelId, model?.billing].join("/");
}

/** A project's New thread options as the desktop New thread picker lists them. */
export function newThreadOptionsMessage(raw: unknown, state: DesktopAppState): Message | undefined {
  const project = (raw as { project?: unknown } | null | undefined)?.project;
  if (typeof project !== "string" || project === "") return undefined;
  const folder = buildThreadSidebarModel(state).folders.find((entry) => entry.id === project);
  if (!folder) return undefined;
  const runtime = getEffectiveModelRuntime(state, folder);
  const options = optionsOf(runtime);
  const { defaults } = options;
  const models = options.models.map((model) => ({
    provider: model.providerId,
    model: model.modelId,
    label: cutChars(model.label, MODEL_LABEL_MAX_CHARS),
  }));
  const message = (): Message => ({
    type: "new_thread_options",
    content: {
      project,
      ...(models.length > 0 ? { models } : {}),
      ...(defaults.provider && defaults.modelId
        ? { default_model: { provider: defaults.provider, model: defaults.modelId } }
        : {}),
      thinking_levels: THINKING_OPTIONS.map((option) => option.value),
      ...(defaults.thinkingLevel ? { default_thinking_level: defaults.thinkingLevel } : {}),
    },
  });
  while (messageBytes(message()) > MAX_PLAINTEXT_BYTES && models.length > 0) models.pop();
  const built = message();
  builtOptions.set(built, [project, options]);
  return built;
}

/** A thread's model options as the desktop composer picker lists them. */
export function threadModelOptionsMessage(
  raw: unknown,
  state: DesktopAppState,
): Message | undefined {
  const thread = (raw as { thread?: unknown } | null | undefined)?.thread;
  if (typeof thread !== "string" || thread === "") return undefined;
  const found = findSessionByKey(state, thread);
  if (!found) return undefined;
  const workspace = state.workspaces.find((entry) => entry.id === found.ref.workspaceId);
  const runtime = getEffectiveModelRuntime(state, workspace);
  const models = pickerModels(runtime, found.session.config).map((model) => ({
    provider: model.providerId,
    model: model.modelId,
    label: cutChars(model.label, MODEL_LABEL_MAX_CHARS),
  }));
  const message = (): Message => ({
    type: "thread_model_options",
    content: {
      thread,
      ...(models.length > 0 ? { models } : {}),
      thinking_levels: THINKING_OPTIONS.map((option) => option.value),
    },
  });
  while (messageBytes(message()) > MAX_PLAINTEXT_BYTES && models.length > 0) models.pop();
  return message();
}

/** Checks one `start_thread` like the New thread screen would, then starts the thread. */
export function handlePhoneStart(
  raw: unknown,
  host: PhoneStartHost,
): Message | Promise<Message> | undefined {
  const id = (raw as { id?: unknown } | null | undefined)?.id;
  if (typeof id !== "string" || id === "" || Array.from(id).length > MAX_COMMAND_ID_CHARS) {
    return undefined;
  }
  const retry = RETRY_START_ID.test(id);
  const known = retry ? answers.get(id) : undefined;
  if (known) return known;
  let start: ReturnType<typeof expectPhoneStartThread>;
  try {
    start = expectPhoneStartThread(raw);
  } catch (error) {
    host.dropAttachments(id);
    return commandResult(id, error instanceof TypeError ? error.message : "Invalid start");
  }
  const refuse = (error: string): Message => {
    host.dropAttachments(id);
    return commandResult(id, error);
  };
  const state = host.snapshot();
  const folder = buildThreadSidebarModel(state).folders.find((entry) => entry.id === start.project);
  if (!folder) return refuse("Unknown project");
  const { environment, text } = start;
  const attachmentIds = start.attachments ?? [];
  if (text.trim() === "" && attachmentIds.length === 0) return refuse("The message is empty");
  if (/^[/!]/.test(text.trimStart())) {
    return refuse("Commands cannot be sent from the phone");
  }
  if (environment === "worktree" && !folder.isGitRepository) {
    return refuse("This project is not a git repository, so it has no worktree");
  }
  const runtime = getEffectiveModelRuntime(state, folder);
  if (
    start.kind === "freeform" &&
    lifecycleBlock({ environment, usesOpenSpec: folder.usesOpenSpec, runtime })
  ) {
    return refuse(
      "Freeform is offered only for a worktree thread of an OpenSpec project with the lifecycle on",
    );
  }
  const picked = start.model;
  const current = optionsOf(runtime);
  // The entry the phone's list showed, whose billing type the thread must use.
  const offered =
    picked &&
    current.models.find(
      (model) => model.providerId === picked.provider && model.modelId === picked.model,
    );
  if (picked && !offered) {
    return refuse("This model is not enabled on the desktop.");
  }
  const shown = sentOptions.get(folder.id);
  // With none sent since the app started, the phone may still show those of the last run.
  if (shown ? startsOn(shown, picked) !== startsOn(current, picked) : picked || host.showsOptions) {
    const refusal = refuse(
      "The model or its billing changed on the desktop. Check it and start again.",
    );
    if (retry) remember(id, Promise.resolve(refusal));
    host.sendOptions(folder.id);
    return refusal;
  }
  const thinkingLevel = start.thinking_level;
  if (thinkingLevel !== undefined && !THINKING_OPTIONS.some((o) => o.value === thinkingLevel)) {
    return refuse("Unknown thinking level.");
  }
  const { defaults } = current;
  const launch = async (): Promise<Message> => {
    let attachments: readonly ComposerAttachment[] = [];
    if (attachmentIds.length > 0) {
      const taken = await host.takeAttachments(id, folder.id, attachmentIds);
      if ("error" in taken) return commandResult(id, taken.error);
      attachments = taken.attachments;
    }
    const input = newThreadStartInput({
      rootWorkspaceId: folder.id,
      environment,
      prompt: text,
      attachments,
      provider: picked?.provider ?? defaults.provider,
      modelId: picked?.model ?? defaults.modelId,
      billing: offered ? offered.billing : defaults.billing,
      thinkingLevel: thinkingLevel ?? defaults.thinkingLevel,
      flags: {
        ...(state.extensionFlagsByWorkspace[folder.id] ?? {}),
        ...pickerFlags({ modelId: picked?.model, thinkingLevel }),
      },
      freeform: start.kind === "freeform",
    });
    return host.startThread(input).then(
      (ref) => commandResult(id, undefined, { thread: sessionKey(ref) }),
      (error: unknown) => {
        console.error("[phone] start failed", error);
        return commandResult(
          id,
          error instanceof Error ? error.message : "The thread did not start.",
        );
      },
    );
  };
  const answer = launch();
  if (retry) remember(id, answer);
  return answer;
}

function remember(id: string, answer: Promise<Message>): void {
  answers.set(id, answer);
  while (answers.size > MAX_REMEMBERED_STARTS) {
    answers.delete(answers.keys().next().value as string);
  }
}

/** The New project form's suggested base folders: the desktop form's default first, then the other parent folders of projects. */
export function newProjectOptionsMessage(state: DesktopAppState, homeDir: string): Message {
  const primary = state.workspaces.filter((entry) => entry.kind === "primary");
  const first =
    state.newProjectBaseFolder ||
    defaultNewProjectBaseFolder(
      primary.map((entry) => entry.path),
      homeDir,
    );
  const paths = [...new Set([first, ...primary.map((entry) => dirname(entry.path))])].slice(
    0,
    MAX_SUGGESTED_FOLDERS,
  );
  const folders = paths.map((path) => {
    const held = primary.filter((entry) => dirname(entry.path) === path);
    return {
      path,
      ...(held.length > 0
        ? {
            projects: held
              .slice(0, MAX_FOLDER_PROJECT_NAMES)
              .map((entry) => cutChars(entry.name, MODEL_LABEL_MAX_CHARS)),
            project_count: held.length,
          }
        : {}),
    };
  });
  const message = (): Message => ({
    type: "new_project_options",
    content: folders.length > 0 ? { folders } : {},
  });
  while (messageBytes(message()) > MAX_PLAINTEXT_BYTES && folders.length > 1) folders.pop();
  return message();
}

export interface PhoneCreateHost {
  createProject(input: CreateProjectInput): Promise<SessionRef>;
}

/** The phone's create host over a workspace owner: the desktop New project create, with no window step. */
export function createPhoneCreateHost(
  owner: Pick<WorkspaceOwner, "createProject">,
): PhoneCreateHost {
  return { createProject: (input) => owner.createProject(input) };
}

/** Checks one `create_project`, then runs the desktop New project create. */
export function handlePhoneCreateProject(
  raw: unknown,
  host: PhoneCreateHost,
): Message | Promise<Message> | undefined {
  const id = (raw as { id?: unknown } | null | undefined)?.id;
  if (typeof id !== "string" || id === "" || Array.from(id).length > MAX_COMMAND_ID_CHARS) {
    return undefined;
  }
  const retry = RETRY_START_ID.test(id);
  const known = retry ? answers.get(id) : undefined;
  if (known) return known;
  let create: ReturnType<typeof expectPhoneCreateProject>;
  try {
    create = expectPhoneCreateProject(raw);
  } catch (error) {
    return commandResult(id, error instanceof TypeError ? error.message : "Invalid create");
  }
  const answer = host
    .createProject({
      baseFolder: create.base_folder,
      name: create.name,
      description: create.text,
    })
    .then(
      (ref) => commandResult(id, undefined, { thread: sessionKey(ref) }),
      (error: unknown) => {
        console.error("[phone] create failed", error);
        return commandResult(
          id,
          error instanceof Error ? error.message : "The project was not created.",
        );
      },
    );
  if (!retry) return answer;
  answers.set(id, answer);
  while (answers.size > MAX_REMEMBERED_STARTS) {
    answers.delete(answers.keys().next().value as string);
  }
  return answer;
}
