# Toning down 1870 (Phase 96)

**Option D was chosen (owner, 2026-12-23) and applied.** The text below is the measurement it was picked from; "today" means before.

## 1. It is 1860-1880, not only 1870

The bench player now plays every era alike: it holds a line to three trains while it saves for the next line, and to three towns
(`separate=1`). Normal, seed 1, mean profit of years 4-5 in 1830 dollars ($k):

| Start | 1840 | 1860 | 1870 | 1880 | 1900 |
|---|---|---|---|---|---|
| Central Europe | 252 | 1,803 | 1,268 | 898 | 531 |
| Great Britain | 980 | 1,286 | 1,330 | 808 | 692 |

**Cause:** `TRIPS_PER_HEAD_ANCHORS` triples between 1850 and 1860 and is flat after that, while real fares fall slowly, wages are still low
and engines light. Real British travel did not jump: about 1.5 journeys a head in 1845, 5.6 in 1860 and 28 in 1900.

## 2. Options (trips per head a month)

| | 1850 | 1860 | 1870 | 1880 | 1900 |
|---|---|---|---|---|---|
| Today | 0.0113 | 0.0338 | 0.0335 | 0.0333 | 0.0327 |
| B steady | 0.0113 | 0.0156 | 0.0199 | 0.0241 | 0.0327 |
| **D by 1880** | 0.0113 | 0.0165 | 0.0220 | 0.0332 | 0.0327 |
| E mild | 0.0113 | 0.0220 | 0.0270 | 0.0332 | 0.0327 |

A (0.0215 / 0.0250 / 0.0285) and C (fares cut by about 30 % instead) were tried too; see the rows.

Good player, same measure ($k), seeds 1 / 2:

| | 1860 Central Europe | 1860 Britain | 1870 Central Europe | 1870 Britain |
|---|---|---|---|---|
| Today | 1,803 / 1,839 | 1,286 / 1,811 | 1,268 / 1,292 | 1,330 / 1,177 |
| B | 642 / 555 | 567 / 531 | 664 / 651 | 418 / 571 |
| **D** | 762 / - | 650 / - | 766 / 839 | 705 / 706 |
| E | 865 / 1,066 | 1,530 / 955 | 889 / 1,105 | 959 / 1,550 |

Simple player (the canary's, 1870, six small random maps, two years, mean net worth per dollar of start cash / profit of both years):
today 0.71 / $194k, D 0.56 / $34k, E 0.56 / $57k. The same player gets 0.59 / $71k in 1840 and 0.68 / $131k in 1900.

## 3. What D breaks

- `balancePassengers` "1860s: passengers lead coal by 1.2-3.5x": 0.82 (E: 1.05, B: 0.76). Any real cut breaks it.
- `canary` 1870 Hard: two-year profit $223k against $39k +/- $90k. The bot picks another first line on that one map, which happens to do better.
- `canary` "Hard is harder than Normal" per dollar of start cash, 1870. Over six small maps the two are level (0.56 / 0.56; today 0.56 /
  0.71). On the real maps over five years Hard stays behind: $2.0 against $3.0 per dollar in Central Europe, $1.9 against $2.7 in Britain.
- A and B also lose Silver Rush (1880) with its reference plan. D and E keep it.

Unchanged by D: starts in 1840 (first ten years identical) and practically 1880 and later. No company went bankrupt.
The 1870 goal amounts come from an older bench player's medians and have not been re-benched for D.

## Limits
One or two seeds; five years; the two seeds share the map. A single run moves by several hundred thousand dollars (E, Britain).

## 4. After D: are the money goals still reachable?

Player that builds second lines (`smart=1 separate=1`), Normal, seed 1; rows in `data/goalreach96.jsonl`. Goal amounts are unchanged.

| Goal | With D | Before D |
|---|---|---|
| Central Europe gold, profit $1.1M by 1875 (start 1840) | 1853 | not run |
| Great Britain gold, profit $1.0M by 1865 (start 1830) | 1864, the last year | 1852 |
| US East silver, revenue $1.9M by 1880 (start 1830) | 1854 | not run |
| US West silver, revenue $1.9M by 1880 (start 1860) | no: $0.72M in 1879 (seed 2: $0.36M) | no: $0.85M (seed 2: $0.35M) |
| US West gold, revenue $2.3M by 1900 (start 1860) | no: $1.36M at best | not run |

US West was out of reach before D: few towns lie near enough to each other, and its goals come from Central Europe medians.

**US West, four games of 40 years** (Phase 97; seeds 1-4, start 1860). Best yearly revenue: by 1879 $0.72M, $0.36M, $0.68M and a
bankruptcy in 1879; by 1900 $1.36M, $0.84M, $1.23M. Silver at $0.62M is reached in two of four games; so would gold at $1.2M be.
