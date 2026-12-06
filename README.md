# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/arsnqizhihan-oss/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/arsnqizhihan-oss/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Launch Radar** — a mission-control dashboard for new Solana token launches. It tracks the freshest coins the moment they appear, scores each one 0–100 on a transparent five-part risk screen (liquidity depth, buy share, volume health, age, price stability), flags the dangerous ones (low liquidity, sell-heavy, volume spikes, pumps, dumps), and breaks the flow down by launch venue — pump.fun, PumpSwap, Raydium, Meteora.

The snapshot in this repo is real: 21 launches pulled from the DexScreener public API on 2026-12-06, $1.69M of 24h volume, average risk score 62.9, 15 flagged, 1 graduated to Raydium. Three views ship with it: the board, a protocol detail view, and a low-risk filtered view (score ≥ 65 — 9 of 21 pass).

## Run it

```sh
node main.ts
# then open out/index.html — or serve it:
python3 -m http.server -d out
```

`main.ts` (Node 22+, stdlib only, no network) reads `data/launches.json` + `data/protocols.json` and renders `out/index.html` (board), `out/protocol.html` (protocol detail) and `out/filtered.html` (filtered view). Re-run it any time for a fresh snapshot — same data in, same files out.

## Screenshots

- `screenshots/1-board.png` — the board: radar sweep, hot launches, protocol share, full table
- `screenshots/2-protocol.png` — protocol detail (PumpSwap, the busiest venue)
- `screenshots/3-filtered.png` — filtered view: risk score ≥ 65

## How the risk score works

Five equal legs, 20 points each: **liquidity** (deeper is safer), **buy share** of 24h trades, **volume health** (volume vs market cap), **age** (older is steadier), **price stability** (wild 24h moves cost points). 70+ is LOW RISK, 55–69 is WATCH, under 55 is HIGH RISK. It is a heuristic screen, not investment advice — most new coins fail it, and passing it does not make a coin safe.

---

<sub>Entered on [make.fun](https://make.fun/?ref=bsmh0dcp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
