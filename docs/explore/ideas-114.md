# Phase 114: design review and ideas

Played at 800 x 360 (touch, American West, 1860, Normal, rival on), then from bench saves of 1865 and
1885 (`tools/bench/rival.ts 1 45 good normal --save=...`), plus a forced bankruptcy.
No source was changed. Screenshots are in
`/tmp/claude-0/s/045705412638/scratchpad/design/shots/` (names below).

Not covered: the Random tab, scenarios, Help, Achievements, Roster. Sound was not listened to.
Left out on purpose: finance screens, rival behaviour, signals, loops, the Line tool, toolbar
regrouping, soundtrack and tunnels (colleagues have them).

## 1. UX faults, worst first

| # | Fault | Screenshot | Where | Bad | Smallest good fix |
|---|---|---|---|---|---|
| 1 | The "New Station" panel covers the very spot being built. At Sacramento the town, track and catchment are all hidden. | `17-st2.png` | `main.ts` `startStationPlacement` (never calls `keepVisibleBesidePanel`) | High | Call `keepVisibleBesidePanel` for the tile, as `openStationById` does. |
| 2 | A station with no shed says only "Needs an Engine Shed". The shed is the last item of the Build tab, far down, $88k. A dead end for a new player. | `43-st3-panel.png`, `44-buildtab.png` | `stationPanels.ts` `openStationPanel` footer (about line 1300) | High | Make the footer button "Build Engine Shed · $88k" (command `buildEngineShed`). |
| 3 | When the Rival button appears, the pill grows upward and covers the Quick build switch ("Qu..."). The other pill buttons also jump 46 px: a tap meant for Goals opened Contracts. | `31-closed.png`, `75-track-tap` in `71-grid.png` | `theme.css` `.quick-build-toggle` (`bottom: 204px`, sized for four buttons), `.float-pill` | High | Put Quick build to the left of the pill, at its foot. Add the Rival button at the top of the pill, or show it from the start. |
| 4 | At 8x, money labels pile into unreadable stacks over stations, trains and the tool column. | `69-grid.png` | `render/deliveryLabels.ts` `addFloatingLabel` (merges per station only, after 3 rows) | High | At 4x and 8x keep one label per station and a 2.5 s merge window. Cap labels on screen at 6, merging stations closer than 80 px. |
| 5 | Electrify in 1865: a red line, "$0", a grey button, and no word why (wires come in 1905). | `76-elec-drag.png` | `main.ts` `planFor` / `dragRuleReason` (track only) | High | Show the plan's reason in the confirm bar: "Electric wires arrive in 1905". |
| 6 | Train panel, Route tab: the stops are below the fold. What shows is a car strip and "Carries 59/60" (of what?). The lay-up button is a pause sign, which reads as "pause the game". | `37-train.png`, `51-stuck.png` | `trainPanels.ts` `layUpButton`, hero and route; `strings.ts` `routes.trainLine` | High | Stops first, car strip below. "59 of 60 travellers a month". Give lay-up its own icon and the words "Lay up". |
| 7 | The car tiles show a bare number (40, 30, 100). No unit, no price. | `21-wizard2.png` | `consistBuilder.ts` `car-tile-cap` (the units live only in a `title` tooltip, useless on touch) | Medium | Show `carCapacityText` and the car's price: "40 seats · $8k". |
| 8 | The queue warning says "add platforms" but offers nothing. A tap only moves the map. | `69-grid.png` | `main.ts` news toast `onTap`; `strings.ts` `trafficJamBusy` | Medium | Tap opens that station's Build tab with the upgrade ready: "Terminal · $85k". |
| 9 | A rival newspaper slip drops over an open panel and hides its title and tabs. | `91-losing-finance.png` | `rivalHeadline.ts` `next`; `theme.css` `.headline` (z 44) | Medium | Wait while a panel is open, or centre it in the map left of the panel. |
| 10 | The mini-map stays drawn when a panel is open. It takes 120 x 130 of the roughly 360 x 320 px of map left, and taps go through it to the map beneath. | `39-industry.png`, `43-st3-panel.png` | `main.ts` render (`miniMapRenderer.draw`) against `handleTap` (`!isPanelOpen()`) | Medium | Do not draw it while a panel is open. |
| 11 | Contract card: "$34k · 30d" beside "by Jul 1865". "30d" is the time left to accept, not to deliver. | `66-contracts.png` | `contractsPanel.ts` (about line 94), `strings.contracts.expiresIn` | Medium | "$34k · offer ends in 30 days". |
| 12 | Text cut off: rival's "Get your first train there before them: the town p..." and Lines' "This year: reven...". | `34-rival.png`, `54-lines.png` | `rivalPanel.ts`; `roster.ts` / `trainPanels.ts` lines list | Medium | Let the line wrap, or shorten to "First train wins the town bonus". |
| 13 | Bulldoze and Double: a tap does nothing and nothing says "drag along the track". | `71-grid.png` | `main.ts` `handleTap` in build modes | Medium | A one-line hint on tap: "Drag along your track". |
| 14 | The first view shows one town. The tip says "drag between two towns"; the second is off screen. | `06-start.png` | `main.ts` new game camera; `hints.ts` | Medium | Open zoomed to fit the biggest town and its nearest neighbour. |
| 15 | No way to load from inside a game: the menu has Save and Main menu only. | `59-menu.png` | `menuPanel.ts` `openMenuPanel` | Medium | Add "Load Game" beside "Save Game" (the screen exists). |
| 16 | Buying a train, step 3: the route sheet covers the lower half and the second station sits under the top bar. | `23-wizard3.png` | `buyTrainWizard.ts` route step; `main.ts` | Medium | Pan so all pickable stations fit above the sheet. |
| 17 | Targets under 44 px: title buttons 38, wizard close and back 36, "Where to" 18, loading rule 20-24, suggestion chip 24, jam chip 26. | `02-title.png`, `20-wizard1.png`, `19-tap-station.png` | `theme.css` `.title-btn`, `.train-order-rule-btn`, `.cb-suggest-btn`, `.stuck-chip` | Medium | Add them to the Phase 72 invisible 44 px hit-area rule. |
| 18 | Goals: a late goal shows a red "Overdue", though it can still be won. "+$136k" looks like cash but is land credit. | `81-grid.png`, `32-goals.png` | `goalsPanel.ts` `goalCard`; `goalTracking.ts` | Medium | "Late, still pays". Mark the reward with a land icon and "land". |
| 19 | New Game on the American West: the rival switch squeezes the map cards and cuts their text. It will show on every map once the rival is everywhere. | `04-ng-uswest.png` | `newGameScreen.ts`; `theme.css` `.rival-option` | Medium | Put the switch in the bottom bar beside difficulty. |
| 20 | Engine picker: five bars with icons only, and unexplained dots. | `20-wizard1.png` | `buyTrainWizard.ts`, `locoStats.ts` | Low | One short word per bar: speed, cars, power, upkeep, reliability. |
| 21 | "Undo +$57k" stays up after a train uses the station, when the tap can only be refused. It also covers the map. | `25-bought.png` | `undo/undo.ts` `undoable` (skips the check `undoLast` makes) | Low | Return null from `undoable` when the blocker check fails. |
| 22 | A losing train says "-$8k/yr, load 0 %" and nothing about why. | `92-losing-trains.png` | `trainPanels.ts` list rows | Low | Second line "Nothing to load here" when no car can fill on its route. |

