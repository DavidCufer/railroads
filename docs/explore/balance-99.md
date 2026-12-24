# Balance tuned together (Phase 99)

The mix proposed in `balance-98.md`, applied with the owner's OK (2026-12-23) and measured with the full report (222 games) before and after.

| Target | Before | After |
|---|---|---|
| First line pays back in 1.5-3 years | 4 of 10 | 4 of 10 |
| Hard earns 40-60 % of Normal | 2 of 10 | 6 of 10 |
| Start years within 2x of each other (1830 random counted before, not after) | 0 of 2 | 2 of 2 |
| Gold reached in about half of games | 2 of 6 | 6 of 6 |

Without 1830 the "before" ratios were 1.8x (years 4-5) and 2.2x (years 9-10), so 1 of 2; after, 1.5x and 1.3x.

## What changed

- `FREIGHT_RATE_FACTOR` 2 -> 1.4; `PASSENGER_FARE_FACTOR` 0.92 and `TRIPS_GAME_SCALE` 0.8 removed.
- Random maps: a fifth of the places are cities, two fifths towns; 1850 is preselected, 1830 is marked expert.
- Hard: income 10 % lower instead of 20 %, and Normal's starting cash from 1900 (1900: 5 % -> 56 % of Normal).
- Goals: Great Britain gold $2.9M profit by 1865 (was $1.0M), Central Europe gold $6.1M by 1875 (was $1.1M), US West silver $1.2M revenue by
  1880 (was $1.9M). Each is reached in time by two of the map's three report games.

## How the goals were set

`docs/explore/data/goalgames99.jsonl`: three games a map to the goal's year, still with the old goals. Reaching a goal pays a land credit, so
companies that passed the old low gold early grew a little faster than they do now (Central Europe's best years were $7.0M, $6.1M, $5.9M there and
$6.4M, $6.2M, $5.0M with the new goal). The amounts hold in both.

A profit goal counts the deadline year itself: the game books it on 1 January of the next year (`tests/sim/goals/deadlineYear.test.ts`). The
report's bots stop on 31 December, so `reachedInTime` reads the year off the profits; before that fix the report showed 0 of 3 and 1 of 3.

## Still off

- First lines: too fast in Central Europe (1.4 years), US West (1.1) and random 1900 (1.3); too slow in US East (3.8), random 1830 (5.6) and 1930 (4.0).
- Hard in 1930 and 1950: the good player earns nothing in four of six games, even with the extra cash. Both starts are marked expert.
- Hard in Great Britain and US East is a little mild (66 %).
