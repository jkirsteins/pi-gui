/** While a thread selection waits for main, the composer keeps its text and sends or stops nothing. */
export const keepTextWhileSwitching = () => undefined;

export const holdEnterWhileSwitching = (event: { key: string; preventDefault(): void }) => {
  if (event.key === "Enter") event.preventDefault();
};
