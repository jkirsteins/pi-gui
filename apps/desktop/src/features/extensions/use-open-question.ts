import { useState } from "react";
import { isQuestionDialog } from "../../../contracts/question-dialogs";
import type { HostUiResponse } from "@pi-gui/session-driver";
import type { ThreadCard } from "../../../contracts/workflow-cards";
import { hostUiResponseKey } from "../../app/actions/action-keys";

export interface OpenQuestion {
  readonly card: ThreadCard;
  readonly key: string;
  readonly ticked: string | undefined;
}

/** The thread's oldest open question and its ticked option. A new card starts unticked. */
export function useOpenQuestion(
  cards: readonly ThreadCard[],
  onRespond: (card: ThreadCard, response: HostUiResponse) => void,
  onShow: (card: ThreadCard) => void,
) {
  const [tick, setTick] = useState<{ readonly key: string; readonly option: string } | undefined>();
  const card = cards.find((entry) => isQuestionDialog(entry.dialog));
  const key = card
    ? hostUiResponseKey(card.owner.workspaceId, card.owner.sessionId, card.dialog.requestId)
    : undefined;
  const openQuestion: OpenQuestion | undefined =
    card && key ? { card, key, ticked: tick?.key === key ? tick.option : undefined } : undefined;
  const onTick = (option: string | undefined) =>
    setTick(key && option !== undefined ? { key, option } : undefined);
  const questionAnswer = openQuestion
    ? { ticked: openQuestion.ticked !== undefined, actionKey: openQuestion.key }
    : undefined;
  const extensionDialogs = { cards, onRespond, onShow, ticked: openQuestion?.ticked, onTick };
  return { openQuestion, extensionDialogs, questionAnswer };
}
