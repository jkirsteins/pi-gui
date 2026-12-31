# Process choice always shown - tasks

## 1. The rule

- [x] 1.1 Unit tests first: `process-choice.spec.ts` for `lifecycleBlock`, and "a project offers Lifecycle before the desktop has loaded its runtime" in `phone-projection.spec.ts`.
- [x] 1.2 `lifecycleBlock` and `LIFECYCLE_BLOCK_TEXT` in `apps/desktop/contracts/new-thread.ts`; the projection and the phone start check use it.

## 2. The desktop surface

- [x] 2.1 `processChoice` in `apps/desktop/contracts/new-thread.ts` gives the two buttons and the reason; `new-thread-view.tsx` draws them, so the view holds no rule.
- [x] 2.2 `core/new-thread-process.spec.ts` checks the disabled state and the reason for Local and for a project without OpenSpec.

## 3. The phone sheet

- [x] 3.1 `NewThreadSheet.swift` always shows "Where" and "Process", disabled with a reason line when they cannot be changed.
