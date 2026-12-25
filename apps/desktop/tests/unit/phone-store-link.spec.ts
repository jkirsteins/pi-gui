import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { PhoneAccessState } from "../../contracts/desktop-state";
import { openAppStoreLink } from "../../src/features/settings/app-store-link";
import { en } from "../../src/i18n/messages/en";
import { zhCN } from "../../src/i18n/messages/zh-CN";

const jiti = createJiti(__filename, {
  jsx: { runtime: "automatic" },
  fsCache: false,
  moduleCache: false,
});
// The component is loaded through jiti so it shares one React with the server renderer.
let renderToStaticMarkup: typeof import("react-dom/server").renderToStaticMarkup;
let createElement: typeof import("react").createElement;
let SettingsPhoneSection: typeof import("../../src/features/settings/settings-phone-section").SettingsPhoneSection;
test.beforeAll(async () => {
  ({ renderToStaticMarkup } =
    await jiti.import<typeof import("react-dom/server")>("react-dom/server"));
  ({ createElement } = await jiti.import<typeof import("react")>("react"));
  ({ SettingsPhoneSection } = await jiti.import<
    typeof import("../../src/features/settings/settings-phone-section")
  >("../../src/features/settings/settings-phone-section"));
});

const brand = JSON.parse(
  readFileSync(path.join(__dirname, "..", "..", "..", "..", "branding", "brand.json"), "utf8"),
) as { appName: string; appStoreUrl: string };

function phoneAccess(enabled: boolean): PhoneAccessState {
  return {
    enabled,
    status: enabled ? "connected" : "off",
    relayUrl: "wss://relay.example",
    phone: null,
    awaiting: null,
  } as unknown as PhoneAccessState;
}

function render(enabled: boolean): string {
  return renderToStaticMarkup(
    createElement(SettingsPhoneSection, {
      phoneAccess: phoneAccess(enabled),
      onSetPhoneAccessEnabled: () => undefined,
      onSetRemoteRelayUrl: async () => ({ kind: "skipped" }),
      onCreatePhonePairing: async () => ({ kind: "skipped" }),
      onCancelPhonePairing: () => undefined,
      onRevokePhone: () => undefined,
    }),
  );
}

test("the phone access section links to the app store listing", async () => {
  for (const enabled of [false, true]) {
    const html = render(enabled);
    const links = [...html.matchAll(/<a [^>]*data-url="([^"]*)"[^>]*>([^<]*)<\/a>/g)];
    expect(links).toHaveLength(1);
    expect(links[0]?.[2]).toBe(`Get ${brand.appName} for iPhone and iPad`);
    expect(links[0]?.[1]).toBe(brand.appStoreUrl);
    expect(html).toContain(`href="${brand.appStoreUrl}"`);
  }

  const key = "settings.general.phoneAccess.appStore.link";
  for (const messages of [en, zhCN] as Record<string, string>[]) {
    expect(messages[key]).toContain("{name}");
    expect(messages[key]?.toLowerCase()).not.toContain(brand.appName.toLowerCase());
  }

  const opened: string[] = [];
  openAppStoreLink(async (url) => {
    opened.push(url);
  });
  expect(opened).toEqual([brand.appStoreUrl]);
});
