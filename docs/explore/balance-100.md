# First lines and late starts (Phase 100)

Measured with the full report (280 games, `docs/BALANCE_REPORT.md`) after the changes.

| Target | Phase 99 | Phase 100 |
|---|---|---|
| Best first line pays back in 1.5-3 years | 4 of 10 (old measure) | 8 of 8 |
| Hard earns 40-60 % of Normal | 6 of 10 | 5 of 8 |
| Start years within 2x of each other | 2 of 2 (without 1950) | 2 of 2 (with 1950) |
| Gold reached in about half of games | 6 of 6 | 9 of 9 |

Expert starts (1930, random 1830) are shown and not judged; in Phase 99 they were judged.

## What was wrong

- **The first-line figure.** It divided the first line's cost by the whole company's profit. Each opening line is now built on its own
  (`tools/bench/balance/firstLines.ts`). Central Europe, Great Britain, US East, random 1850, 1870 and 1900 were on target all along.
- **US West** had grain, livestock, coal and iron ore and nobody who bought them: the best first line took 6 years. Now 2.5.
- **Late starts** had mines and farms the size of 1830: 9.7 years in 1930, 6.5 in 1950. Now 4.0 and 1.8.

## What changed

- US West: flour mills at Stockton, packing houses at Denver, steel works at Pueblo.
- Raw producers of a company that starts after 1900 start grown, 2.3x from 1930 (US rail freight). Ranches follow meat production: 1.2x in 1930,
  1.6x in 1950. With 2.3x for ranches as well, 1950 earned 2.6 times what 1870 did in years 4-5; with 1x, 1950 fell to the poorest start.
  Confirmed: 22.1 billion lb of meat in 1950 (USDA, Livestock and Meat Situation 60). The 1900 and 1930 meat figures and the freight tons are from memory.
- 1950 is no longer expert, and Hard starts there with its own cash, $1.2M: with Normal's $2.0M it earned 84 % of Normal, now 56 %.
  Tried and dropped: $1.5M on Normal (the simple player: 3 of 6 bankrupt instead of 2).
- Goals from whole games with the money goals out of reach (`data/goalgames100.jsonl`): US West silver $2.0M revenue by 1880 and gold $2.7M by 1900,
  US East silver $4.0M by 1880. A random map's gold has one row per start year: the median best year of thirty, and a tenth more because the goal
  is due after fifty.

## The bench players

- The good player sells freight to ports. The simple player now heeds the buy window's note that works need another input: without that it
  hauled coal alone to the new Pueblo mill, which filled up, and went bankrupt in all three US West games.
  A person sees the note only when buying the train, after the track is built.

## Still off

- Hard: Great Britain and US East 66 % of Normal (too mild), random 1850 32 % (too hard). One setting serves all of them.
- The simple player still goes bankrupt in 1950 in 2 of 6 games on Normal and 4 of 6 on Hard (3 and 4 before).
- Random maps' gold is measured on two to five money goals per start year; 13 of 22 games reach it.
