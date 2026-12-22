# Second lines: does the map offer any? (Phase 95)

**Yes.** After three years there are many lines worth building next. The bench player missed them because it only looked at towns next to
its own network, bought ore for a mill without coal, or kept buying trains for a full line. No balance number was changed.

## How it was measured
`tools/bench/phase95.ts` plays the bench player (`cautious`, `smart`) for three years, Normal, seed 1. It then builds each promising line on
its own copy of that company, money no object, runs the copy two years without a player and reads the second year. Payback = track +
stations + trains over (the line's trains' profit - upkeep of its track and stations). The better of two train counts is kept.
Rows: `data/phase95.jsonl`.

Limits: one seed; the best 14 town pairs and up to 3 routes per cargo. Pairs overlap (Berlin-Leipzig and Berlin-Dresden share demand), so
they can't be added up. The whole-company column (`companyK`) also carries breakdown luck: about +/-$60k a year in 1870.

## Town pairs (years to pay back)
| Map, start | Best three | Median of 14 | 5 years or less |
|---|---|---|---|
| Central Europe 1840 | 4.3, 5.0, 5.0 | 7.6 | 3 |
| Central Europe 1870 | 2.7, 2.9, 2.9 | 3.7 | 11 |
| Central Europe 1900 | 2.4, 2.7, 2.9 | 3.3 | 13 |
| Great Britain 1870 | 1.5, 1.6, 1.8 | 2.7 | 13 |
| US East 1870 | 2.2, 2.5, 3.7 | 6.8 | 5 |

US West 1870 had no pair in range (10-70 tiles, towns of 3,000+) and only two paying freight lines (8 and 10 years).

## Freight
- Central Europe, best route: grain 2.2 years in 1840, 2.8 in 1870, 4.0 in 1900; wood 2.9, 4.8, 8.9; livestock (with pens) hardly pays
  in 1840, then 3.2 and 6.0.
- **Coal or iron ore alone is a trap.** A Steel Mill needs both. It takes four months' worth of one, then refuses it: a coal line earned
  $23-89k in its first year and lost $4-6k a year after that (1870). With coal and ore together each train earned $55-164k a year
  (`tools/bench/phase95Coal.ts`). The buy window promised $64-164k for the coal train alone.

## Does a player who sees these lines do better?
Same player, five years, seed 1, profit in year 5. "Sees" = `setSeparateLines`: it also weighs pairs of towns away from its network and
skips mills that lack their other input.

| Map, start | As before | Sees them | What it did |
|---|---|---|---|
| Central Europe 1840 | $124k | $286k | Berlin-Dresden, then Leipzig, in years 4-5 |
| Central Europe 1870 | $635k | $1,071k | the same, in year 4 |
| Central Europe 1900 | $458k | $458k | spent $360-500k a year on trains for its full line; never saved the $1M a second line costs |
| Great Britain 1870 | $1,057k | $688k | made its one line longer (five towns) instead of starting a second |

So a second line lifts growth where the player builds one, and the other two runs show the two ways to miss it: more trains on a full
line, and one ever longer line. One seed each, so read the direction, not the exact figures.

## Changed
The buy window counts nothing for cargo a mill will stop taking, and says why: "Steel Mill stops buying without iron ore".

## What this means for the levers
- No extra demand or freight income is needed to make expansion worthwhile.
- 1870 is easier than the bench said: a player who expands makes about $1.1M in year 5. Tone it down against this player.
- 1840 second lines are slow (4-5 years at best), about the pace of its first line (3.6).
