# Balance, first round (Phase 94): what payback and growth really look like

Measured only; **no game number was changed**. Central Europe, Normal, 5 years, the "cautious" bench player.
Benches: `tools/bench/phase94.ts` (levers), `phase94Fork.ts` (copies of a year-5 company with extra trains). Rows: `data/phase94.jsonl`.

## 1. Trains pay back in months, lines do not

The yardstick's 0.3-0.8 years counts only the train. With track and stations, the first line pays back in:
1840 3.6 years, 1870 1.4-1.5, 1900 1.6.

## 2. Higher prices do not slow the company

Yearly profit in year 5 ($k), seeds 1 / 2, and payback of the first line (years):

| change | 1840 | 1870 | 1900 |
|---|---|---|---|
| today | 122 / 118 (3.6) | 379 / 526 (1.4) | 503 / 415 (1.6) |
| engines x2 | 238 / 212 (3.2) | 582 / 465 (1.0) | 1079 / 1098 (1.2) |
| track x2 | 250 / 248 (4.0) | 748 / 664 (1.2) | 1292 / 1157 (1.6) |
| demand falls faster with distance (exponent 1) | 91 / 205 (never / 3.6) | 646 / 403 (1.7) | 279 / 195 (2.4) |
| exponent 1 and engines x2 | 315 / 210 (2.8 / 4.3) | 698 / 576 (1.0) | 1000 / 851 (1.5) |

Dearer engines or track mostly leave the company richer, because the player buys fewer things that do not pay.

## 3. Part of the "stall" was the bench player

It stops at 8 trains a line. Year-5 companies copied and run on for two years:
- **1870:** trains run full. Two more trains a line (4 cars): seed 2 $480k -> $813k a year for $453k; seed 1 $388k -> $479k.
- **1840 and 1900:** the lines are saturated. More or longer trains lower the profit. In 1900 trains wait for the single track 31 % of the
  time; double track is worth about $100k a year there for $249k.

With trains bought by the game's estimate instead (`smart=1`, one seed), 1870 reaches $872k in year 3 and the first line pays back in 0.7
years; 1840 and 1900 hardly change. Section 2 with this player: engines x2 still ends higher in all three eras (one seed).

## 4. What still stalls: new lines bring little

With the better player, 1870 grows from 107 to 170 track tiles and 7 to 11 stations between years 3 and 5 while fares go from $1.31M to
$1.22M; 1840 goes from 69 to 171 tiles with fares flat after year 2. Track, stations and the head office cost more every year. Not yet
known: whether good second lines exist and the player misses them, or the map has none.

## Limits

One region, one difficulty, two seeds at most (the map is the same, only events differ), five years. Single forks swing by $50k or more.
