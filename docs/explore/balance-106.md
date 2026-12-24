# Hard by start year (Phase 106)

| Target | Phase 100 | Phase 106 |
|---|---|---|
| Best first line pays back in 1.5-3 years | 8 of 8 | 8 of 8 |
| Hard earns 40-60 % of Normal | 5 of 8 | 8 of 8 |
| Start years within 2x of each other | 2 of 2 | 2 of 2 |
| Gold reached in about half of games | 9 of 9 | 9 of 9 |

## Hard

One setting served all starts: too mild on Great Britain and US East (66 %), too hard on random 1850 (32 %). Tried one at a time (rows in
`data/hard106.jsonl`): credit x0.8 and Normal's crises moved nothing; starting cash and fares do.

- **Starting cash** decides whether the first line can be paid for. US East: $500k 28 %, $600k 66 %, $800k 91 %. Random 1850: $600k 32 %, $800k 51 %.
- **Fares** move every start a little: 15 % less instead of 10 % brings Great Britain to 58 % and US East to 51 %.

So Hard pays 15 % less and starts with 60 % of Normal's cash in 1830, 80 % from 1840, all of it from 1900 to 1949 and 60 % from 1950
(`HARD_START_CASH_SHARE`). Shares now: Central Europe 40 %, Great Britain 58 %, US East 51 %, US West 50 %, random 1850 47 %, 1870 55 %,
1900 60 %, 1950 53 %.

## 1950 and the simple player

It went bankrupt in 1950 in 2 of 6 games on Normal and 4 of 6 on Hard, always the same way: a 45-tile line and one or two small American 4-4-0s, planned by a
rule of thumb that expected the money back in a year. The station sheet shows how few people the towns send. With those figures read, it is
bankrupt in none of 12 games. So the rules of 1950 stay, and the report's simple player reads them now; its other rows changed with it and cannot be
compared with Phase 100's.

## Still off

- Central Europe (40 %) and random 1900 (60 %) sit on the edges of the target. Single games scatter widely (random 1900: 20 % to 90 %).
- Expert starts got harder on Hard: random 1930 28 % (was 39 %), and the good player went bankrupt in 1 of 6 random 1830 games (was 0).
- In 1950 the game still sells engines of 1830. The buy window puts the newest first and picks the fastest, so nobody is led to them; taking them off
  sale made the old simple player go bankrupt in 1 of 6 instead of 2 on Normal. Not done.

## The report

`npm run balance -- --keep-normal=<old code>` keeps the good player's Normal games after a change that only touches Hard or the simple player, and
plays three of them again to prove they are the same.
