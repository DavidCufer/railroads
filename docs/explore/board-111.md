# Phase 111: something to decide in the middle years

Owner (2026-12-24): "explore ways to make game more interesting."

## What was missing

The first ten years ask a lot: which line, which engine, when to borrow. After that the same good line is built again and again, and nothing in the game
asks a question. Contracts (Phase 45) are the only thing that comes to the player.

## What other games do

- [Railroad Tycoon II](https://www.gog.com/game/railroad_tycoon_2) has managers for hire, each good at something and paid for it, and
  [events one must react to](https://gamespot.com/reviews/railroad-tycoon-ii-review/1900-2532681/).
- [Frostpunk](https://www.pcgamer.com/frostpunk-developers-on-hope-misery-and-the-ultimately-terrifying-book-of-laws) lets the player sign laws; each one solves a
  problem and costs something, and people remember those choices best.
- [Railway Empire](https://pcgamer.com/railway-empire-is-a-mostly-satisfying-management-sim) has rivals and a stock market. SPEC §14 leaves both out, on purpose.

So: a choice now and then with a price on every answer, and a reason to look at a part of the map one would not have looked at.

## The board meeting

Numbers in `src/data/board.ts`. They were sized from the books of 15 whole games of the balance player (ten years; random maps of 1850, 1870 and 1900, and three real
maps), not by playing each course: one changed figure sends such a game down another path, and the results of single games then differ by 20 % either way for no reason.
Of a growing railway's yearly profit, building takes 60 %, running the trains 12 %, land about 8 %, interest 2 %; passengers and mail bring in 1.5 times the
profit, freight 0.3 times.

| Course | Middle railway, share of yearly profit | Least and most it fits |
| --- | --- | --- |
| Passengers first | +6 % | -16 to +16 % |
| Freight first | 0 % | -8 to +24 % |
| Expand | +6 % | -5 to +10 % |
| Tight budget | -3 % | -5 to +11 % |
| Better workshops | 0 %, and fewer trains standing | |
| Friends at the bank | 0 % (these players hardly borrow) | |
| Good neighbours | +3 %, and dearer contracts | -3 to +5 % |

The first draft was worse: "Friends at the bank" and "Tight budget" were bad for nearly everybody, "Passengers first" and "Expand" good for nearly everybody.

## Town events

The same 15 games with and without events: profit of years 6 to 10 higher by 2 % in the middle game, with the usual scatter of single games (from -26 to +28 %). The player does nothing about them; one that
builds or adds trains in time gets more.

The tests that measure one line between two towns (`tests/sim/balanceRoutes.ts`) switch the events off: there every fair would be on the measured line. Their
limits are unchanged. On a railway that small a fair does matter: about a fifth of the time, 1.8 times the travellers.

## The whole balance report with town events

All 316 games again (`docs/bench/phase111-balance.md`; `docs/BALANCE_REPORT.md` is still the one of Phase 109). First line 8 of 8, Hard 8 of 8, every start 10 of 10, random maps 4 of 4, start
years 2 of 2: events do not move the balance. Gold is reached in 11 of 31 games (12 of 31 without events), but only 4 of 9 single counts are on target; why that says little about
the events and something about the goals is in `docs/explore/balance-109.md`. The test players never choose a course, so the report says nothing about the board meetings.
