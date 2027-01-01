import { randomUUID } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";

interface Job {
  id: string;
  run: number;
  prompt: string;
}

/** Sends every prompt to the gate model the way `gateAgent` in extensions/lifecycle.ts does. */
export default function (pi: any) {
  pi.registerCommand("spec-skip-eval", {
    description: "Runs the jobs of spec-skip.live.mjs",
    async handler(_args: string, ctx: any) {
      const { jobs, model, effort, parallel } = JSON.parse(
        readFileSync(process.env.LIVE_JOBS!, "utf8"),
      ) as { jobs: Job[]; model: string; effort: string; parallel: number };
      const slash = model.indexOf("/");
      const target = ctx.modelRegistry.find(model.slice(0, slash), model.slice(slash + 1));
      if (!target) throw new Error(`model ${model} is not available`);
      let next = 0;
      await Promise.all(
        Array.from({ length: parallel }, async () => {
          while (next < jobs.length) {
            const job = jobs[next++]!;
            const started = Date.now();
            let line: Record<string, unknown>;
            try {
              const response = await ctx.modelRegistry.complete(
                target,
                {
                  messages: [
                    {
                      role: "user",
                      content: [{ type: "text", text: job.prompt }],
                      timestamp: Date.now(),
                    },
                  ],
                },
                { reasoning: effort, cacheRetention: "none", sessionId: randomUUID() },
              );
              const reply = response.content
                .filter((part: { type: string }) => part.type === "text")
                .map((part: { text: string }) => part.text)
                .join("\n");
              line = {
                reply,
                usage: response.usage,
                model: response.model,
                ...(response.errorMessage ? { error: response.errorMessage } : {}),
              };
            } catch (error) {
              line = { error: error instanceof Error ? error.message : String(error) };
            }
            appendFileSync(
              process.env.LIVE_LOG!,
              `${JSON.stringify({ id: job.id, run: job.run, ms: Date.now() - started, ...line })}\n`,
            );
          }
        }),
      );
    },
  });
}
