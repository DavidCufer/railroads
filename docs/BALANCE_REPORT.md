# Balance report

Written by `npm run balance` (Phase 98): test players play whole games on every map and the results are held against the targets the owner set
(`tools/bench/balance/targets.ts`). Do not edit by hand.

Code 14075bd744bd, 276 games. On random maps every seed is another map; on the real maps the seeds differ only in events and prices.
The players are bots: where they and a person's own games disagree, the person is right.

| Target | Met |
|---|---|
| Best first line pays back in 1.5-3 years | 8 of 8 |
| Hard earns 40-60 % of Normal | 8 of 8 |
| Every start offers about $800k a year | 10 of 10 |
| Single random maps within a factor of two of their start's middle | 4 of 4 |
| Start years within 2x of each other | 2 of 2 |
| Gold reached in about half of games | 9 of 9 |

## 1. Every start

Good player: grows lines to several stops and tries its first line out before it chooses. Rates: what the map's fares are multiplied by (a random map's own, the range over the maps). Best first line: every likely opening line is built on its own; the years the best one needs to earn back track, stations and trains at its second year's profit (Normal, median of the maps; target 1.5-3), and how many of the lines tried do it within five years. Profit: median a year in 1830 dollars, Normal.
Hard: its profit of 10 years as a share of Normal's (target 40 %-60 %). Starts the New Game screen calls expert are shown, not judged.

| Game | Best first line | Within 5 years | Profit, years 4-5 | Years 9-10 | Rates | Hard / Normal | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|---|---|
| US East 1830 | 2.1 ok | 4 of 29 | $388k | $1,633k | x0.97 | 57 % ok | 0 of 3 / 0 of 3 |
| Great Britain 1830 | 2.8 ok | 11 of 30 | $418k | $1,202k | x0.85 | 53 % ok | 0 of 3 / 0 of 3 |
| Central Europe 1840 | 3.0 ok | 11 of 29 | $801k | $2,367k | x0.62 | 54 % ok | 0 of 3 / 0 of 3 |
| US West 1860 | 1.5 ok | 8 of 12 | $718k | $812k | x1.49 | 50 % ok | 0 of 3 / 0 of 3 |
| Random 1830 | 3.0 (expert) | 2 of 28 | $223k | $651k | x1.01-1.6 | 60 % (expert) | 1 of 12 / 0 of 6 |
| Random 1850 | 2.0 ok | 6 of 28 | $612k | $1,239k | x0.75-1.25 | 53 % ok | 0 of 12 / 0 of 6 |
| Random 1870 | 2.5 ok | 5 of 27.5 | $689k | $1,170k | x0.78-1.3 | 48 % ok | 0 of 12 / 0 of 6 |
| Random 1900 | 2.6 ok | 3 of 29 | $904k | $1,028k | x0.84-1.4 | 54 % ok | 0 of 12 / 0 of 6 |
| Random 1930 | 4.1 (expert) | 1.5 of 29 | $264k | $609k | x0.81-1.37 | 27 % (expert) | 0 of 12 / 1 of 6 |
| Random 1950 | 1.5 ok | 6 of 29 | $872k | $1,023k | x0.87-1.49 | 42 % ok | 0 of 12 / 0 of 6 |

## 2. Every single map

Good player, Normal, operating profit a year over 10 years in 1830 dollars. Targets: the middle game within a factor of 1.5 of $800k (expert starts: $400k), whatever the map; and of a start's random maps at least 80 % within a factor of two of the middle one. A map that is off: `npm run balance:map -- <map>`.

| Game | Middle | Within a factor of two of it | Each game, $k |
|---|---|---|---|
| US East 1830 | $882k ok | 3 of 3 | 851, 882, 1086 |
| Great Britain 1830 | $661k ok | 3 of 3 | 579, 661, 820 |
| Central Europe 1840 | $1,182k ok | 3 of 3 | 1089, 1182, 1238 |
| US West 1860 | $677k ok | 3 of 3 | 664, 677, 770 |
| Random 1830 | $424k ok | 8 of 12 (expert) | 17, 25, 50, 239, 240, 367, 481, 487, 513, 528, 703, 941 |
| Random 1850 | $766k ok | 12 of 12 ok | 441, 548, 584, 664, 675, 726, 805, 831, 865, 934, 1057, 1168 |
| Random 1870 | $824k ok | 11 of 12 ok | 407, 429, 450, 545, 597, 813, 834, 870, 874, 957, 1022, 1033 |
| Random 1900 | $787k ok | 12 of 12 ok | 470, 476, 529, 576, 734, 734, 839, 866, 875, 941, 1071, 1101 |
| Random 1930 | $369k ok | 12 of 12 (expert) | 260, 295, 296, 307, 346, 364, 374, 389, 430, 463, 499, 594 |
| Random 1950 | $862k ok | 10 of 12 ok | 229, 387, 452, 640, 655, 859, 866, 942, 1025, 1121, 1216, 1325 |