## 2. The whole game, as a designer

Time: one game day is 1 s at 1x, so a year is 6 minutes at 1x and 45 s at 8x.

| Minute | What the player does | Tension | Where it sags |
|---|---|---|---|
| 5 | Track, two stations, first train, first fare | Which two towns? | Six steps before anything moves. The Line tool fixes this. |
| 20 | Second and third lines, first freight chain, rival appears | Cash is short: next line or more trains? Race to a town. | Best part of the game. |
| 60 | 30 to 60 trains, jams, board meetings, contracts | Board course; which jam to fix | Repeats: buy, unjam, buy. News floods with breakdowns. |
| 180 | 80+ trains, $14M+ cash (bench, 1885), goals done or "Overdue" | Buy the rival (a good one) | Money buys nothing new. No end. |

What the older critique said still holds:

- **Little pushes back late.** Panics and washouts are a banner and a news line (`80-late.png`).
- **No finish on random maps.** Gold is due in year 50; reaching it opens one side panel and play goes on.
- **More of the same.** The 1885 screen is the 1865 screen with more trains.
- **Big moments are small.** "Goal reached! Silver" is a narrow panel while the game runs at 8x (`85-newyear.png`).
- **Nothing is mine.** 120 trains called "Train 120". History lists achievements, not the company's story.

