# Balance report

Written by `npm run balance` (Phase 98): test players play whole games on every map and the results are held against the targets the owner set
(`tools/bench/balance/targets.ts`). Do not edit by hand.

Code 8b8b1e29cadb, 240 games. On random maps every seed is another map; on the real maps the seeds differ only in events and prices.
The players are bots: where they and a person's own games disagree, the person is right.

| Target | Met |
|---|---|
| Best first line pays back in 1.5-3 years | 8 of 8 |
| Hard earns 40-60 % of Normal | 8 of 8 |
| Start years within 2x of each other | 2 of 2 |
| Gold reached in about half of games | 9 of 9 |

## 1. Every start

Good player: plays every game twice, towns first and freight first, and the better one counts. Best first line: every likely opening line is built on its own; the years the best one needs to earn back track, stations and trains at its second year's profit (Normal, median of the maps; target 1.5-3), and how many of the lines tried do it within five years. Profit: median a year in 1830 dollars, Normal.
Hard: its profit of 10 years as a share of Normal's (target 40 %-60 %). Starts the New Game screen calls expert are shown, not judged.

| Game | Best first line | Within 5 years | Profit, years 4-5 | Years 9-10 | Best played | Hard / Normal | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|---|---|
| Central Europe 1840 | 1.8 ok | 18 of 29 | $1,047k | $1,677k | freight | 40 % ok | 0 of 3 / 0 of 3 |
| Great Britain 1830 | 2.3 ok | 10 of 30 | $657k | $1,059k | freight / passengers | 58 % ok | 0 of 3 / 0 of 3 |
| US East 1830 | 2.2 ok | 3 of 29 | $308k | $304k | passengers | 51 % ok | 0 of 3 / 0 of 3 |
| US West 1860 | 2.5 ok | 5 of 12 | $267k | $435k | freight | 50 % ok | 0 of 3 / 0 of 3 |
| Random 1830 | 9.4 (expert) | 0 of 28 | $114k | $168k | freight / passengers | 40 % (expert) | 0 of 6 / 1 of 6 |
| Random 1850 | 2.1 ok | 5.5 of 28 | $348k | $719k | freight / passengers | 47 % ok | 0 of 6 / 0 of 6 |
| Random 1870 | 2.7 ok | 5 of 27.5 | $247k | $514k | passengers / freight | 55 % ok | 0 of 6 / 0 of 6 |
| Random 1900 | 2.5 ok | 3.5 of 29 | $420k | $460k | passengers / freight | 60 % ok | 0 of 6 / 0 of 6 |
| Random 1930 | 4.0 (expert) | 2 of 29 | $170k | $373k | freight / passengers | 28 % (expert) | 0 of 6 / 0 of 6 |
| Random 1950 | 1.8 ok | 3.5 of 29 | $339k | $407k | freight / passengers | 53 % ok | 0 of 6 / 0 of 6 |

## 2. Start years against each other

Random maps (the only ones where a person picks the year), good player, Normal, profit in 1830 dollars. Target: the richest start earns at most 2x the poorest. Starts the New Game screen calls expert are left out.

| Years | 1850 | 1870 | 1900 | 1950 | Richest / poorest |
|---|---|---|---|---|---|
| 4-5 | $348k | $247k | $420k | $339k | 1.7x ok |
| 9-10 | $719k | $514k | $460k | $407k | 1.8x ok |

## 3. Goals

Good player, Normal, to the end of the gold goal's year (random maps: 30 years) or until the money goals are reached. Target: gold in a third to two thirds of the games. Only gold goals that ask for money are judged, and bronze and silver are shown: the bots earn, they do not aim for towns or deliveries.

| Game | Bronze | Silver | Gold | Bankrupt |
|---|---|---|---|---|
| Central Europe 1840 | connect by 1875: 0 of 3 | electrifiedTiles 120 by 1930: 0 of 3 | annualProfit 6,100,000 by 1875: 2 of 3 (median 1875) ok | 0 of 3 |
| Great Britain 1830 | connect by 1845: 0 of 3 | delivered 1,000 by 1850: 0 of 3 | annualProfit 2,900,000 by 1865: 2 of 3 (median 1864) ok | 0 of 3 |
| US East 1830 | connect by 1860: 0 of 3 | annualRevenue 4,000,000 by 1880: 3 of 3 (median 1865) | cityTier by 1900: not judged | 0 of 3 |
| US West 1860 | connect by 1870: 0 of 3 | annualRevenue 2,000,000 by 1880: 2 of 3 (median 1879) | annualRevenue 2,700,000 by 1900: 2 of 3 (median 1887) ok | 0 of 3 |
| Random 1830 | connect by 1850: 1 of 6 (median 1830) | delivered 500 by 1860: 4 of 6 (median 1842) | varies by 1880: 3 of 5 (median 1848) ok | 0 of 6 |
| Random 1850 | connect by 1870: 1 of 6 (median 1850) | delivered 500 by 1880: 5 of 6 (median 1866) | varies by 1900: 2 of 5 (median 1873) ok | 0 of 6 |
| Random 1870 | connect by 1890: 3 of 6 (median 1871) | delivered 500 by 1900: 3 of 6 (median 1881) | varies by 1920: 2 of 3 (median 1896) ok | 0 of 6 |
| Random 1900 | connect by 1920: 2 of 6 (median 1909) | delivered 500 by 1930: 1 of 6 (median 1900) | varies by 1950: 2 of 3 (median 1911) ok | 0 of 6 |
| Random 1930 | connect by 1950: 1 of 6 (median 1946) | delivered 500 by 1960: 1 of 6 (median 1946) | varies by 1980: 2 of 3 (median 1946) ok | 0 of 6 |
| Random 1950 | connect by 1970: 2 of 6 (median 1951) | delivered 500 by 1980: 1 of 6 (median 1950) | varies by 2000: 2 of 3 (median 1972) ok | 0 of 6 |

## 4. The simple player (no target yet)

The same starts by a player who keeps to one network and at most 8 trains a line, and reads the passenger figures the game shows. Median yearly profit in 1830 dollars.

| Game | Normal, years 4-5 | Years 9-10 | Hard, years 4-5 | Years 9-10 | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|
| Central Europe 1840 | $958k | $1,848k | $246k | $544k | 0 of 3 / 0 of 3 |
| Great Britain 1830 | $463k | $1,202k | $182k | $219k | 0 of 3 / 0 of 3 |
| US East 1830 | $371k | $858k | $215k | $480k | 0 of 3 / 0 of 3 |
| US West 1860 | $267k | $435k | $112k | $207k | 0 of 3 / 0 of 3 |
| Random 1830 | $77k | $224k | $53k | $72k | 0 of 6 / 1 of 6 |
| Random 1850 | $341k | $714k | $154k | $307k | 0 of 6 / 0 of 6 |
| Random 1870 | $297k | $558k | $103k | $301k | 0 of 6 / 1 of 6 |
| Random 1900 | $238k | $206k | $41k | $197k | 0 of 6 / 0 of 6 |
| Random 1930 | $142k | $226k | $11k | $47k | 1 of 6 / 0 of 6 |
| Random 1950 | $214k | $362k | $170k | $245k | 0 of 6 / 0 of 6 |
