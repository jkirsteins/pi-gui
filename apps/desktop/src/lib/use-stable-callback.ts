import { useRef, useState } from "react";

/**
 * A function with one identity for the component's life that calls the latest `fn`. Memoized
 * callbacks and effects that capture it do not pin the render scope `fn` came from, so old
 * app states can be freed.
 */
export function useStableCallback<Args extends unknown[], Result>(
  fn: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = useRef(fn);
  latest.current = fn;
  const [stable] = useState(() => callLatest(latest));
  return stable;
}

// Built outside the hook so the stable function's closure holds only the ref.
function callLatest<Args extends unknown[], Result>(latest: {
  readonly current: (...args: Args) => Result;
}): (...args: Args) => Result {
  return (...args) => latest.current(...args);
}