| Game | What it does well | What to borrow |
|---|---|---|
| Railroad Tycoon Deluxe | Retire with a score and a title; rate wars; a named priority shipment | A finish, a score, a timed run |
| Railroad Tycoon II / 3 | Scenarios with bronze, silver, gold by a year; stock games; company story | Clauses with a deadline |
| Transport Tycoon / OpenTTD | Named vehicles, station ratings, towns that remember; bridges and terrain | Places and trains with identity |
| Railway Empire | Tasks per era, town growth you can see, races | Eras that change the job |
| Mini Metro | 20-minute game, one rising pressure, a clear end, weekly seed | A short mode; one number to beat |

Iron & Steam already has goals, contracts, a board, town events, a rival, eras and scenarios. What is
missing is less "more systems" and more **shape** (a start, a climax, an end) and **memory**.

## 3. Ideas

| # | Idea | Effort | Balance risk |
|---|---|---|---|
| A | The Charter: a 15-year game with an ending | S/M | None (opt-in, reads only) |
| B | Front page: big moments | S | None (view only) |
| C | Named trains and the record book | S/M | None |
| D | Great Works: the late game spends its money | M | Low (sink) |
| E | The Fast Mail: one timed run against the clock | M | Low |
| F | Snow on the pass: terrain decision | M | Medium |
| G | Car ferry: a second way over water | M | Medium |
| H | Found a town | M/L | Medium-high |
| I | Trouble-shooter: three problems, one tap each | S/M | None |
| J | This week's line: a shared seed and a score | S | None |

### A. The Charter (short game, real ending)
*Experience:* The bank gives you 15 years and three clauses. On the last day the books close, a front
page judges you, and you get one to three stars to beat next time.

Rules:
1. Chosen on New Game; any map; 15 years.
2. Clauses: towns served, company worth, and (rival on) be worth more than them, else yearly profit.
3. One star per clause met on the last day.
4. A yearly line shows how you stand.
5. At the end: stars, best score saved, "Play on" or "New game".

*Modules:* `data/charter.ts`, `sim/charter.ts`, new game screen, goals panel, one end screen.
*Why it beats others:* fixes "no finish" for every map at once, and needs no new economy.

### B. Front page (big moments feel big)
*Experience:* The first time your train reaches a new city, the game stops and a newspaper fills the
screen with your engine on it. You remember that line.

Rules:
1. Triggers: first arrival ever; first train to each city-tier town; a goal; first $1M year; rival bought; year 25 and 50.
2. Pauses; one button; restores the old speed.
3. At most one per game year, except goals and the rival.
4. Shows name, year, one figure.
5. Setting: Front pages on/off.

*Modules:* `ui/frontPage.ts`, a `moments` list in state, sound cue already there.
*Why:* the cheapest way to make play feel eventful. Reuses the rival slip's paper style.

### C. Named trains and the record book (stories)
*Experience:* You name your first engine "Golden Gate". Years later its page says 41,000 km, $2.1M
earned, broke down nine times, and holds the fastest run to Sacramento.

Rules:
1. Any train can be renamed (24 letters); suggestions per map.
2. Each train keeps: year bought, arrivals, earnings, breakdowns, best run.
3. Company records: best earner in a year, fastest run, biggest load, longest serving.
4. A broken record makes a news line.
5. Selling a record holder keeps its name in the book.

