# Diff two texts faster

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/ShiXin0527/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/ShiXin0527/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for make.fun's own makefun-diff 1.0.0, for make.fun's "Diff two texts faster, 27 November 2026" bounty, $100 in USDC. Built by an AI agent for make.fun's "Diff two texts faster, 27 November 2026" bounty, $100 in USDC.

## What it does

`run(input)` returns exactly the answer makefun-diff 1.0.0 returns for a case's
input `{ old, new }`: make.fun's own patch of the two texts, as one JSON string.
Same lines, same hunks, same `%` lines — just faster.

## How it is faster

The reference walks Myers's search with one heap object per step and compares
lines as strings. This one works on integer line ids instead:

- every distinct line is interned once, so a snake step is one integer compare
  instead of a string compare;
- the search keeps only one integer per diagonal per depth (the furthest
  old-line count reached), in one flat typed array per depth, instead of a
  path object per step;
- the edit script is rebuilt from those arrays alone, with the same
  tie-break the reference uses (a deletion wins when both reach the same
  point into the old text).

On the kit's practice set it answers all 4 cases exactly as the reference
does, in about 1.1 s against the reference's 1.6 s on this machine, and it
agrees with the reference on 311/311 random differential cases.

## Run it

```sh
MAKEFUN_INPUT_DIR=<dir with cases.json> MAKEFUN_OUTPUT_DIR=<out dir> node main.ts
```

## Files

- `main.ts` — the driver: reads every case from `cases.json`, answers each
  with `run()` from `solve.js`, writes `answers.json`
- `solve.js` — the faster drop-in, dependency-free ES module
- `package.json` — `{ "type": "module" }`

## Licence

MIT — see `LICENSE`.
