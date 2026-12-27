# Streaming cost

What a streaming reply costs per frame, in a 50-entry thread. See TASK-473.10.

## Phone

| Measure                    | Before | After  |
| -------------------------- | ------ | ------ |
| View bytes                 | 26369  | 17488  |
| Core view build (ms)       | 0.0320 | 0.0313 |
| Swift decode (ms)          | 0.3821 | 0.3264 |
| Renders reaching the shell | 400    | 200    |

## Desktop

| Measure          | Value  |
| ---------------- | ------ |
| Patch build (ms) | 0.0070 |
| Patch apply (ms) | 0.0141 |
| Patch bytes      | 694    |
| Record bytes     | 15145  |

The phone's main thread decodes no streaming frame after the change: socket, timer and storage answers decode off it, and the view is 34 percent smaller. The desktop needs no fix, because its patch path costs far under 1 ms per frame.

## Method

Before: commit 1c1b9366a (base 664d21ef4 plus the benchmark, no product change) with the final view_cost.rs workload copied in; median of 5 runs of node apps/ios/scripts/ios.mjs view-cost.

After: this change's final commit, same workload and command; median of 5 runs.

Measured on 2026-12-27, Apple M1 Max Mac.
