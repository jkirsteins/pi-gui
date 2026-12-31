import assert from "node:assert/strict";
import test from "node:test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import { SessionSupervisor } from "../dist/index.js";
import { createPlanLimitsExtension } from "../dist/session-usage.js";

type Report = {
  provider: string;
  model: string;
  state: "refused" | "extraUsage" | "plan" | "served";
};

function setup() {
  const ref: SessionRef = { workspaceId: "workspace", sessionId: "session" };
  const record = {
    ref,
    workspace: { workspaceId: "workspace", path: "/synthetic/workspace" },
    title: "Limit run",
    status: "idle",
    updatedAt: new Date().toISOString(),
    runningRunId: "run",
    cancellationRequested: false,
    billingHolder: {},
    queuedMessages: [],
    taken: [],
  };
  const supervisor = new SessionSupervisor() as unknown as {
    mapAgentEvent(input: typeof record, event: unknown): SessionDriverEvent[];
    recordProviderLimit(
      input: typeof record,
      ref: SessionRef,
      provider: string,
      report: Report | undefined,
    ): void;
    queueDriverEvents(): void;
  };
  supervisor.queueDriverEvents = () => undefined;
  const report = (state: Report["state"], provider: string) =>
    supervisor.recordProviderLimit(record, ref, provider, { provider, model: "m", state });
  const run = (outcome: "failed" | "cancelled") => {
    record.runningRunId = "run";
    supervisor.mapAgentEvent(record, { type: "agent_start" });
    if (outcome === "cancelled") {
      record.cancellationRequested = true;
      supervisor.mapAgentEvent(record, {
        type: "agent_end",
        messages: [{ role: "assistant", stopReason: "aborted", errorMessage: "aborted" }],
      });
    } else {
      supervisor.mapAgentEvent(record, {
        type: "agent_end",
        messages: [{ role: "assistant", stopReason: "error", errorMessage: "429 rate limit" }],
      });
    }
    return supervisor.mapAgentEvent(record, { type: "agent_settled" });
  };
  const failure = (events: SessionDriverEvent[]) => {
    const failed = events.find((event) => event.type === "runFailed");
    assert.ok(failed && failed.type === "runFailed", "the run failed");
    return failed;
  };
  return { report, run, failure, supervisor, record };
}

await test("a failed run names the provider only when its last response was refused", () => {
  const { report, run, failure } = setup();

  report("refused", "anthropic");
  assert.equal(failure(run("failed")).limitProvider, "anthropic");

  assert.equal(failure(run("failed")).limitProvider, undefined, "the next run starts clean");

  report("refused", "anthropic");
  report("served", "openai-codex");
  assert.equal(failure(run("failed")).limitProvider, undefined, "a later served response wins");

  report("refused", "anthropic");
  run("cancelled");
  assert.equal(failure(run("failed")).limitProvider, undefined, "a cancelled run consumes it");
});

await test("an unclassified response after a refusal clears the tag", async () => {
  const { run, failure, supervisor, record } = setup();
  let respond: (event: unknown, context: unknown) => void = () => undefined;
  await createPlanLimitsExtension({
    workspace: { workspaceId: "workspace", path: "/synthetic/workspace" },
    readings: new Map(),
    onPlanLimits: () => undefined,
    onProviderLimit: (ref, provider, report) =>
      supervisor.recordProviderLimit(record, ref, provider, report),
  })({ on: (_name: string, handler: typeof respond) => (respond = handler) } as never);
  const context = {
    model: { provider: "openai", id: "m" },
    modelRegistry: { isUsingOAuth: () => false },
    sessionManager: { getSessionId: () => "session" },
  };
  const send = (status: number) =>
    respond({ type: "after_provider_response", status, headers: {} }, context);

  send(429);
  send(500);
  assert.equal(failure(run("failed")).limitProvider, undefined, "a later 500 wins");

  send(429);
  assert.equal(failure(run("failed")).limitProvider, "openai", "the hook path tags a refusal");
});
