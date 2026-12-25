## ADDED Requirements

### Requirement: User-facing brand text lives in one file

The repository SHALL keep every user-facing brand text of the iOS app in `branding/brand.json`, including the app name and the complete App Store text. Consumers SHALL read the file and fill `{appName}` and `{publisher}`. No other tracked code or config file and no tracked path SHALL contain the app name. No tracked path, no file under `branding/` or `apps/site/`, and neither `store.mjs` nor `asc.mjs` SHALL contain "pi-gui".

#### Scenario: The app name appears only in the brand file

- **WHEN** the brand test reads `appName` from `branding/brand.json` and lists the files tracked by git with `git ls-files`
- **THEN** no tracked file other than `branding/brand.json`, outside `openspec/` and `backlog/` and other than `*.md` files, contains `appName`, compared without case
- **AND** no tracked path contains `appName`, compared without case
- **AND** no tracked path, no tracked file under `branding/` or `apps/site/`, and neither `apps/ios/scripts/store.mjs` nor `apps/ios/scripts/asc.mjs` contains "pi-gui", compared without case
- **AND** the same check, given the tracked list plus a probe file `apps/ios/Pi/BrandProbe.swift` in a temporary copy whose content is `let name = "` + `appName` + `"`, fails and names that file
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/brand.test.mjs "the app name appears only in the brand file"`

#### Scenario: A new name in the brand file reaches every surface

- **WHEN** the brand test writes a copy of `branding/brand.json` with `appName` "Zzrename" and `publisher` "Test Publisher" to a temporary folder, and runs on that copy the iOS brand xcconfig writer (`writeBrandConfig`), the store text renderer the upload uses, and the site build (`apps/site/build.mjs --brand <copy> --out <temporary folder>`)
- **THEN** the xcconfig has the line `APP_DISPLAY_NAME = Zzrename`
- **AND** the rendered name, description, review notes and copyright contain "Zzrename" or "Test Publisher" where the brand file has `{appName}` or `{publisher}`, and the rendered copyright is "2026 Test Publisher"
- **AND** `privacy.html`, `support.html` and `index.html` contain "Zzrename"
- **AND** none of these outputs contains the `appName` of the real `branding/brand.json` (read by the test, not written in it), or a `{appName}`, `{publisher}` or `{{` placeholder
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/brand.test.mjs "a new name in the brand file reaches every surface"`