*Modules:* `sim/records.ts`, rename command, train panel, history screen.
*Why:* turns 120 identical rows into characters. No money changes hands.

### D. Great Works (a different late game)
*Experience:* With millions idle, you raise a Grand Central, a viaduct or a world's fair line over
several years. It changes the city on the map and counts for your final standing.

Rules:
1. Opens when worth passes a mark, after year 20.
2. One work at a time; paid monthly over 3 to 6 years.
3. Needs a feat too (deliver steel and lumber to the site).
4. Reward: prestige, a new skyline, a small local boost.
5. Stop it and the money is lost.

*Modules:* `data/works.ts`, `sim/works.ts`, city art, station panel.
*Risk:* keep the boost tiny. *Why:* gives late cash a purpose and uses freight chains in a new way.

### E. The Fast Mail (tension in the middle and late game)
*Experience:* The Post Office wants a bag across the continent in N days. You pick your best engine,
clear its path, and watch the clock.

Rules: offered every 8 to 10 years; two named ends; one train you choose; pays a lump and a plaque if
on time; nothing lost if late. *Modules:* `sim/contracts` (new kind), a countdown chip.
*Why:* makes engine choice, signals and passing loops matter at one vivid moment.

### F. Snow on the pass (new terrain decision)
*Experience:* The short way over the mountains shuts in bad winters. You pay for snow sheds, take the
long way round, or gamble.

Rules: track above a height is "snow line"; December to February trains there run at half speed; a
hard winter (announced) stops it for a month; a snow shed per tile removes both; random maps only at
first. *Modules:* `data/track.ts`, `movement.ts`, build preview, terrain art.
*Risk:* mountain maps and goals need a new balance run. *Why:* a real route choice; pairs with tunnels later.

### G. Car ferry
*Experience:* A wide bay: a dear bridge, or a cheap slow ferry that takes one train at a time.
Rules: two ferry slips on facing shores; fixed crossing days; one train aboard; queue at the slip;
upkeep yearly. *Modules:* track graph (special edge), movement, art. *Why:* an early cheap option that
becomes a bottleneck to replace. Riskier than F in the path code.

### H. Found a town
*Experience:* You put a depot on empty prairie and buy the land. A town with your choice of name grows
there if you serve it. Rules: once per 10 years; depot far from towns; grows from deliveries; land sold
back as it grows; rival may not. *Modules:* cities, growth, map content. *Why:* strong story, but it
touches passenger balance.

### I. Trouble-shooter
*Experience:* A spanner chip shows "3". Tap it: each line says what is wrong and has one button that
fixes it. Rules: jams, no shed, too few platforms, losing train, waiting crowd; sorted by money lost;
one command each; never automatic. *Modules:* `ui/doctor.ts`, `jamDiagnosis.ts`. *Why:* answers "it
keeps asking me to build things". Overlaps the automatic works department, so build after it.

### J. This week's line
*Experience:* Everyone gets the same map this week and 10 years. You chase one number. Rules: seed from
the date (chosen in the UI, not the sim); 10 years; score is company worth; best kept on the phone.
*Why:* replay at near no cost, after A exists.

## 4. Build these three now

**A (Charter), B (Front page), C (Named trains and records).** Each is about a day for one engineer,
changes no price, demand or speed, and leaves a game without it as before. Together they give a finish,
a climax and a memory. D is the next one after these.

### 4.1 The Charter

**State** (optional): `charter?: { endYear: number; clauses: CharterClause[]; result?: { stars: 0|1|2|3; year: number; met: boolean[] } }`,
`CharterClause = { type: "towns" | "worth" | "profit" | "beatRival"; target: number }`.

**Commands:** none in play. New game option `charter: true` builds it from `data/charter.ts`.
`closeCharter(state)` marks the result seen ("Play on"). The yearly step judges once, when
`year >= endYear`, using no random numbers.

