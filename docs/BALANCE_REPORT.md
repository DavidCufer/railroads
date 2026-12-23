# Balance report

Written by `npm run balance` (Phase 98): test players play whole games on every map and the results are held against the targets the owner set
(`tools/bench/balance/targets.ts`). Do not edit by hand.

Code 7bbcc3c0f1e5, 222 games. On random maps every seed is another map; on the real maps the seeds differ only in events and prices.
The players are bots: where they and a person's own games disagree, the person is right.

| Target | Met |
|---|---|
| First line pays back in 1.5-3 years | 2 of 10 |
| Hard earns 40-60 % of Normal | 1 of 10 |
| Start years within 2x of each other | 0 of 2 |
| Gold reached in about half of games | 1 of 7 |

## 1. Every start

Good player. First line: years until it has earned back track, stations and trains (Normal, median; target 1.5-3). Profit: median a year in 1830 dollars, Normal.
Hard: its profit of 10 years as a share of Normal's (target 40 %-60 %).

| Game | First line | Profit, years 4-5 | Years 9-10 | Hard / Normal | Bankrupt, Normal / Hard |
|---|---|---|---|---|---|
| Central Europe 1840 | 2.8 ok | $322k | $594k | 79 % **off** | 0 of 3 / 0 of 3 |
| Great Britain 1830 | 3.3 **off** | $523k | $675k | 39 % **off** | 0 of 3 / 0 of 3 |
| US East 1830 | 4.9 **off** | $223k | $324k | 38 % **off** | 0 of 3 / 0 of 3 |
| US West 1860 | 2.0 ok | $40k | $119k | 11 % **off** | 0 of 3 / 0 of 3 |
| Random 1830 | never **off** | $0k | $0k | Normal loses money **off** | 4 of 6 / 5 of 6 |
| Random 1850 | never **off** | $4k | $14k | 54 % ok | 2 of 6 / 1 of 6 |
| Random 1870 | 4.8 **off** | $102k | $177k | 13 % **off** | 0 of 6 / 1 of 6 |
| Random 1900 | 3.1 **off** | $141k | $113k | -4 % **off** | 0 of 6 / 5 of 6 |
| Random 1930 | never **off** | $0k | $0k | Normal loses money **off** | 4 of 6 / 5 of 6 |
| Random 1950 | never **off** | $19k | $38k | -31 % **off** | 3 of 6 / 4 of 6 |

## 2. Start years against each other

Random maps (the only ones where a person picks the year), good player, Normal, profit in 1830 dollars. Target: the richest start earns at most 2x the poorest. Starts the New Game screen calls expert are left out.

| Years | 1830 | 1850 | 1870 | 1900 | Richest / poorest |
|---|---|---|---|---|---|
| 4-5 | $0k | $4k | $102k | $141k | a start loses money **off** |
| 9-10 | $0k | $14k | $177k | $113k | a start loses money **off** |

## 3. Goals

Games to the end of the gold goal's year, good player, Normal. Target: gold in a third to two thirds of them. Bronze and silver are shown, not judged. The bot does not aim for goals: it only earns.

| Game | Bronze | Silver | Gold | Bankrupt |
|---|---|---|---|---|
| Central Europe 1840 | connect by 1875: 0 of 3 | electrifiedTiles 120 by 1930: 0 of 3 | annualProfit 1,100,000 by 1875: 3 of 3 (median 1853) **off** | 0 of 3 |
| Great Britain 1830 | connect by 1845: 0 of 3 | delivered 1,000 by 1850: 0 of 3 | annualProfit 1,000,000 by 1865: 3 of 3 (median 1843) **off** | 0 of 3 |
| US East 1830 | connect by 1860: 0 of 3 | annualRevenue 1,900,000 by 1880: 3 of 3 (median 1855) | cityTier by 1900: 0 of 3 **off** | 0 of 3 |
| US West 1860 | connect by 1870: 0 of 3 | annualRevenue 1,900,000 by 1880: 0 of 3 | annualRevenue 2,300,000 by 1900: 0 of 3 **off** | 0 of 3 |
| Random 1830 | connect by 1850: 0 of 6 | delivered 500 by 1860: 0 of 6 | varies by 1880: 0 of 6 **off** | 6 of 6 |
| Random 1870 | connect by 1890: 2 of 6 (median 1870) | delivered 500 by 1900: 2 of 6 (median 1871) | varies by 1920: 1 of 6 (median 1906) **off** | 2 of 6 |
| Random 1900 | connect by 1920: 3 of 6 (median 1900) | delivered 500 by 1930: 2 of 6 (median 1903) | varies by 1950: 2 of 6 (median 1919) ok | 3 of 6 |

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
