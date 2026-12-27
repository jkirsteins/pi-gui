/** While a thread selection waits for main, the composer keeps its text and sends or stops nothing. */
export const keepText = () => undefined;

export const holdEnter = (event: { key: string; preventDefault(): void }) => {
  if (event.key === "Enter") event.preventDefault();
};
