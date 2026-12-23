# Balance report and first tuning proposal (Phase 98)

`npm run balance` plays 222 games and writes `docs/BALANCE_REPORT.md`; the targets are in `tools/bench/balance/targets.ts`. This page is about what
to change. Nothing here is applied. Rows: `docs/explore/data/levers98.jsonl` (`tools/bench/balance/lever.ts`).

## What the report shows

- **Freight is the outlier.** A freight train nets about $45,000-60,000 a year on good routes and costs about $30,000. Central Europe has the most
  good farms and logging camps in reach, so a freight-first company there earns about five times what the best company earns elsewhere.
- **Random maps from 1830 start very slowly.** On four of them every likely first line was built (about 60 a map): none paid back within three
  years, the best took 12 or more. 1830 is the preselected start of a random map.
- **Random maps have small towns**: two cities, a fifth towns, the rest villages (median about 4,000 people; Central Europe and Great Britain about 60,000).
- **Hard** is below 40 % of Normal for most starts, and close to nothing from 1900 on.

## Mixes tried

Good player, ten years; real maps seed 1, random maps seeds 1-3 (1830, 1850, 1870, 1900). "Larger towns" = a fifth of a random map's places are cities
and two fifths towns. Profit in 1830 dollars.

| Mix | First line 1.5-3 years | Richest / poorest random start, years 4-5 and 9-10, without 1830 | Central Europe, years 9-10 | Hard at 40-60 % |
|---|---|---|---|---|
| Now | 4 of 8 | 2.7x, 2.4x | $3,810k | 3 of 8 |
| Freight x1.4, larger towns | 3 of 8 | 2.1x, 2.6x | $1,116k | 2 of 8 |
| Freight x1.7, larger towns (Hard: income x0.9) | 3 of 8 | 2.3x, 5.6x | $1,831k | 2 of 8 |
| **Freight x1.4, larger towns, no fare x0.92 and no trips x0.8 (Hard: income x0.9)** | 3 of 8 | **1.5x, 1.4x** | $1,407k | 4 of 8 |

The last one is proposed: it meets the start-year target and removes two of the three hand-set multipliers. First lines in it: Central Europe 1.4 years, Great Britain
2.8, US East 3.7, US West 1.1, random 1830 6.4, 1850 2.6, 1870 3.3, 1900 1.5. No mix rescues random 1830: small towns and the engines of 1830.

## Not settled

- Few games per mix: one on each real map, three per random start. The full report has to confirm it.
- Ten years only. Trips x0.8 was brought in (Phase 69) because companies earned too much by year 16; long games must be checked again.
- Hard from 1900 stays too hard (16 % of Normal, one of three companies bankrupt) even with income x0.9.
- Money goals depend on all of this, so they are set afterwards from the new report.
