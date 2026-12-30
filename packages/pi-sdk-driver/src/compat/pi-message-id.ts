import { AsyncLocalStorage } from "node:async_hooks";
import { readFile } from "node:fs/promises";
import type { AgentSession } from "@earendil-works/pi-coding-agent";

/** The field on pi's own user message object; pi saves it in the session file. */
const FIELD = "clientMessageId";

const pending = new AsyncLocalStorage<{ id: string | undefined }>();
const installed = new WeakSet<object>();
const given = new WeakMap<object, Set<string>>();
/** Carries the id on the prompt options, which pi keeps when it defers a prompt. */
const MESSAGE_ID_OPTION = Symbol("pi-gui.messageId");

type PromptOptions = Parameters<AgentSession["prompt"]>[1];
type TaggedPromptOptions = NonNullable<PromptOptions> & { [MESSAGE_ID_OPTION]?: string };

type Agent = AgentSession["agent"];
type AgentMessage = Parameters<Agent["steer"]>[0];

/** Runs `run`; the first user message it hands to pi gets the id. */
export function withMessageId<T>(id: string | undefined, run: () => Promise<T>): Promise<T> {
  return pending.run({ id }, run);
}

export function promptWithMessageId(
  session: AgentSession,
  text: string,
  options: PromptOptions,
  id: string | undefined,
): Promise<void> {
  const tagged: TaggedPromptOptions | PromptOptions = id
    ? { ...options, [MESSAGE_ID_OPTION]: id }
    : options;
  return session.prompt(text, tagged);
}

export function messageIdOf(message: unknown): string | undefined {
  if (typeof message !== "object" || message === null) return undefined;
  const id = (message as { [FIELD]?: unknown })[FIELD];
  return typeof id === "string" ? id : undefined;
}

export function setMessageId(message: object, id: string): void {
  (message as { [FIELD]?: string })[FIELD] = id;
}

/** Whether the message reached pi's queue; one an extension took itself never does. */
export function givenToPi(session: AgentSession, id: string): boolean {
  return given.get(session.agent)?.has(id) === true;
}

function remember(agent: object, message: unknown): void {
  const id = messageIdOf(message);
  if (id !== undefined) given.set(agent, (given.get(agent) ?? new Set()).add(id));
}

function tag(messages: readonly AgentMessage[]): void {
  const store = pending.getStore();
  const user = messages.find((message) => message.role === "user");
  if (!store?.id || !user) return;
  setMessageId(user, store.id);
  store.id = undefined;
}

/**
 * Puts the sender's id on the user messages pi gets, and takes it off every model request,
 * through public fields of `session.agent`. Installs once per session, after construction.
 */
export function installMessageId(session: AgentSession): void {
  const agent = session.agent;
  if (installed.has(agent)) return;
  installed.add(agent);
  const sessionPrompt = session.prompt.bind(session);
  session.prompt = (text, options) => {
    const id = (options as TaggedPromptOptions | undefined)?.[MESSAGE_ID_OPTION];
    return id
      ? pending.run({ id }, () => sessionPrompt(text, options))
      : sessionPrompt(text, options);
  };
  const steer = agent.steer.bind(agent);
  agent.steer = (message) => {
    tag([message]);
    remember(agent, message);
    steer(message);
  };
  const followUp = agent.followUp.bind(agent);
  agent.followUp = (message) => {
    tag([message]);
    remember(agent, message);
    followUp(message);
  };
  const prompt = agent.prompt.bind(agent) as (...args: unknown[]) => Promise<void>;
  agent.prompt = ((input: unknown, images?: unknown) => {
    if (typeof input === "object" && input !== null) {
      tag((Array.isArray(input) ? input : [input]) as AgentMessage[]);
    }
    return prompt(input, images);
  }) as Agent["prompt"];
  const convert = agent.convertToLlm;
  agent.convertToLlm = async (messages) =>
    (await convert(messages)).map((message) => {
      if (message.role !== "user" || messageIdOf(message) === undefined) return message;
      const { [FIELD]: _id, ...rest } = message as typeof message & { [FIELD]?: string };
      return rest;
    });
}

/** The ids of the user messages in a session file, read without pi. */
export async function savedMessageIds(sessionFile: string): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const line of (await readFile(sessionFile, "utf8")).split("\n")) {
    if (!line.includes(`"${FIELD}"`)) continue;
    try {
      const id = messageIdOf((JSON.parse(line) as { message?: unknown }).message);
      if (id) ids.add(id);
    } catch {
      // The process died in the middle of this line, so pi did not save it.
    }
  }
  return ids;
}
