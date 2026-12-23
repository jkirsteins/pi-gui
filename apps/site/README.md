# Site

The privacy policy and support pages of the iOS app, as a static Worker `apps-site` on `apps.kirsteins.me`. The text comes from `branding/brand.json`; no page names the app itself.

## Commands

```sh
node apps/site/build.mjs [--brand <file>] [--out <dir>]   # fills pages/ into target/site
pnpm --filter site test                                    # build test and local Workers runtime test (wrangler dev)
node apps/site/scripts/check-live.mjs                      # fails unless the live URLs serve the current build
```

`pnpm --filter site run deploy` builds and runs `wrangler deploy`, for anyone who hosts the site on their own account. The deploy of this repository's site was done once through the Cloudflare MCP tools (see "Deployed run"), never with `wrangler login`.

## Pages

`/` (index), `/privacy`, `/support` and a `404` page. `_headers` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and a Content-Security-Policy with `default-src 'none'`. Pages load nothing from another host.

## Deployed run
