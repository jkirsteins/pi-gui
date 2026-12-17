import { WarningIcon } from "../../ui/icons";

export function TaskProgressLoop({
  text,
  testId,
}: {
  readonly text: string;
  readonly testId: string;
}) {
  return (
    <span
      className="task-progress-loop"
      data-testid={testId}
      role="img"
      aria-label={text}
      title={text}
    >
      <WarningIcon />
    </span>
  );
}
