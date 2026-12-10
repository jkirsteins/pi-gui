import { useRef } from "react";

type AnyFunction = (...args: unknown[]) => unknown;

/**
 * Gives a `memo` body props that change only when data changes. Every function field becomes a
 * forwarder, made once per key, that calls the latest function. The result keeps its identity
 * until a non-function field changes (`Object.is`), a field switches between function and
 * non-function, or the key set changes.
 */
export function useStableProps<T extends object>(value: T): T {
  const latest = useRef<Record<string, unknown>>(value as Record<string, unknown>);
  latest.current = value as Record<string, unknown>;
  const forwarders = useRef(new Map<string, AnyFunction>());
  const previous = useRef<Record<string, unknown> | null>(null);

  const next: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const field = (value as Record<string, unknown>)[key];
    if (typeof field === "function") {
      let forwarder = forwarders.current.get(key);
      if (!forwarder) {
        forwarder = (...args) => (latest.current[key] as AnyFunction)(...args);
        forwarders.current.set(key, forwarder);
      }
      next[key] = forwarder;
    } else {
      next[key] = field;
    }
  }

  const before = previous.current;
  const nextKeys = Object.keys(next);
  if (
    before &&
    Object.keys(before).length === nextKeys.length &&
    nextKeys.every((key) => Object.hasOwn(before, key) && Object.is(before[key], next[key]))
  ) {
    return before as T;
  }
  previous.current = next;
  return next as T;
}
