## 1. Estimate logic

- [x] 1.1 Write `apps/desktop/tests/unit/plan-limit-estimate.spec.ts` with one test per scenario of "Run-out estimate from the average pace" and "No estimate when the pace cannot be trusted or known", titled exactly as the scenarios' `-g` names
- [x] 1.2 Add `apps/desktop/src/features/conversation/plan-limit-estimate.ts` with the pure estimate function described in design.md and make the unit tests pass

## 2. Hover card

- [ ] 2.1 Write `apps/desktop/tests/core/context-meter-plan-limits.spec.ts`: inject a `sessionUpdated` event whose snapshot usage has context and plan limits, hover the context meter, and assert the four card scenarios by their exact `-g` names
- [ ] 2.2 Render the estimate line under each plan limit in `context-meter.tsx`, with `data-tone="warning"` on the runs-out line and its style in `context-meter.css`, and make the core tests pass

## 3. Wrap-up

- [ ] 3.1 Run `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm lint`, and fix what they report
