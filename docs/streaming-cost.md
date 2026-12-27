# Streaming cost

What a streaming reply costs per frame, in a 50-entry thread. See TASK-473.10.

## Phone

| Measure                    | Before | After  |
| -------------------------- | ------ | ------ |
| View bytes                 | 26369  | 17488  |
| Core view build (ms)       | 0.0307 | 0.0341 |
| Swift decode (ms)          | 0.5123 | 0.3762 |
| Renders reaching the shell | 400    | 200    |

## Desktop

| Measure          | Value  |
| ---------------- | ------ |
| Patch build (ms) | 0.0070 |
| Patch apply (ms) | 0.0141 |
| Patch bytes      | 694    |
| Record bytes     | 15145  |

The phone's main thread decodes no streaming frame after the change: socket, timer and storage answers decode off it, and the view is 34 percent smaller. The desktop needs no fix, because its patch path costs far under 1 ms per frame.

Measured on 2026-12-27, Apple M1 Max Mac (medians of repeated runs; the numbers are noisy).
