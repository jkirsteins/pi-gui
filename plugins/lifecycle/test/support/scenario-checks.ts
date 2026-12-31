const TAKES_LINE = /^\s*-\s*\*\*Takes:\*\*\s*(.+?)\s*$/;
const EXPENSIVE_LINE = /^\s*-\s*\*\*Expensive:\*\*\s*(.+?)\s*$/;
const CHECK_LINE = /^\s*-\s*\*\*Verified by:\*\*\s*`(.+)`\s*$/;

/**
 * Moves each "Verified by" line of old-format fixture specs into a tasks.md `## Scenario checks`
 * section. A check gets the cost line `(about 1 s)`, unless a `- **Takes:** <text>` line follows it
 * (`none` leaves the cost line out) and `- **Expensive:** <why>` adds the expensive mark.
 */
export function splitChecks(specs: Record<string, string>): {
  specs: Record<string, string>;
  tasks: string;
} {
  const out: Record<string, string> = {};
  const found = new Map<
    string,
    Map<string, { scenario: string; command: string; takes?: string; expensive?: string }[]>
  >();
  for (const [capability, text] of Object.entries(specs)) {
    let requirement = "";
    let scenario = "";
    const kept: string[] = [];
    for (const line of text.split("\n")) {
      if (line.startsWith("### Requirement:")) {
        requirement = line.slice(16).trim();
        scenario = "";
      } else if (line.startsWith("#### Scenario:")) {
        scenario = line.slice(14).trim();
      }
      const match = CHECK_LINE.exec(line);
      if (match) {
        const byReq = found.get(capability) ?? new Map();
        const list = byReq.get(requirement) ?? [];
        list.push({ scenario, command: match[1]!.trim() });
        byReq.set(requirement, list);
        found.set(capability, byReq);
        continue;
      }
      const takes = TAKES_LINE.exec(line);
      const expensive = EXPENSIVE_LINE.exec(line);
      if (takes || expensive) {
        const last = [...found.values()]
          .flatMap((m) => [...m.values()])
          .flat()
          .at(-1);
        if (last && takes) last.takes = takes[1]!;
        if (last && expensive) last.expensive = expensive[1]!;
        continue;
      }
      kept.push(line);
    }
    out[capability] = kept.join("\n");
  }
  if (found.size === 0) return { specs: out, tasks: "" };
  let tasks = "## Scenario checks\n";
  for (const [capability, byReq] of found) {
    tasks += `\n### ${capability}\n`;
    for (const [requirement, list] of byReq) {
      tasks += `\n#### ${requirement}\n\n`;
      for (const c of list) {
        tasks += `- ${c.scenario}: \`${c.command}\`\n`;
        const takes = c.takes ?? "about 1 s";
        if (takes !== "none")
          tasks += `  (${takes}${c.expensive ? `, expensive: ${c.expensive}` : ""})\n`;
      }
    }
  }
  return { specs: out, tasks };
}
