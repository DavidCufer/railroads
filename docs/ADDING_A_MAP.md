# Adding a map, and balancing it

Since Phase 109 nobody sets a map's money by hand. Every map has its own level of fares and freight rates, so that a rich map and a poor one offer about
the same game, and its money goals are read off whole games played on it. One command measures both.

## A new real-world map

1. Write `tools/mapgen/regions/<id>.ts` and add it to `tools/mapgen/index.ts`; run `npm run mapgen` (it writes `src/data/regions/<id>.json`).
2. Add the id to `REGION_IDS` (`src/sim/regions/types.ts`) and the file to `src/sim/regions/index.ts`.
3. Describe it in `src/ui/strings.ts` (`regionDescriptions`).
4. Choose its goals in `REGION_GOALS` (`src/data/goals.ts`): which kind and by which year. A money goal takes its amount from `measured("<id>", "gold")`.
5. Run `npm run balance:map -- <id>`. It

   - plays ten years at up to seven different rate levels, twice each, and finds the level at which the map earns what every map should
     (`TARGETS.mapProfit`, `tools/bench/balance/targets.ts`);
   - moves the level if the best first line would then pay back too fast or too slowly (`TARGETS.firstLinePayback`);
   - plays six long games to the last money goal's year and sets gold to what the middle one reaches, silver to three quarters of that (`--goals` runs
     only this step). The report judges the goals on six other games;
   - sets how much more or less Hard pays on this map, so that Hard gives 40 to 60 % of Normal's profit (`--hard` runs only this step);
   - plays the map once more as a new game would be and says "ok" or "OFF" for each target;
   - writes the result to `src/data/mapBalance.json`. Never edit that file by hand.

   It can be stopped and started again; finished games are kept in `docs/bench/calibration.jsonl`.
6. Run `npm run balance`. Only the new map's games are played; the report (`docs/BALANCE_REPORT.md`) lists it with the others.

Steps 5 and 6 cannot be forgotten: `tests/sim/mapBalance.test.ts` fails for a map without figures, and also when a map's file has changed since it was
measured. It names the command to run.

## "OFF"

The command keeps rates between x0.55 and x1.6 (`RATE_MIN`, `RATE_MAX`). A map that is still off there is a map problem, not a rate problem: too few
towns within 350 km of each other, or too many. Change the map (more or fewer towns, their sizes, the start year) and run it again.

## Random maps

They cannot be played beforehand. `travelValue` (`src/sim/economy/mapRating.ts`) rates a map when it is made: what people travelling between its twelve
largest towns would pay in a year. Its rates follow from that rating against the start year's usual one (`randomMapRate`, `src/data/mapRates.ts`).
`npm run balance:map -- random` (or `random:1870` for one start) measures the usual ratings and the gold goals and checks them on twelve maps they were
not set on.

Their long games run the fifty years a player has until gold is due, eight for every start; the report judges the goals on twelve other maps.

## Reading the gold figures

A goal is set to what the middle game reaches, so about half of the games should reach it. With six or twelve games a single map's count can miss the wanted
third to two thirds by luck alone; the report then says "off, could be luck". Look at the figure for all maps together, and at "middle game" (its best year as
a share of the goal: near 100 % is right). A goal that is plainly "off" is wrong.

To correct one, do not just set it again on the same games: add the map to `SECOND_ROUND` (`tools/bench/balance/targets.ts`; a region, or `random/1850`), move
its judging games (the rows `free/<map>/...`) from `docs/bench/balance.jsonl` to `docs/bench/calibration.jsonl`, and run `npm run balance:map -- <map> --goals`.
The goal then comes from twice as many games, and `npm run balance` judges it by games not played before. After a change of the economy, when all games are
played again, the list can be emptied.

## After a change of the economy, trains or costs

1. `npm run balance`. All targets met: done.
2. Every map off the same way: the change moved the whole game. Undo it with a general number, or accept it and go to 3.
3. `npm run balance:map -- all` (several hours on four cores, most of it for the long games; it can be stopped and started again), then `npm run balance`.
