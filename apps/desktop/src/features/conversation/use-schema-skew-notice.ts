import { useCallback, useState } from "react";

/** Whether to warn that the thread's session file came from a newer pi, until it is dismissed. */
export function useSchemaSkewNotice(writtenByNewerRuntime: boolean, sessionKey: string) {
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const dismiss = useCallback((key: string) => {
    setDismissed((current) => (current.has(key) ? current : new Set(current).add(key)));
  }, []);
  return {
    visible: writtenByNewerRuntime && Boolean(sessionKey) && !dismissed.has(sessionKey),
    dismiss,
  };
}
