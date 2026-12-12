import type { LagMainMilestone } from "./lag-probe-format";
import { tagMethodGroups, tagMethods, type LagProbe } from "./lag-probe-core";

let active: LagProbe | undefined;

export function setActiveLagProbe(probe: LagProbe | undefined): void {
  active = probe;
}

export function getActiveLagProbe(): LagProbe | undefined {
  return active;
}

const NOOP = () => undefined;

export function milestone(name: LagMainMilestone): void {
  active?.milestone(name);
}

/** Starts a named startup section; call the result before the next `await`. Costs nothing when the probe is off. */
export function beginSection(tag: string): () => void {
  return active ? active.beginSpan(tag) : NOOP;
}

/** Runs `fn` directly when the probe is off; otherwise times its synchronous part as `tag`. */
export function section<T>(tag: string, fn: () => T): T {
  return active ? active.section(tag, fn) : fn();
}

/** `fn` itself when the probe is off; otherwise `fn` timed as `tag`. Lets a call site change by one line. */
export function timed<A extends unknown[], R>(
  tag: string,
  fn: (...args: A) => R,
): (...args: A) => R {
  const probe = active;
  return probe ? (...args) => probe.section(tag, () => fn(...args)) : fn;
}

export function tagMethodsWhenProbed<T extends object>(target: T, prefix: string): T {
  return active ? tagMethods(target, prefix, active) : target;
}

export function tagMethodGroupsWhenProbed<T extends object>(target: T, prefix: string): T {
  return active ? tagMethodGroups(target, prefix, active) : target;
}

/** Replaces the named methods of `target` with timed versions, when the probe is on. */
export function tagOwnMethods(target: object, tags: Readonly<Record<string, string>>): void {
  const probe = active;
  if (!probe) return;
  const methods = target as Record<string, (...args: unknown[]) => unknown>;
  for (const [name, tag] of Object.entries(tags)) {
    const original = methods[name];
    if (typeof original !== "function") throw new Error(`lag probe: ${name} is not a method`);
    methods[name] = (...args) => probe.section(tag, () => original.apply(target, args));
  }
}
