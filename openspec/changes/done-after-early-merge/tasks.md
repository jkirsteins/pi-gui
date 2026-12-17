## 1. Done after an early merge

- [x] 1.1 Write `plugins/lifecycle/test/lifecycle-early-merge.test.ts` with the two tests named in the spec (setup in design.md, "Tests"). Run them. The merged test fails today with "Cannot go from review to done" (and from pr with "Cannot go from pr to done"). The not-merged test passes today.
- [x] 1.2 Change `setStage` in `plugins/lifecycle/extensions/lifecycle.ts` as design decision 1 says. Run the two tests and the whole lifecycle suite (`npm test` in `plugins/lifecycle`). Commit with the OpenSpec change and push.
