import { useCallback, useMemo } from "react";
import type { TimelineMcpCard, TranscriptMessage } from "../../../../contracts/timeline-types";

export type McpOpenCard = ReturnType<typeof useMcpOpenCard>;

/** The thread's open MCP card: whether it blocks sending, which rows are open, how to show it. */
export function useMcpOpenCard(
  transcript: readonly TranscriptMessage[],
  scrollToItem: (id: string) => void,
) {
  const card = transcript.find(
    (item): item is TimelineMcpCard => item.kind === "mcp-card" && !item.resolved,
  );
  const cardId = card?.id;
  const openRows = useMemo(
    () => card?.rows.filter((row) => row.state !== "connected" && row.state !== "skipped"),
    [card],
  );
  const showCard = useCallback(() => {
    if (cardId) scrollToItem(cardId);
  }, [cardId, scrollToItem]);
  return { sendBlocked: card !== undefined, openRows, showCard };
}
