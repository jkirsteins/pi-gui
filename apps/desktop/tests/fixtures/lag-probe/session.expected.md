# pi-gui lag report

Probe overhead: main 0.2%, renderer 0.1% (budget 1%)

Noisy: the machine was busy

## Recording

- File: session.jsonl
- App 1.0.1, Electron 37.10.3, darwin, 10 cores
- Length: 30 s

## Machine load

- Samples: 3 (1 busy)
- 1-minute load average: median 4, max 18 on 10 cores
- Whole machine CPU: median 35%, max 85%
- pi-gui CPU: median 12%, max 15%
- Other programs CPU: median 20%, max 73%

## Main process

Main process: 4 blocks, 700 ms blocked in total

- Machine calm: 2 blocks, 420 ms
- Machine busy: 2 blocks, 280 ms

### Largest sources of lag

| Source               | Blocks | Total ms | p50 ms | p95 ms | Max ms |
| -------------------- | ------ | -------- | ------ | ------ | ------ |
| state.push           | 3      | 370      | 100    | 250    | 250    |
| (untagged)           | 4      | 260      | 20     | 160    | 160    |
| driver:createSession | 2      | 70       | 30     | 40     | 40     |

Event-loop delay in main: p50 2 ms (median of summaries), p99 40 ms (worst summary), max 300 ms

### Busiest sections (own time per summary interval)

| Section                   | Calls | Total ms | Max ms |
| ------------------------- | ----- | -------- | ------ |
| state.push                | 200   | 450      | 250    |
| driver:createSession      | 3     | 90       | 40     |
| ipc:pi-gui:select-session | 5     | 35       | 12     |

## Renderer

Renderer: 2 blocks, 240 ms blocked in total

- Machine calm: 1 block, 150 ms
- Machine busy: 1 block, 90 ms

### Largest sources of lag

| Source          | Blocks | Total ms | p50 ms | p95 ms | Max ms |
| --------------- | ------ | -------- | ------ | ------ | ------ |
| render:timeline | 2      | 170      | 50     | 120    | 120    |
| (untagged)      | 2      | 40       | 10     | 30     | 30     |
| render:sidebar  | 1      | 30       | 30     | 30     | 30     |

### Busiest sections (own time per summary interval)

| Section                  | Calls | Total ms | Max ms |
| ------------------------ | ----- | -------- | ------ |
| render:timeline          | 80    | 300      | 120    |
| render:sidebar           | 60    | 90       | 30     |
| ipc:pi-gui:state-changed | 50    | 40       | 9      |

## Slow frames

2 frames of 50 ms or more, 180 ms in total (p50 90 ms, max 120 ms). Script 130 ms, style and layout 40 ms.

## Slow interactions

| Event                   | Count | p50 ms | Max ms | Max input delay ms | Max processing ms |
| ----------------------- | ----- | ------ | ------ | ------------------ | ----------------- |
| click on sidebar-toggle | 1     | 130    | 130    | 20                 | 100               |
| keydown on composer     | 1     | 180    | 180    | 40                 | 130               |

## Typing and hover

| Run           | Slow key presses | Key median ms | Slow hovers | Hover median ms |
| ------------- | ---------------- | ------------- | ----------- | --------------- |
| session.jsonl | 1                | 180           | 0           | -               |
