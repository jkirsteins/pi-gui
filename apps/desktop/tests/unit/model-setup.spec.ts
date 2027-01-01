import { expect, test } from "@playwright/test";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { defaultModelReady } from "../../contracts/new-thread";
import { nextModelSetup } from "../../electron/application/model-setup";

type Billing = { readonly plan: boolean; readonly api: boolean };
const NONE: Billing = { plan: false, api: false };
const PLAN: Billing = { plan: true, api: false };
const API: Billing = { plan: false, api: true };

function runtime(
  billing: Readonly<Record<string, Billing>>,
  settings: { defaultProvider?: string; defaultModelId?: string } = {},
): RuntimeSnapshot {
  const providers = ["anthropic", "openai", "openai-codex", "claude-bridge"].map((id) => ({
    id,
    hasAuth: billing[id] !== undefined,
    billing: billing[id] ?? NONE,
  }));
  return { providers, settings } as unknown as RuntimeSnapshot;
}

test("the credentials and the saved default decide whether setup opens", () => {
  const open = [
    runtime({}),
    runtime({ "claude-bridge": PLAN }),
    // A ChatGPT sign-in on openai gives it auth but no billing type.
    runtime({ openai: NONE }),
  ];
  const done = [
    runtime({ anthropic: PLAN }),
    runtime({ anthropic: API }),
    runtime({ openai: API }),
    runtime({ "openai-codex": PLAN }),
    runtime({}, { defaultProvider: "other", defaultModelId: "model" }),
  ];
  for (const entry of open) expect(nextModelSetup(undefined, [entry], [])).toBe("open");
  for (const entry of done) expect(nextModelSetup(undefined, [entry], [])).toBe("done");
  const unknown = { providers: [], settings: {} } as unknown as RuntimeSnapshot;
  expect(nextModelSetup(undefined, [unknown], [])).toBeUndefined();
  expect(nextModelSetup(undefined, [], [])).toBeUndefined();

  // With per-project settings the app-wide default can be saved by pi-gui only.
  const appDefault = { defaultProvider: "other", defaultModelId: "model" };
  expect(nextModelSetup(undefined, [runtime({})], [appDefault])).toBe("done");

  expect(nextModelSetup("done", [runtime({})], [])).toBe("done");
  expect(nextModelSetup("open", [runtime({ anthropic: API })], [])).toBe("open");
});

test("Done needs a default that can send", () => {
  const withDefault = (billing: Billing, model: { available: boolean; scope: string }) =>
    ({
      providers: [{ id: "anthropic", billing }],
      models: [{ providerId: "anthropic", modelId: "claude-haiku-4-5", ...model }],
      settings: {
        defaultProvider: "anthropic",
        defaultModelId: "claude-haiku-4-5",
        defaultBilling: "api",
      },
    }) as unknown as RuntimeSnapshot;
  const on = { available: true, scope: "all" };

  expect(defaultModelReady(withDefault({ plan: true, api: true }, on))).toBe(true);
  expect(defaultModelReady(withDefault(PLAN, on))).toBe(false);
  expect(defaultModelReady(withDefault(NONE, { available: false, scope: "off" }))).toBe(false);
  expect(defaultModelReady(withDefault(API, { available: true, scope: "off" }))).toBe(false);
  expect(defaultModelReady(undefined)).toBe(false);
});

test("a default in a project that is not loaded counts", () => {
  const settings = [{}, { defaultProvider: "other", defaultModelId: "model" }];
  expect(nextModelSetup(undefined, [runtime({})], settings)).toBe("done");
  expect(nextModelSetup(undefined, [runtime({}), runtime({ anthropic: API })], [])).toBe("done");
  expect(nextModelSetup(undefined, [], settings)).toBeUndefined();
});
