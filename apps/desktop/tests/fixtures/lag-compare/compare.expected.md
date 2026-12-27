# pi-gui lag comparison

- Before: runs (label fixture, commit abc1234, 3 runs)
- After: after (label after, commit def5678, 1 run)

Each value is the median of a side's runs.

## Totals

| Measure             | Before | After | Change         |
| ------------------- | ------ | ----- | -------------- |
| Main blocked ms     | 600    | 250   | -350, -58.3%   |
| Renderer blocked ms | 200    | 1340  | +1140, +570.0% |
| Slow interactions   | 0      | 2     | +2             |

## Main process

Untagged: 50 -> 20 ms (-30, -60.0%)

| Tag                          | Status | Count                | Total ms                  | p95 ms                    | Max ms                    |
| ---------------------------- | ------ | -------------------- | ------------------------- | ------------------------- | ------------------------- |
| state.push                   |        | 1 -> 1 (0)           | 280 -> 140 (-140, -50.0%) | 280 -> 140 (-140, -50.0%) | 280 -> 140 (-140, -50.0%) |
| session-event:assistantDelta | gone   | 1 -> 0 (-1, -100.0%) | 270 -> 0 (-270, -100.0%)  | 270 -> 0 (-270, -100.0%)  | 270 -> 0 (-270, -100.0%)  |
| ipc:pi-gui:get-turn-changes  | new    | 0 -> 1 (+1)          | 0 -> 90 (+90)             | 0 -> 90 (+90)             | 0 -> 90 (+90)             |
| (untagged)                   |        | 2 -> 2 (0)           | 50 -> 20 (-30, -60.0%)    | 30 -> 10 (-20, -66.7%)    | 30 -> 10 (-20, -66.7%)    |

## Renderer

Untagged: 40 -> 20 ms (-20, -50.0%)

| Tag             | Status | Count         | Total ms                | p95 ms                  | Max ms                  |
| --------------- | ------ | ------------- | ----------------------- | ----------------------- | ----------------------- |
| render:sidebar  | new    | 0 -> 20 (+20) | 0 -> 1240 (+1240)       | 0 -> 60 (+60)           | 0 -> 100 (+100)         |
| render:timeline |        | 1 -> 1 (0)    | 160 -> 80 (-80, -50.0%) | 160 -> 80 (-80, -50.0%) | 160 -> 80 (-80, -50.0%) |
| (untagged)      |        | 1 -> 1 (0)    | 40 -> 20 (-20, -50.0%)  | 40 -> 20 (-20, -50.0%)  | 40 -> 20 (-20, -50.0%)  |

## Slow interactions

| Interaction         | Status | Count       | p50 ms          |
| ------------------- | ------ | ----------- | --------------- |
| keydown on composer | new    | 0 -> 2 (+2) | 0 -> 130 (+130) |