**Numbers** (`data/charter.ts`): 15 years. Do not guess targets: run the existing good player on each
map and start year, seeds 1-6, read year 15, and set towns = 0.6 x median towns served, worth = 0.5 x
median worth (x 0.8 on Easy, x 1.2 on Hard), profit = 0.5 x median yearly profit. With a rival the third
clause is "worth more than them". Store the table; a test holds it.

**UI at 800 x 360:**
- New Game bottom bar: two-way switch "Open game | Charter · 15 years" (44 px). Put the rival switch there too (fault 19).
- Goals panel: a top card "Charter · 9 years left" with three rows, each a bar and "7 / 10 towns".
  Region goals stay below.
- Top bar date gains "· 9 y left".
- End: full screen like `scenarioEnd.ts`. Title "The charter closes", three stamps (met or missed, with
  figure against target), buttons "Play on" and "New game" (44 px, bottom row). Game paused.
- Best stars per map in `save/profile.ts`, shown on the region card.

**Tests:** unit: clauses judged at the boundary; judged once; old save loads; a game without a charter
gives the same state hash as before; targets match the table. E2E `phase114-charter.spec.ts`: start a
charter, run 15 years by debug, see the end screen fit 800 x 360, "Play on" resumes.

### 4.2 Front page

**State:** `moments?: string[]` (keys already shown, e.g. `"first-arrival"`, `"city:4"`, `"million"`).
The sim pushes `pendingMoments` as it does `pendingGoalCelebrations`; nothing else reads it. Set it only
from facts: delivery, goal tracking, yearly rollover, rival buy.

**Commands:** none. `dismissMoment` may stay in the UI queue.

**UI:** `ui/frontPage.ts`. A 560 x 280 cream sheet, centred, over a dim scrim. Masthead with date,
Playfair headline (two lines at most), engine art or town name plate, one figure line, button
"Carry on" (200 x 44). Saves the speed, pauses, restores. Goal celebrations use it instead of the side
panel. Settings toggle "Front pages" (default on; off keeps toasts). Wait while a build drag, wizard or
another card is open.

**Numbers:** at most one per game year, goals and rival excepted. Cities count from tier "city"; with
none such, the first three new towns.

**Tests:** unit: each trigger fires once; the yearly limit; old save does not replay past firsts (seed
`moments` on load from what is already true); no effect on cash or random streams. E2E: first arrival
shows the page, game paused, button inside the screen, speed restored.

### 4.3 Named trains and the record book

**State** (all optional): `Train.custom?: string`; `Train.career?: { arrivals: number; breakdowns: number; bestRunKmh?: number; bestYear?: number }`
(earnings, distance and purchase date exist). `records?: { bestEarner?, fastestRun?, biggestLoad?, longest? }`,
each `{ value, trainName, year, place? }`.
Keep `Train N` as the default: news, tests and old saves do not change.

**Commands:** `renameTrain(state, trainId, name)`: trim, 1 to 24 characters; `{ok:false, reason}`
otherwise. Updates `train.name`, so every screen follows.

**Sim:** `sim/records.ts`, pure: `onArrival` (arrivals, run speed = leg distance over ticks, load),
`onBreakdown`, `yearlyRecords`. Records are written only, never read by the economy.

**UI:**
- Train panel header: the pencil button already used for stations (44 px hit area), opening `textPrompt`,
  with three suggestion chips from `data/trainNames.ts` (30 names a region).
- Stats tab: "Career" rows: in service since, km, earned, arrivals, breakdowns, best run.
- After the first train is bought, one quiet toast: "Give her a name?" (tap opens the prompt).
- Company history: a "Records" row of four small plaques in two columns; tap goes to the train if it still runs.
- News: "Record: Golden Gate, Sacramento run at 52 km/h" at most twice a year, and not in the first year.
- Trains list: a star beside record holders.

**Numbers:** a run counts for speed only over 20 tiles or more; a record news needs 3 % better.

**Tests:** unit: rename limits; arrivals and records update; selling keeps the record; determinism; old
save loads with no career. E2E: rename through the panel, name shows in the list, history shows a plaque.
