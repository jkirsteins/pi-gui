import { appendFileSync } from "node:fs";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

export default (pi) => {
  const log = (row) => appendFileSync(process.env.LIFECYCLE_TEST_TRACE, JSON.stringify(row) + "\n");
  let requests = 0;
  pi.on("session_before_compact", async (event) => {
    log({ event: "compact", retry: event.willRetry });
    if (event.willRetry) {
      pi.sendUserMessage("A steer queued while compaction is running.", { deliverAs: "steer" });
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  pi.registerProvider("test-local", {
    api: "test-local",
    baseUrl: "http://127.0.0.1:9",
    apiKey: "not-a-key",
    models: [
      {
        id: "local",
        name: "Local",
        reasoning: false,
        input: ["text"],
        cost,
        contextWindow: 128000,
        maxTokens: 4000,
      },
    ],
    streamSimple(model, context, options) {
      const summary = options.cacheRetention === "none";
      const overflow = !summary && process.env.LIFECYCLE_TEST_OVERFLOW === "1" && requests++ === 0;
      if (!summary)
        log({
          event: "request",
          overflow,
          queuedUser: JSON.stringify(context.messages).includes(
            "A steer queued while compaction is running.",
          ),
          taskState: JSON.stringify(context.messages).includes("# Task state\\n- Stage: discuss"),
        });
      const stream = createAssistantMessageEventStream();
      const answer = {
        role: "assistant",
        content: overflow
          ? []
          : [{ type: "text", text: summary ? "The first exchange is complete." : "OK" }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: { ...cost, input: 1, output: 1, totalTokens: 2, cost: { ...cost, total: 0 } },
        timestamp: Date.now(),
        ...(overflow
          ? { stopReason: "error", errorMessage: "maximum context length exceeded" }
          : { stopReason: "stop" }),
      };
      stream.push(
        overflow
          ? { type: "error", reason: "error", error: answer }
          : { type: "done", reason: "stop", message: answer },
      );
      return stream;
    },
  });
};
