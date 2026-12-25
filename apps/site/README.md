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

Deployed on 2026-12-23 by an agent through the Cloudflare MCP tools (never `wrangler login` or `wrangler deploy`), on the user's Cloudflare account. Before it, no Worker `apps-site`, no DNS record and no Workers domain for `apps.kirsteins.me` existed. Only the Worker `apps-site` and its domain were added.

1. Built the pages with `node apps/site/build.mjs` into `target/site`.
2. Started an assets upload session for `apps-site` with the manifest of the built files (`_headers` is not an asset). The hash of a file is the first 32 hex digits of the SHA-256 of its base64 text plus its extension, as Wrangler computes it. Uploaded the files the session asked for.
3. Uploaded the Worker with `PUT /accounts/{id}/workers/scripts/apps-site` as an assets-only Worker: only the `metadata` part, with the completion JWT, `html_handling` `auto-trailing-slash`, `not_found_handling` `404-page`, the text of `_headers` (the platform reads it from `assets.config._headers`) and `compatibility_date` `2026-12-01`. No `main_module` and no module part.
4. Turned `workers.dev` and preview URLs off (`POST .../workers/scripts/apps-site/subdomain` with `enabled` and `previews_enabled` false).
5. Attached `apps.kirsteins.me` with `PUT /accounts/{id}/workers/domains` (service `apps-site`, zone `kirsteins.me`, environment `production`).
6. Checked `https://apps.kirsteins.me/privacy` and `/support` with `node apps/site/scripts/check-live.mjs`.

SHA-256 of each built file:

| File           | SHA-256                                                            |
| -------------- | ------------------------------------------------------------------ |
| `404.html`     | `3455fcbc9598a8db23325d37ca0a64e435c117681fcd63aa6fcccf862273b279` |
| `_headers`     | `e5874a3482b7ea44db1ff14d3fd85b15265d4d835141793d110d73033574d6dc` |
| `index.html`   | `82c0ef749adbaef67959a7515f8c741b75016623f4ec00fc5c988e6d6ff23f30` |
| `privacy.html` | `7e440d8792bcfc84ee5b70d779fc69bfb5e41d8189f6457a148986cbeac6b5cd` |
| `style.css`    | `68fad43dca1e68c1149e8e8d42f971006effe8e92daa642c863ff2a5ef1dc4f8` |
| `support.html` | `ac4658aeb0cec5ae5176bc5a62832237303a3e7ef23ef77aff315e02ec3ac9f3` |