## 3. Start years against each other

Random maps (the only ones where a person picks the year), good player, Normal, profit in 1830 dollars. Target: the richest start earns at most 2x the poorest. Starts the New Game screen calls expert are left out.

| Years | 1850 | 1870 | 1900 | 1950 | Richest / poorest |
|---|---|---|---|---|---|
| 4-5 | $612k | $689k | $904k | $872k | 1.5x ok |
| 9-10 | $1,239k | $1,170k | $1,028k | $1,023k | 1.2x ok |

## 4. Goals

Good player, Normal, to the end of the gold goal's year (random maps: 30 years) or until the money goals are reached. Target: gold in a third to two thirds of the games. Only gold goals that ask for money are judged, and bronze and silver are shown: the bots earn, they do not aim for towns or deliveries.

| Game | Bronze | Silver | Gold | Bankrupt |
|---|---|---|---|---|
| US East 1830 | connect by 1860: 0 of 3 | annualRevenue 12,000,000 by 1880: 3 of 3 (median 1875) | cityTier by 1900: not judged | 0 of 3 |
| Great Britain 1830 | connect by 1845: 2 of 3 (median 1844) | delivered 1,000 by 1850: 3 of 3 (median 1842) | annualProfit 7,000,000 by 1865: 1 of 3 (median 1862) ok | 0 of 3 |
| Central Europe 1840 | connect by 1875: 2 of 3 (median 1849) | electrifiedTiles 120 by 1930: 0 of 3 | annualProfit 12,000,000 by 1875: 1 of 3 (median 1873) ok | 0 of 3 |
| US West 1860 | connect by 1870: 0 of 3 | annualRevenue 2,700,000 by 1880: 3 of 3 (median 1872) | annualRevenue 5,200,000 by 1900: 1 of 3 (median 1882) ok | 0 of 3 |
| Random 1830 | connect by 1850: 3 of 6 (median 1837) | delivered 500 by 1860: 4 of 6 (median 1836) | varies by 1880: 2 of 5 (median 1856) ok | 0 of 6 |
| Random 1850 | connect by 1870: 2 of 6 (median 1851) | delivered 500 by 1880: 5 of 6 (median 1857) | varies by 1900: 2 of 5 (median 1877) ok | 0 of 6 |
| Random 1870 | connect by 1890: 5 of 6 (median 1874) | delivered 500 by 1900: 4 of 6 (median 1880) | varies by 1920: 1 of 3 (median 1886) ok | 0 of 6 |
| Random 1900 | connect by 1920: 4 of 6 (median 1902) | delivered 500 by 1930: 2 of 6 (median 1905) | varies by 1950: 1 of 3 (median 1927) ok | 0 of 6 |
| Random 1930 | connect by 1950: 2 of 6 (median 1933) | delivered 500 by 1960: 1 of 6 (median 1930) | varies by 1980: 1 of 3 (median 1959) ok | 0 of 6 |
| Random 1950 | connect by 1970: 2 of 6 (median 1950) | delivered 500 by 1980: 3 of 6 (median 1963) | varies by 2000: 2 of 3 (median 1976) ok | 0 of 6 |

## 5. The simple player (no target yet)

The same starts by a player who keeps to one network and at most 8 trains a line, and reads the passenger figures the game shows. Median yearly profit in 1830 dollars.

| Game | Normal, years 4-5 | Years 9-10 | Hard, years 4-5 | Years 9-10 | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|
| US East 1830 | $385k | $941k | $157k | $382k | 0 of 3 / 0 of 3 |
| Great Britain 1830 | $505k | $1,297k | $199k | $460k | 0 of 3 / 0 of 3 |
| Central Europe 1840 | $316k | $638k | $175k | $275k | 0 of 3 / 0 of 3 |
| US West 1860 | $664k | $1,114k | $240k | $480k | 0 of 3 / 0 of 3 |
| Random 1830 | $294k | $535k | $106k | $282k | 0 of 6 / 0 of 6 |
| Random 1850 | $449k | $532k | $147k | $204k | 0 of 6 / 1 of 6 |
| Random 1870 | $445k | $883k | $234k | $479k | 0 of 6 / 0 of 6 |
| Random 1900 | $561k | $499k | $173k | $340k | 0 of 6 / 0 of 6 |
| Random 1930 | $157k | $301k | $4k | $47k | 2 of 6 / 2 of 6 |
| Random 1950 | $663k | $732k | $261k | $280k | 0 of 6 / 0 of 6 |
