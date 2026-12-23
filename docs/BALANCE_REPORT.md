# Balance report

Written by `npm run balance` (Phase 98): test players play whole games on every map and the results are held against the targets the owner set
(`tools/bench/balance/targets.ts`). Do not edit by hand.

Code bcf0ee6c392e, 222 games. On random maps every seed is another map; on the real maps the seeds differ only in events and prices.
The players are bots: where they and a person's own games disagree, the person is right.

| Target | Met |
|---|---|
| First line pays back in 1.5-3 years | 4 of 10 |
| Hard earns 40-60 % of Normal | 2 of 10 |
| Start years within 2x of each other | 0 of 2 |
| Gold reached in about half of games | 2 of 6 |

## 1. Every start

Good player: plays every game twice, towns first and freight first, and the better one counts. First line: years until it has earned back track, stations and trains (Normal, median; target 1.5-3). Profit: median a year in 1830 dollars, Normal.
Hard: its profit of 10 years as a share of Normal's (target 40 %-60 %).

| Game | First line | Profit, years 4-5 | Years 9-10 | Best played | Hard / Normal | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|---|
| Central Europe 1840 | 1.8 ok | $1,166k | $3,512k | freight | 27 % **off** | 0 of 3 / 0 of 3 |
| Great Britain 1830 | 3.3 **off** | $523k | $675k | passengers | 39 % **off** | 0 of 3 / 0 of 3 |
| US East 1830 | 4.9 **off** | $223k | $324k | passengers | 38 % **off** | 0 of 3 / 0 of 3 |
| US West 1860 | 4.3 **off** | $133k | $323k | freight | 56 % ok | 0 of 3 / 0 of 3 |
| Random 1830 | 5.2 **off** | $94k | $177k | freight / passengers | 48 % ok | 0 of 6 / 0 of 6 |
| Random 1850 | 2.3 ok | $525k | $660k | freight | 36 % **off** | 0 of 6 / 0 of 6 |
| Random 1870 | 2.6 ok | $314k | $478k | freight | 28 % **off** | 0 of 6 / 0 of 6 |
| Random 1900 | 2.4 ok | $298k | $307k | passengers / freight | 16 % **off** | 0 of 6 / 1 of 6 |
| Random 1930 | never **off** | $71k | $74k | freight / passengers | 6 % **off** | 2 of 6 / 1 of 6 |
| Random 1950 | 4.0 **off** | $100k | $112k | passengers / freight | 0 % **off** | 0 of 6 / 1 of 6 |

## 2. Start years against each other

Random maps (the only ones where a person picks the year), good player, Normal, profit in 1830 dollars. Target: the richest start earns at most 2x the poorest. Starts the New Game screen calls expert are left out.

| Years | 1830 | 1850 | 1870 | 1900 | Richest / poorest |
|---|---|---|---|---|---|
| 4-5 | $94k | $525k | $314k | $298k | 5.6x **off** |
| 9-10 | $177k | $660k | $478k | $307k | 3.7x **off** |

## 3. Goals

Good player, Normal, to the end of the gold goal's year (random maps: 30 years) or until the money goals are reached. Target: gold in a third to two thirds of the games. Only gold goals that ask for money are judged, and bronze and silver are shown: the bots earn, they do not aim for towns or deliveries.

| Game | Bronze | Silver | Gold | Bankrupt |
|---|---|---|---|---|
| Central Europe 1840 | connect by 1875: 0 of 3 | electrifiedTiles 120 by 1930: 0 of 3 | annualProfit 1,100,000 by 1875: 3 of 3 (median 1844) **off** | 0 of 3 |
| Great Britain 1830 | connect by 1845: 0 of 3 | delivered 1,000 by 1850: 0 of 3 | annualProfit 1,000,000 by 1865: 3 of 3 (median 1843) **off** | 0 of 3 |
| US East 1830 | connect by 1860: 0 of 3 | annualRevenue 1,900,000 by 1880: 3 of 3 (median 1855) | cityTier by 1900: not judged | 0 of 3 |
| US West 1860 | connect by 1870: 0 of 3 | annualRevenue 1,900,000 by 1880: 1 of 3 (median 1875) | annualRevenue 2,300,000 by 1900: 0 of 3 **off** | 0 of 3 |
| Random 1830 | connect by 1850: 0 of 6 | delivered 500 by 1860: 3 of 6 (median 1834) | varies by 1880: 3 of 5 (median 1854) ok | 1 of 6 |
| Random 1870 | connect by 1890: 3 of 6 (median 1879) | delivered 500 by 1900: 2 of 6 (median 1876) | varies by 1920: 2 of 3 (median 1888) ok | 0 of 6 |
| Random 1900 | connect by 1920: 3 of 6 (median 1900) | delivered 500 by 1930: 1 of 6 (median 1900) | varies by 1950: 0 of 3 **off** | 0 of 6 |

## 4. The simple player (no target yet)

The same starts by a player who keeps to one network and at most 8 trains a line. Median yearly profit in 1830 dollars.

| Game | Normal, years 4-5 | Years 9-10 | Hard, years 4-5 | Years 9-10 | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|
| Central Europe 1840 | $102k | $51k | $187k | $128k | 0 of 3 / 0 of 3 |
| Great Britain 1830 | $430k | $687k | $97k | $321k | 0 of 3 / 0 of 3 |
| US East 1830 | $166k | $244k | $138k | $233k | 0 of 3 / 0 of 3 |
| US West 1860 | $40k | $119k | $9k | $13k | 0 of 3 / 0 of 3 |
| Random 1830 | $0k | $0k | $-2k | $0k | 5 of 6 / 5 of 6 |
| Random 1850 | $0k | $0k | $0k | $1k | 3 of 6 / 2 of 6 |
| Random 1870 | $50k | $51k | $15k | $25k | 1 of 6 / 1 of 6 |
| Random 1900 | $69k | $41k | $0k | $0k | 0 of 6 / 5 of 6 |
| Random 1930 | $0k | $0k | $0k | $0k | 4 of 6 / 5 of 6 |
| Random 1950 | $34k | $39k | $0k | $0k | 3 of 6 / 4 of 6 |
