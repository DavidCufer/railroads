# Balance report

Written by `npm run balance` (Phase 98): test players play whole games on every map and the results are held against the targets the owner set
(`tools/bench/balance/targets.ts`). Do not edit by hand.

Code c0c01da7df15, 324 games. On random maps every seed is another map; on the real maps the seeds differ only in events and prices.
The players are bots: where they and a person's own games disagree, the person is right.

| Target | Met |
|---|---|
| Best first line pays back in 1.5-3 years | 8 of 8 |
| Hard earns 40-60 % of Normal | 8 of 8 |
| Every start offers about $800k a year | 10 of 10 |
| Single random maps within a factor of two of their start's middle | 4 of 4 |
| Start years within 2x of each other | 2 of 2 |
| Gold reached in about half of games, all maps together | 1 of 1 |
| Gold reached in about half of games, map by map | 8 of 9 |

## 1. Every start

Good player: grows lines to several stops and tries its first line out before it chooses. Rates: what the map's fares are multiplied by (a random map's own, the range over the maps). Best first line: every likely opening line is built on its own; the years the best one needs to earn back track, stations and trains at its second year's profit (Normal, median of the maps; target 1.5-3), and how many of the lines tried do it within five years. Profit: median a year in 1830 dollars, Normal.
Hard: its profit of 10 years as a share of Normal's (target 40 %-60 %). Starts the New Game screen calls expert are shown, not judged.

| Game | Best first line | Within 5 years | Profit, years 4-5 | Years 9-10 | Rates | Hard / Normal | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|---|---|
| US East 1830 | 2.1 ok | 4 of 29 | $388k | $1,720k | x0.97 | 54 % ok | 0 of 3 / 0 of 3 |
| Great Britain 1830 | 2.8 ok | 11 of 30 | $415k | $1,037k | x0.85 | 54 % ok | 0 of 3 / 0 of 3 |
| Central Europe 1840 | 3.0 ok | 11 of 29 | $708k | $2,165k | x0.62 | 52 % ok | 0 of 3 / 0 of 3 |
| US West 1860 | 1.5 ok | 8 of 12 | $718k | $957k | x1.49 | 47 % ok | 0 of 3 / 0 of 3 |
| Random 1830 | 3.0 (expert) | 2 of 28 | $198k | $520k | x1.01-1.6 | 67 % (expert) | 1 of 12 / 0 of 6 |
| Random 1850 | 2.0 ok | 6 of 28 | $660k | $1,233k | x0.75-1.25 | 48 % ok | 0 of 12 / 0 of 6 |
| Random 1870 | 2.5 ok | 5 of 27.5 | $660k | $1,354k | x0.78-1.3 | 50 % ok | 0 of 12 / 0 of 6 |
| Random 1900 | 2.6 ok | 3 of 29 | $954k | $1,046k | x0.84-1.4 | 51 % ok | 0 of 12 / 0 of 6 |
| Random 1930 | 4.1 (expert) | 1.5 of 29 | $262k | $672k | x0.81-1.37 | 27 % (expert) | 0 of 12 / 1 of 6 |
| Random 1950 | 1.5 ok | 6 of 29 | $737k | $1,128k | x0.87-1.49 | 43 % ok | 0 of 12 / 0 of 6 |

## 2. Every single map

Good player, Normal, operating profit a year over 10 years in 1830 dollars. Targets: the middle game within a factor of 1.5 of $800k (expert starts: $400k), whatever the map; and of a start's random maps at least 80 % within a factor of two of the middle one. A map that is off: `npm run balance:map -- <map>`.

| Game | Middle | Within a factor of two of it | Each game, $k |
|---|---|---|---|
| US East 1830 | $909k ok | 3 of 3 | 786, 909, 1122 |
| Great Britain 1830 | $633k ok | 3 of 3 | 600, 633, 931 |
| Central Europe 1840 | $1,098k ok | 3 of 3 | 1081, 1098, 1108 |
| US West 1860 | $700k ok | 3 of 3 | 686, 700, 716 |
| Random 1830 | $313k ok | 8 of 12 (expert) | 17, 28, 50, 189, 239, 240, 387, 403, 513, 586, 617, 950 |
| Random 1850 | $726k ok | 12 of 12 ok | 400, 588, 604, 673, 675, 722, 729, 857, 890, 925, 1057, 1069 |
| Random 1870 | $815k ok | 11 of 12 ok | 388, 491, 545, 611, 747, 814, 816, 908, 932, 1004, 1007, 1104 |
| Random 1900 | $859k ok | 12 of 12 ok | 480, 494, 504, 589, 811, 819, 899, 901, 926, 964, 968, 1108 |
| Random 1930 | $378k ok | 12 of 12 (expert) | 260, 295, 296, 326, 364, 374, 381, 390, 499, 540, 544, 695 |
| Random 1950 | $862k ok | 10 of 12 ok | 230, 387, 452, 640, 655, 853, 871, 972, 1021, 1173, 1201, 1325 |

## 3. Start years against each other

Random maps (the only ones where a person picks the year), good player, Normal, profit in 1830 dollars. Target: the richest start earns at most 2x the poorest. Starts the New Game screen calls expert are left out.

| Years | 1850 | 1870 | 1900 | 1950 | Richest / poorest |
|---|---|---|---|---|---|
| 4-5 | $660k | $660k | $954k | $737k | 1.4x ok |
| 9-10 | $1,233k | $1,354k | $1,046k | $1,128k | 1.3x ok |

