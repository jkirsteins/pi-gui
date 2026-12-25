## ADDED Requirements

### Requirement: Phone access links to the App Store listing

The Phone access section of the desktop's Settings SHALL show a link "Get <appName> for iPhone and iPad" that opens the App Store listing in the default browser, whether phone access is on or off. The app name and the URL SHALL come from `branding/brand.json` at build time; the i18n messages SHALL hold a `{name}` placeholder and no brand name.

#### Scenario: The phone access section links to the App Store listing

- **WHEN** the desktop unit test renders `SettingsPhoneSection` to static markup in English, once with phone access off and once with it on
- **THEN** both show one link whose text is "Get <appName> for iPhone and iPad", with `appName` read by the test from `branding/brand.json`, and whose URL attribute is the brand file's `appStoreUrl`
- **AND** the English and Simplified Chinese messages `settings.general.phoneAccess.appStore.link` contain `{name}` and not `appName`
- **AND** pressing the link calls `openExternal` with `appStoreUrl` (checked on the click handler the component exports or passes, without Electron)
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-store-link.spec.ts -g "the phone access section links to the app store listing"`
