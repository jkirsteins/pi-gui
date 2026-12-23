## ADDED Requirements

### Requirement: The privacy and support pages are built from the brand file

`node apps/site/build.mjs [--brand <file>] [--out <dir>]` SHALL fill the placeholders of `apps/site/pages` from the brand file, HTML-escaped, into the output folder (default `target/site`), and SHALL fail when a placeholder is left. The privacy page SHALL state what the app, the relay and the push path handle, as in design Decision 7. The pages SHALL load nothing from another host and SHALL not name pi-gui.

#### Scenario: The pages are built from the brand file

- **WHEN** the site test runs `node apps/site/build.mjs --out <temporary folder>` and reads the output
- **THEN** the folder holds `index.html`, `privacy.html`, `support.html`, `404.html`, `style.css` and `_headers`
- **AND** `privacy.html` has the title "<appName> Privacy Policy" and the headings "Summary", "What stays on your phone", "What goes to your Mac", "What the relay keeps", "Notifications", "Service providers", "Children", "Changes" and "Contact", and names "App Attest", "end-to-end encrypted", "no analytics" and the brand file's `supportEmail`
- **AND** `support.html` has the title "<appName> Support", the headings "Pair your phone", "Try the demo", "If something does not work", "Remove a phone" and "Contact", the `supportEmail` and a link to `/privacy`
- **AND** `index.html` links to `appStoreUrl`, `/support` and `/privacy`
- **AND** no output file contains `{{`, "pi-gui" (any case), `<script`, or an `http` URL other than the brand file's URLs
- **AND** the build exits 1 and names the placeholder when a page in a temporary copy holds `{{unknown}}`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/site/test/site.test.mjs "the pages are built from the brand file"`

### Requirement: The site is a static Worker on its own generic host

`apps/site/wrangler.jsonc` SHALL describe an assets-only Worker named `apps-site` with the custom domain `apps.kirsteins.me`, no `workers.dev` URL and no preview URLs, serving `target/site` with `auto-trailing-slash` and the `404-page` fallback. `_headers` SHALL set `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and a `Content-Security-Policy` that starts with `default-src 'none'` for every path.

#### Scenario: The local Workers runtime serves the pages with their headers

- **WHEN** the site test builds the pages and starts `wrangler dev` for `apps/site` on a free local port (no login, no deploy)
- **THEN** `GET /privacy` and `GET /support` answer 200 with `content-type` `text/html` and bodies equal to the built `privacy.html` and `support.html`
- **AND** both answers have `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and a `Content-Security-Policy` that starts with `default-src 'none'`
- **AND** `GET /` answers 200 with the built `index.html`, and `GET /missing` answers 404 with the built `404.html`
- **AND** `apps/site/wrangler.jsonc` has `name` `apps-site`, the route `apps.kirsteins.me` with `custom_domain` true, `workers_dev` false and `preview_urls` false, and no `main`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/site/test/site.test.mjs "the local Workers runtime serves the pages with their headers"`

### Requirement: The deployed pages are the current repository text

The pages SHALL be deployed to the user's Cloudflare account through the Cloudflare MCP tools (never `wrangler login` or `wrangler deploy` by an agent), and `apps/site/README.md` SHALL record the deploy. `node apps/site/scripts/check-live.mjs` SHALL fail unless the privacy and support URLs of the brand file serve the current build.

#### Scenario: Both live URLs serve the built pages

- **WHEN** `node apps/site/scripts/check-live.mjs` builds the pages into a temporary folder and fetches `privacyUrl` and `supportUrl` of `branding/brand.json` over HTTPS (network needed; this reads the deployed site)
- **THEN** each answers 200 with `content-type` `text/html`, a body equal byte for byte to the built `privacy.html` or `support.html`, and the header `X-Content-Type-Options: nosniff`
- **AND** it prints `ok:` with both URLs and exits 0, and exits 1 naming the URL and the difference otherwise
- **AND** `apps/site/README.md` has a level-2 section "Deployed run" with a date in the form `YYYY-MM-DD`, the words "Cloudflare MCP tools", `apps.kirsteins.me` and a SHA-256 for each built file
- **Verified by:** `node apps/site/scripts/check-live.mjs && node plugins/lifecycle/bin/check.mjs apps/site/test/site.test.mjs "the readme records the deploy"`