## 4. Goals

Good player, Normal, whole games to the year the last money goal is due (random maps: 50 years). The goals were set on other games than these. Target: gold in a third to two thirds of the games. Only gold goals that ask for money are judged, and bronze and silver are shown: the bots earn, they do not aim for towns or deliveries. A random map asks for profit or for revenue; every random game is held against both. "Middle game": the best year of the middle game, as a share of the goal. Single maps have few games: "off, could be luck" is a count that a goal within the target gives by chance more than once in 10 times.

| Game | Bronze | Silver | Gold | Bankrupt |
|---|---|---|---|---|
| US East 1830 | connect by 1860: 0 of 6 | annualRevenue 13,000,000 by 1880: 4 of 6 (median 1871), middle game 113 % | cityTier by 1900: 0 of 6, not judged | 0 of 6 |
| Great Britain 1830 | connect by 1845: 6 of 6 (median 1840) | delivered 1,000 by 1850: 5 of 6 (median 1841) | annualProfit 8,900,000 by 1865: 2 of 6 (median 1862), middle game 90 % ok | 0 of 6 |
| Central Europe 1840 | connect by 1875: 1 of 6 (median 1856) | electrifiedTiles 120 by 1930: 0 of 6 | annualProfit 10,000,000 by 1875: 3 of 6 (median 1873), middle game 99 % ok | 0 of 6 |
| US West 1860 | connect by 1870: 0 of 6 | annualRevenue 3,100,000 by 1880: 6 of 6 (median 1874), middle game 120 % | annualRevenue 5,400,000 by 1900: 2 of 6 (median 1888), middle game 98 % ok | 0 of 6 |
| Random 1830 | connect by 1850: 6 of 12 (median 1834) | delivered 500 by 1860: 9 of 12 (median 1838) | annualProfit 4,500,000 by 1880: 7 of 12 (median 1859), middle game 114 %; annualRevenue 9,500,000 by 1880: 6 of 12 (median 1869), middle game 104 % ok | 2 of 12 |
| Random 1850 | connect by 1870: 5 of 12 (median 1850) | delivered 500 by 1880: 10 of 12 (median 1855) | annualProfit 5,600,000 by 1900: 7 of 12 (median 1882), middle game 109 %; annualRevenue 10,000,000 by 1900: 8 of 12 (median 1884), middle game 116 % ok | 0 of 12 |
| Random 1870 | connect by 1890: 9 of 12 (median 1874) | delivered 500 by 1900: 7 of 12 (median 1878) | annualProfit 5,600,000 by 1920: 5 of 12 (median 1893), middle game 89 %; annualRevenue 11,000,000 by 1920: 9 of 12 (median 1903), middle game 115 % ok | 0 of 12 |
| Random 1900 | connect by 1920: 9 of 12 (median 1902) | delivered 500 by 1930: 6 of 12 (median 1907) | annualProfit 6,100,000 by 1950: 9 of 12 (median 1935), middle game 126 %; annualRevenue 13,000,000 by 1950: 8 of 12 (median 1937), middle game 121 % **off**, could be luck | 1 of 12 |
| Random 1930 | connect by 1950: 5 of 12 (median 1933) | delivered 500 by 1960: 3 of 12 (median 1944) | annualProfit 6,600,000 by 1980: 6 of 12 (median 1967), middle game 100 %; annualRevenue 15,000,000 by 1980: 7 of 12 (median 1971), middle game 106 % ok | 0 of 12 |
| Random 1950 | connect by 1970: 5 of 12 (median 1950) | delivered 500 by 1980: 4 of 12 (median 1955) | annualProfit 13,000,000 by 2000: 5 of 12 (median 1978), middle game 89 %; annualRevenue 29,000,000 by 2000: 7 of 12 (median 1988), middle game 104 % ok | 0 of 12 |

All gold goals together: 91 of 162 (56 %) ok

## 5. The simple player (no target yet)

The same starts by a player who keeps to one network and at most 8 trains a line, and reads the passenger figures the game shows. Median yearly profit in 1830 dollars.

| Game | Normal, years 4-5 | Years 9-10 | Hard, years 4-5 | Years 9-10 | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|
| US East 1830 | $441k | $946k | $155k | $366k | 0 of 3 / 0 of 3 |
| Great Britain 1830 | $507k | $1,281k | $186k | $496k | 0 of 3 / 0 of 3 |
| Central Europe 1840 | $372k | $474k | $175k | $275k | 0 of 3 / 0 of 3 |
| US West 1860 | $664k | $955k | $243k | $468k | 0 of 3 / 0 of 3 |
| Random 1830 | $274k | $521k | $112k | $277k | 0 of 6 / 0 of 6 |
| Random 1850 | $436k | $530k | $147k | $224k | 0 of 6 / 1 of 6 |
| Random 1870 | $430k | $772k | $234k | $478k | 0 of 6 / 0 of 6 |
| Random 1900 | $558k | $469k | $186k | $365k | 0 of 6 / 0 of 6 |
| Random 1930 | $181k | $343k | $4k | $46k | 2 of 6 / 2 of 6 |
| Random 1950 | $663k | $732k | $260k | $280k | 0 of 6 / 0 of 6 |
