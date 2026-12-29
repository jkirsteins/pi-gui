---
id: TASK-501
title: Remove the built-in website and its marketing assets
status: To Do
assignee: []
created_date: '2026-12-27T00:01:36Z'
labels:
  - branding
  - cleanup
dependencies: []
priority: medium
type: chore
ordinal: 697000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the project is rebranding (see TASK-102), and the user said on 2026-12-27 that the built-in website is useless for them. Remove it and the assets that exist only for it.

Footprint found during the tracked-files audit (2026-12-27):
- apps/website/ (26 tracked files: Next.js app, public/media/hero.gif 2.3 MB, hero.mp4, hero.webm, hero-poster.webp, palette/review/terminal/threads .webp, og.png, icon.svg).
- Root package.json: the `build` script also builds @pi-gui/website.
- CI: .github/workflows/ci.yml has a `website-build` job (in the required job list near line 19); .github/workflows/release.yml has a "Build website" step.
- scripts/marketing-assets.json and scripts/marketing-assets.test.mjs (run by `pnpm test:guards`) track the website media and where they are referenced.
- README.md lines 15-17 embed apps/website/public/media/hero.gif and link hero.mp4.
- Media capture: root `marketing:media` script -> @pi-gui/desktop `demo:product-media` (apps/desktop/scripts/product-media/capture.media.ts) writes these files. Decide whether the capture tooling and video/ (Remotion showcase, video/public/captures/*.mp4) go too.
- pnpm-workspace.yaml and pnpm-lock.yaml entries for the website package.

Open decision: what the README shows instead of the hero media, and whether video/ and the product-media capture script are removed with it.

Related tasks: TASK-102 (rebrand), TASK-360.54 (App Review: public desktop download and demo video; check it does not rely on the website).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 apps/website is removed from the repository and from the pnpm workspace
- [ ] #2 No CI workflow, root script or guard test builds or checks the website or its media
- [ ] #3 README no longer references removed website media
<!-- AC:END -->
