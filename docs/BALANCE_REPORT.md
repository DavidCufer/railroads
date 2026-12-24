# Balance report

Written by `npm run balance` (Phase 98): test players play whole games on every map and the results are held against the targets the owner set
(`tools/bench/balance/targets.ts`). Do not edit by hand.

Code 916f3ea0059c, 222 games. On random maps every seed is another map; on the real maps the seeds differ only in events and prices.
The players are bots: where they and a person's own games disagree, the person is right.

| Target | Met |
|---|---|
| First line pays back in 1.5-3 years | 4 of 10 |
| Hard earns 40-60 % of Normal | 6 of 10 |
| Start years within 2x of each other | 2 of 2 |
| Gold reached in about half of games | 6 of 6 |

## 1. Every start

Good player: plays every game twice, towns first and freight first, and the better one counts. First line: years until it has earned back track, stations and trains (Normal, median; target 1.5-3). Profit: median a year in 1830 dollars, Normal.
Hard: its profit of 10 years as a share of Normal's (target 40 %-60 %).

| Game | First line | Profit, years 4-5 | Years 9-10 | Best played | Hard / Normal | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|---|
| Central Europe 1840 | 1.4 **off** | $1,047k | $1,677k | freight | 50 % ok | 0 of 3 / 0 of 3 |
| Great Britain 1830 | 2.3 ok | $657k | $1,059k | freight / passengers | 66 % **off** | 0 of 3 / 0 of 3 |
| US East 1830 | 3.8 **off** | $308k | $304k | passengers | 66 % **off** | 0 of 3 / 0 of 3 |
| US West 1860 | 1.1 **off** | $123k | $167k | freight / passengers | 52 % ok | 0 of 3 / 0 of 3 |
| Random 1830 | 5.6 **off** | $109k | $135k | freight / passengers | 46 % ok | 0 of 6 / 0 of 6 |
| Random 1850 | 2.6 ok | $396k | $606k | freight / passengers | 43 % ok | 0 of 6 / 0 of 6 |
| Random 1870 | 2.7 ok | $289k | $557k | freight / passengers | 45 % ok | 0 of 6 / 0 of 6 |
| Random 1900 | 1.3 **off** | $420k | $484k | passengers / freight | 56 % ok | 0 of 6 / 0 of 6 |
| Random 1930 | 4.0 **off** | $162k | $266k | freight / passengers | 0 % **off** | 0 of 6 / 0 of 6 |
| Random 1950 | 3.0 ok | $166k | $215k | passengers / freight | 0 % **off** | 0 of 6 / 0 of 6 |

## 2. Start years against each other

Random maps (the only ones where a person picks the year), good player, Normal, profit in 1830 dollars. Target: the richest start earns at most 2x the poorest. Starts the New Game screen calls expert are left out.

| Years | 1850 | 1870 | 1900 | Richest / poorest |
|---|---|---|---|---|
| 4-5 | $396k | $289k | $420k | 1.5x ok |
| 9-10 | $606k | $557k | $484k | 1.3x ok |

## 3. Goals

Good player, Normal, to the end of the gold goal's year (random maps: 30 years) or until the money goals are reached. Target: gold in a third to two thirds of the games. Only gold goals that ask for money are judged, and bronze and silver are shown: the bots earn, they do not aim for towns or deliveries.

| Game | Bronze | Silver | Gold | Bankrupt |
|---|---|---|---|---|
| Central Europe 1840 | connect by 1875: 0 of 3 | electrifiedTiles 120 by 1930: 0 of 3 | annualProfit 6,100,000 by 1875: 2 of 3 (median 1875) ok | 0 of 3 |
| Great Britain 1830 | connect by 1845: 0 of 3 | delivered 1,000 by 1850: 0 of 3 | annualProfit 2,900,000 by 1865: 2 of 3 (median 1864) ok | 0 of 3 |
| US East 1830 | connect by 1860: 0 of 3 | annualRevenue 1,900,000 by 1880: 3 of 3 (median 1864) | cityTier by 1900: not judged | 0 of 3 |
| US West 1860 | connect by 1870: 0 of 3 | annualRevenue 1,200,000 by 1880: 2 of 3 (median 1877) | annualRevenue 2,300,000 by 1900: 1 of 3 (median 1881) ok | 0 of 3 |
| Random 1830 | connect by 1850: 1 of 6 (median 1830) | delivered 500 by 1860: 2 of 6 (median 1845) | varies by 1880: 3 of 5 (median 1855) ok | 0 of 6 |
| Random 1870 | connect by 1890: 2 of 6 (median 1871) | delivered 500 by 1900: 2 of 6 (median 1875) | varies by 1920: 1 of 3 (median 1876) ok | 0 of 6 |
| Random 1900 | connect by 1920: 1 of 6 (median 1900) | delivered 500 by 1930: 1 of 6 (median 1900) | varies by 1950: 1 of 3 (median 1903) ok | 0 of 6 |

## 4. The simple player (no target yet)

The same starts by a player who keeps to one network and at most 8 trains a line. Median yearly profit in 1830 dollars.

| Game | Normal, years 4-5 | Years 9-10 | Hard, years 4-5 | Years 9-10 | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|
| Central Europe 1840 | $168k | $81k | $309k | $311k | 0 of 3 / 0 of 3 |
| Great Britain 1830 | $588k | $901k | $262k | $593k | 0 of 3 / 0 of 3 |
| US East 1830 | $224k | $309k | $128k | $102k | 0 of 3 / 0 of 3 |
| US West 1860 | $44k | $76k | $26k | $0k | 0 of 3 / 1 of 3 |
| Random 1830 | $51k | $31k | $30k | $26k | 2 of 6 / 0 of 6 |
| Random 1850 | $216k | $164k | $173k | $146k | 0 of 6 / 0 of 6 |
| Random 1870 | $112k | $286k | $64k | $196k | 0 of 6 / 0 of 6 |
| Random 1900 | $451k | $270k | $98k | $128k | 0 of 6 / 0 of 6 |
| Random 1930 | $53k | $132k | $0k | $0k | 2 of 6 / 5 of 6 |
| Random 1950 | $85k | $102k | $4k | $0k | 3 of 6 / 4 of 6 |
