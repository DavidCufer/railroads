# Phase 109: balancing every map, once and for all

Owner (2026-12-24): "think big, how can we make this better? How to fix this balance once and for all? And when we introduce new map it should be easy to
get the right balance for it. How do people usually do it for other games? Maybe do some research first. And then decide on a way."

## How other games do it

- **Let players choose, and accept the rest.** [OpenTTD](https://wiki.openttd.org/en/Manual/Game%20Mechanics/Cargo%20income) pays by cargo, amount,
  distance and time, the same everywhere; how rich a map is, is luck. [One of its own developers' essays](https://wiki.openttd.org/en/Community/Essays/fonsinchen's%20Alternate%20Economy)
  is about the money getting too easy.
- **Prices that differ from place to place.** [Railroad Tycoon 3](https://en.wikipedia.org/wiki/Railroad_Tycoon_3) has a price for each cargo at each place.
- **Even out the map before the game starts.** Civilization IV makes a random map and then runs
  [a list of "normalize" steps](https://samiam.org/Civ4/MapScript.reference.part2.html) over the starting places: more food here, fewer hills there.
- **Test every generated map and throw bad ones away.** [Cogmind](https://www.moddb.com/games/cogmind/news/roguelike-level-design-addendum-procedural-layouts).
- **Let bots play before people do.** King trained a player on people's games to
  [predict how hard a new level will be](https://www.gwern.net/doc/reinforcement-learning/imitation-learning/2018-gudmundsson.pdf) ([also](https://arxiv.org/pdf/2007.01137)).
- **Set targets, simulate, tune, repeat.** [Metrics-driven design of Slay the Spire](https://gdconf.com/news/learn-slay-spires-successful-metrics-driven-approach-game-balancing-gdc-2019);
  automatic versions in [arXiv 2006.04419](https://arxiv.org/pdf/2006.04419) and [2503.18748](https://arxiv.org/pdf/2503.18748).

Prices by place would be another game, and data from thousands of players we do not have. The rest fits, and we already had half of it: targets and a
bot (Phase 98). What was missing: the targets were met by changing numbers for *everybody* until the middle map was right, so every change for one map
moved all others, and nothing looked at a single map.

## What we do

1. **A rate level for each map.** Fares and freight rates on a map are multiplied by one number, shown on the Finance panel. It is one
   place in the code (`computeRevenue`) and changes no other map.
2. **Real maps are measured, random maps are rated.** `npm run balance:map` plays a real map at seven levels and takes the one that gives what every map
   should. A random map is rated when it is made.
3. **Goals follow the map**: the same command sets the money goals from long games at that level.
4. **The report judges every map**, and a test fails if a map was never measured or has changed since.

How to add a map: `docs/ADDING_A_MAP.md`.

## First, the measuring had to be right

Looking at single games instead of medians showed four things that had been bending the numbers.

- **Trains could freeze for good (the game).** At junctions trains let each other go first by order of arrival; on a busy double line with branches they
  ended up in each other's queues, and the check for such rings counted only trains standing dead still, not those creeping. In a test of random small
  networks a quarter to a third froze for ever within 500 days. Now a train that only yields out of politeness checks once a day whether it is in
  such a ring, a real ring is broken after a week instead of a month, and creeping counts as standing. None of 61 networks froze
  (`tests/sim/trains/gridlock.test.ts`). One map's main line earned $49k a year before and $4.2M after.
- **Trains of one line ran in convoys (the game).** Two trains bought together stayed together, and the second carried nobody. Passenger trains
  that serve the same stops now keep a gap at the ends of their line (`TIMETABLE_GAP_SHARE`), unless the player has set one.
- **A train without orders blocked its platform for ever (the game).**
- **The test player saw a third of the passengers** (a mistake since Phase 98), never built a line of more than two stops, and hoarded money when a shed
  could not be built.

So the old figures described a weaker player on railways that jammed.

## Results

A good player's yearly profit over the first ten years, in 1830 dollars. The target is $800k; "ok" is half to double of it.

| Map | Before (rate 1) | Rate level | After | First line pays for itself after |
| --- | --- | --- | --- | --- |
| American West | $252k | x1.49 | $677k | 1.5 years |
| Eastern United States | $1,039k | x0.97 | $882k | 2.1 years |
| Great Britain | $1,999k | x0.85 | $661k | 2.8 years |
| Central Europe | $3,860k | x0.62 | $1,182k | 3.0 years |

The richest real map paid 15 times as much as the poorest; now 1.8 times. Nobody goes bankrupt. ("Before" is with the repaired game and the better test player: Britain and Central
Europe were so rich because a little more pay early on lets a player grow much faster, which is also why a change of 40 % in the rates changes the profit so
much.)

Random maps, on twelve maps per start year that were not used for setting the numbers:

| Start | Middle map | Within half to double of the target | Spread between maps (log), before -> after |
| --- | --- | --- | --- |
| 1870 | ok | 12 of 12 | 0.70 -> 0.28 |
| 1900 | $630k | 9 of 12 (all 24: 22) | 0.97 -> 0.51 |
| 1930 (expert, target $400k) | $251k | 6 of 12 (all 24: 19) | 1.18 -> 1.0 |
| 1950 | $637k | 8 of 12 | |
| 1850 | ok | | 0.50 -> 0.62 |

So the rating takes out about half of the difference between random maps, not all of it. 1930 and 1950 stay the most uneven: a start in the slump lives or dies by its
first line. In 1850 it did not help. The rest is what makes one random map different from another; the New Game screen can show it before one starts.

A company that starts in 1950 has $3M instead of $2M: its first line paid well but took nearly all the money, and nothing was left to grow with.

The money goals are higher than they were (American West: silver $2.7M, gold $5.2M; they were lowered twice at the owner's wish, last to $1.6M and $2.5M). The map now pays
two to three times as much, so they are reached as often as before.

### Hard by map

The report then showed what judging every map by itself is for: Hard gave 77 % of Normal's profit on US East, 85 % in Britain and 32 % in Central Europe (wanted: 40 to 60 %).
Dearer building and land and less credit weigh more on one map than on another. So a real map also has its own Hard figure, found by the same command. It moves no further than
needed, because the simple player feels every step more.

| Map | Hard's rates against its Normal ones | Hard / Normal before -> after | Simple player after |
| --- | --- | --- | --- |
| Eastern United States | x0.86 | 77 % -> 57 % | 43 % |
| Great Britain | x0.91 | 85 % -> 53 % | 40 % |
| Central Europe | x1.17 | 32 % -> 54 % | 51 % |
| American West | x1 | 50 % | 41 % |

### The report

316 whole games (`docs/BALANCE_REPORT.md`): first line 8 of 8, Hard 8 of 8, every start 10 of 10, random maps 4 of 4, start years 2 of 2, gold 9 of 9. Weak spots that no target covers:
the simple player goes bankrupt in 2 of 6 games that start in 1930 (an expert start), on Normal and on Hard, and in 1 of 6 on Hard in 1850.

*Phase 112 did what the next paragraph asks for. It was wrong about 1900: played to the end of the fifty years (they used to stop at thirty, and the rest was
guessed as ten per cent more) the middle game earns far more, and that goal was too low, not too high. Goals and counts: `docs/BALANCE_REPORT.md`.*

**The gold figure is weaker than it looks.** The goals were set from the good player's games with seeds 1 to 3 (random maps: 1 to 6), and the report judges them on the same seeds, so
"9 of 9" is partly built in. The same games played again with one more thing in them (Phase 111's town events) reached gold just as often in all, 11 of 31 instead of 12 of 31, but
only 4 of the 9 single counts were still between a third and two thirds: a goal sits right at what the middle game reaches, and three games are too few to count. Taken together gold
is reached in a little over a third of the games, the hard end of what is wanted. The goal of 1900 looks too high (the middle game reached 66 and 83 % of it). Better: more games for
each map, and other seeds for setting a goal than for judging it. Earnings, first lines, Hard and start years stayed on target in both runs.
