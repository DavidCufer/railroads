/** All user-facing strings live here (CLAUDE.md hard rule), including dev-only debug UI. */
export const strings = {
  /** Phase 90: route demand on the station and train panels (SPEC 9.5d). */
  routes: {
    /** The link under the station's routes that opens the route list. */
    listLink: "Routes \u25b8",
    /** "carried 43/85": the people who boarded here for that town over about a month / the route's people a month. */
    row: (carried: number, demand: number) => `carried ${carried}/${demand}`,
    rowTitle: (name: string, carried: number, demand: number, days: number) =>
      `${name}: carried ${carried} of ${demand} a month; the platform holds ${days} days of arrivals`,
    /** Train panel, first leg. The Route tab has room for the first figure only. */
    trainLine: (carried: number, demand: number) => `Carries ${carried}/${demand}`,
    trainSentence: (carried: number, demand: number, more?: number) =>
      more === undefined
        ? `Carries ${carried} of ${demand} a month: full`
        : `Carries ${carried} of ${demand} a month, one more train +${more}`,
    trainTitle: (carried: number, demand: number, more?: number) =>
      more === undefined
        ? `Carried ${carried} of ${demand} a month: the route is full, another train adds nothing`
        : `Carried ${carried} of ${demand} a month: another train adds about ${more} a month`,
  },
  app: {
    exitGameConfirm: "Exit game?",
  },
  ui: {
    close: "Close",
    cancel: "Cancel",
    back: "Back",
    actions: "Actions",
    stats: "Stats",
    nothing: "Nothing yet",
    moreInfo: "More information",
  },
  topBar: {
    pause: "Pause",
    menu: "Menu",
    cash: "Finance",
    stuck: (n: number) => `${n} ${n === 1 ? "train needs" : "trains need"} attention — tap to jump`,
    era: (name: string, year: number) => `Newest engine: ${name} (${year}) — open Roster`,
  },
  menu: {
    title: "Menu",
    music: (on: boolean) => (on ? "Music on" : "Music off"),
    game: "Game",
    saveGame: "Save Game",
    settings: "Settings",
    mainMenu: "Main menu",
    roster: "Roster",
    overlays: "Overlays",
    overlayNames: {
      catchments: "All catchments",
      cargoHeatmap: "Cargo supply heatmap",
      trackType: "Track type colors",
      trainProfit: "Train profit colors",
    },
    cargoHeatmapPrompt: "Cargo",
    miniMap: "Mini-map",
  },
  miniMap: {
    label: "Map",
  },
  toolbar: {
    track: "Track",
    double: "Double",
    electrify: "Electrify",
    station: "Station",
    bulldoze: "Bulldoze",
    info: "Info",
  },
  city: {
    /** Phase 35C: under the town's passenger figure (its total travel demand): the part trains reach. */
    connectedTitle: "Reached by train",
    connectedCount: (n: string, pct: number) => `${n}/mo · ${pct} %`,
    notReached: "Not reached yet",
    tierNames: {
      village: "Village",
      town: "Town",
      city: "City",
      metropolis: "Metropolis",
    },
    growing: "Growing",
    stagnant: "Stagnant",
    civicInvestment: "Civic Investment",
    civicInvestmentDesc: "+15% population and an immediate growth tick",
    civicInvestmentCooldown: (years: number) => `Available again in ${years}y`,
    servedBy: "Served by",
    servedByNone: "No station nearby yet",
    noSupplies: "Nothing to ship",
    civicNeedsRail: "Needs a rail link",
    civicInvestmentShort: "+15% pop",
    noStationIn: (name: string) => `No station in ${name} yet`,
    growthTitle: "Growth",
    nextTier: "Next tier",
    nextTierValue: (tier: string, population: string, unlocks: string) =>
      unlocks
        ? `${tier} at ${population} — unlocks demand for ${unlocks}`
        : `${tier} at ${population} — bigger, more passengers`,
    topTier: "Largest size reached",
    growthHint: "Growth: deliver passengers, mail, food and goods. Bigger cities send more people.",
  },
  industry: {
    produces: "Produces",
    consumes: "Consumes",
    perMonth: "/mo",
    perMonthNote: "/mo",
    availableFrom: "Available from",
    /** PLAN Phase 18 D: "Makes Goods from Steel or Lumber" / "Needs Coal and Iron ore". */
    makes: "Makes",
    makesFrom: "from",
    needs: "Needs",
    or: "or",
    and: "and",
    nearestSources: "Nearest sources",
    nearestBuyers: "Nearest buyers",
    /** A works that needs several inputs, before anything is built for it (Phase 101). */
    needsInputs: (works: string, cargos: string) => `${works} stops buying without ${cargos}`,
    needsBoth: (works: string, cargos: string) => `${works} needs both ${cargos}`,
    accepts: "Accepts",
    chainHere: (name: string) => `${name} (this one)`,
    chainShow: (name: string) => `Show nearest ${name}`,
    since: (year: number) => `Since ${year}`,
    kind: "Industry",
    recipeMakes: (outputs: string, inputs: string) => `Makes ${outputs} from ${inputs}`,
    recipeNeeds: (inputs: string) => `Needs ${inputs}`,
    recipeProduces: (outputs: string) => `Produces ${outputs}`,
    noSourceNearby: "None on the map yet",
    showOnMap: "Show on map",
  },
  build: {
    /** PLAN Phase 33: the build preview proposes the smallest legal connection when a drag breaks a rule. */
    suggestedTitle: "Smallest legal connection",
    suggestedToast: (reason: string) =>
      `${reason}. Here is the smallest legal connection — tap Build to lay it.`,
    /** One short line beside the red cost label while dragging (PLAN Phase 59 item 1). */
    dragReasons: {
      sharpTurn: "Too sharp to join here",
      midTileCrossing: "Can't cross mid-tile",
      junctionOnBend: "Can't join on a bend",
      tooManyBranches: "One branch per side only",
      junctionsTooClose: "Junction too close to another",
      stationBend: "Too sharp to join a station",
    },
    reasons: {
      "no-path": "Drag to draw a path first",
      blocked: "No valid route or bridge there",
      sharpTurn: "Too sharp — trains can't turn more than 45° here",
      midTileCrossing:
        "Lines can't cross mid-tile — cross at a station or a tile the other line runs through",
      junctionOnBend: "Can't join on a bend — branch off a straight stretch of the line",
      tooManyBranches: "Only one branch per side at a junction — join further along",
      junctionsTooClose: "Junctions need 2 tiles between them — join further along the line",
      stationBend: "Too sharp — trains can't run through a station at more than 45° to the line",
      "not-junction": "Not a junction",
      "not-crossing": "A flyover needs two lines crossing straight over",
      "trains-turn-here": "Trains turn here: a flyover carries two straight lines",
      "flyover-here": "A flyover stands here",
      "tunnel-here": "A tunnel runs under there: nothing can join or cross it",
      "cant-afford": "Not enough cash",
      "no-track-to-upgrade": "No single track to upgrade there",
      "overhaul-not-needed": "This locomotive is too young to need an overhaul",
      "no-bridge-to-rebuild": "There is no washed-out bridge to rebuild",
      "no-track-to-relay": "That track is not worn enough to need relaying",
      "not-era-available": "Not available yet",
      "already-improved": "Already built here",
      "nothing-to-bulldoze": "No track there to bulldoze",
      "train-on-track": "A train is using this track",
      "station-no-track": "Needs a straight or dead-end track tile",
      "station-occupied": "There's already a station there",
      "invalid-station": "That station doesn't exist",
      "station-in-use": "Trains still stop there — change their orders first",
      "last-engine-shed": "That's your only Engine Shed — you couldn't buy trains without it",
      "invalid-station-upgrade": "Can't upgrade to that type",
      "invalid-station-name": "Enter a name",
      "no-engine-shed": "This station has no Engine Shed",
      "invalid-locomotive": "That locomotive isn't available",
      "steam-phased-out": "Steam locomotives can't be bought after 1960",
      "too-many-cars": "Too many cars for that locomotive",
      "invalid-consist": "That consist isn't valid for this locomotive",
      "invalid-train": "That train doesn't exist",
      "invalid-orders": "Orders need 2-8 valid stations",
      "not-at-station": "Only a train standing at a station can be laid up",
      "not-laid-up": "That train is not laid up",
      "invalid-loan-amount": "Amount must be a multiple of $100k",
      "credit-limit-exceeded": "That would exceed your credit limit",
      "invalid-city": "That city doesn't exist",
      "city-not-connected": "Connect this city by rail first",
      "civic-investment-cooldown": "Civic Investment is on cooldown here",
      "invalid-contract": "That offer is gone",
      "too-many-contracts": "Two contracts at a time — finish one first",
      "course-not-offered": "The board has moved on.",
      "rival-not-for-sale": "Its owners do not sell",
    },
    confirmBuild: "Build",
    confirmUpgrade: "Upgrade",
    confirmElectrify: "Electrify",
    confirmBulldoze: "Bulldoze",
    stationBendWarning: (name: string) =>
      `Trains can stop at ${name} but can't run through it — the line bends too sharply there`,
    bulldozeHint: "Drag along a whole track piece",
    removeStation: "Remove",
    removeStationTitle: (name: string) => `Remove ${name}?`,
    stationInUse: (name: string, trains: string[]) =>
      `${name} is still on the orders of ${trains.join(", ")} — change their orders first`,
    bridgeWood: "Wood bridge",
    bridgeStone: "Stone bridge",
    bridgeSteel: "Steel bridge",
    tapToChangeBridge: "Tap to change bridge type",
    quickBuild: "Quick build",
    /** Phase 104: takes the last build back at its full price ("Undo +$50k"; after bulldozing "Undo -$3k"). */
    undo: (refund: string) => `Undo ${refund}`,
  },
  station: {
    /** PLAN Phase 29 D: what a demand tile's tap says, e.g. "Accepted by: Trieste Port (export)". */
    acceptedBy: {
      text: (names: string[]) => `Accepted by: ${names.join(", ")}`,
      city: (name: string) => `${name} (city)`,
      industry: (near: string, industry: string, export_: boolean) =>
        `${near ? `${near} ` : ""}${industry}${export_ ? " (export)" : ""}`,
    },
    /** PLAN Phase 29 B: Build tab → Demolish station (two-tap confirm). */
    demolish: {
      label: (refund: string) => `Demolish station +${refund}`,
      confirm: (refund: string) => `Tap again to demolish +${refund}`,
      note: (trains: number) =>
        `${trains} ${trains === 1 ? "train stops" : "trains stop"} here — the stop is removed from ${trains === 1 ? "its" : "their"} orders. Cargo waiting here is lost; the track stays.`,
    },
    /** PLAN Phase 18 C: Warehouse transfer hub. */
    transferTitle: "Waiting for transfer",
    transferEmpty: "Warehouse: trains can leave any cargo here for another train to pick up",
    transferFrom: (cargo: string, origin: string) => `${cargo} from ${origin}`,
    unknownOrigin: "elsewhere",
    types: {
      depot: "Depot",
      station: "Station",
      terminal: "Terminal",
    },
    newStationTitle: "New Station",
    platforms: (n: number) => `${n} platforms`,
    terminalRecommended: (trains: number, platforms: number) =>
      `Terminal recommended — ${trains} trains call here but it has ${platforms} platforms`,
    type: "Type",
    tapTrackTile: "Tap a straight or dead-end track tile to place a station",
    catchment: "Catchment",
    maxTrainLength: "Max cars",
    storagePerCargo: "Storage",
    yearlyMaintenance: "Upkeep / year",
    upkeepBreakdown: (building: string, staff: number, wages: string) =>
      `${building} building + ${staff} staff (${wages} wages) a year`,
    perMonth: "/mo",
    /** PLAN Phase 16: city/station Supplies chips spell out "/ month" plus the cargo's unit word
     * (if any) instead of a bare number, so "42" reads as "42 / month" and "13" as "13 bags /
     * month" — the play-test's "I don't understand the passenger numbers" complaint. */
    supplyRate: (unit: string) => `${unit ? ` ${unit}` : ""} / month`,
    /** PLAN Phase 16: the station panel's "Waiting" line, e.g. "12 passengers waiting". */
    waitingCount: (amount: string) => `${amount} waiting`,
    /** "Waiting 41 · next train ~6d" */
    waitingLine: (n: number, days?: number) =>
      days === undefined ? `Waiting ${n}` : `Waiting ${n} · next train ~${days}d`,
    reachMore: (n: number) => `+${n} more`,
    supplies: "Supplies",
    perMonthNote: "/mo",
    /** Passengers a month to each town if a train runs there (Phase 93): shown until a passenger train calls. */
    previewRoute: (town: string, n: number) => `${town} ${n}`,
    previewRoutesTitle: "Passengers a month to each town, once a train runs there",
    /** PLAN Phase 35: the "Where passengers go" detail sheet (tap the passenger supply tile). */
    destinations: {
      title: "Routes from here",
      subtitle: (station: string) => `${station} · passengers per month`,
      tapHint: "Where to ▸",
      total: (n: string) => `Your routes from here can send about ${n} passengers a month.`,
      notConnected: "Not served yet",
      notConnectedHint: "Run a train from here to these towns to win their travellers.",
      /** "+12 Trieste": the travellers a town would send here a month. */
      chip: (perMonth: string, town: string) => `+${perMonth} ${town}`,
      more: (n: number) => `+${n} more`,
      none: "No train runs from here yet. Passengers appear once a train calls.",
    },
    /** Phase 40: the long-haul chain's one line under the supply chips. */
    chainPay: (sink: string, perTon: number, perYear: string) =>
      `Pays on arrival at the ${sink}: ~$${Math.round(perTon).toLocaleString("en-US")}/t · ~${perYear}/yr at full output`,
    /** Phase 78: an industry's output shared between stations ("Smelter: 50 % here, 50 % via Smelter 2"). */
    outputSplit: (works: string, here: number, others: Array<{ pct: number; station: string }>) =>
      `${works}: ${here} % here${others.map((o) => `, ${o.pct} % via ${o.station}`).join("")}`,
    /** Phase 42: small towns lose local trips to buses and cars. */
    roadCompetition: (pct: number, since: number) =>
      `Road competition: \u2212${pct} % since ${since}`,
    /** Phase 41: production that did not fit the pile last month; the bigger type's pile when one would help. */
    pileFull: (n: number, unit: string, terminalCap?: number) =>
      `Pile full: ${n} ${unit} lost last month${terminalCap ? ` · Terminal holds ${terminalCap} ${unit}` : ""}`,
    /** Phase 36: one-line output trend of a raw producer under its supply chip. */
    growth: {
      up: (pct: number) => `↑ ${pct} %/yr`,
      down: (pct: number) => `↓ ${pct} %/yr`,
      details: "details",
      hint: "Grows when trains carry most of its output",
    },
    /** PLAN Phase 33: a processor in the catchment (Steel Mill …) — what it got and made last month. */
    processing: {
      full: "full",
      perMonth: "/mo",
      onTheWay: "On the way",
      details: "details",
      note: (product: string) => `Deliveries are made into ${product} at the end of each month.`,
    },
    tabs: { cargo: "Cargo", trains: "Trains", build: "Build" },
    noDemands: "Accepts nothing yet",
    noSupplies: "Nothing to ship yet",
    accepts: "Demands",
    engineShedFree: "Free Engine Shed",
    engineShedBuilt: "Engine Shed",
    buildEngineShed: "Build Engine Shed",
    waterTowerBuilt: "Water Tower",
    buildWaterTower: "Build Water Tower",
    /** Under the station types: part of the price above. */
    landIncluded: (land: string) => `${land} of it is land`,
    rename: "Name",
    upgradeToPrefix: "Upgrade to ",
    build: "Build",
    improvements: "Improvements",
    improvementNames: {
      postOffice: "Post Office",
      hotel: "Hotel",
      warehouse: "Warehouse",
      coldStorage: "Cold Storage",
      freightYard: "Freight Yard",
      livestockPens: "Livestock Pens",
    },
    improvementAvailableFrom: (year: number) => `Available from ${year}`,
    /** PLAN Phase 26B: one-line benefit under each improvement tile in the Build tab. */
    improvementBenefit: {
      postOffice: "Mail +50% here",
      hotel: "Passengers pay +25% here; the town grows faster",
      warehouse: "2× storage; waiting cargo doesn't spoil; trains can hand cargo over",
      coldStorage: "Food & livestock keep fresh here; +15% pay",
      freightYard: "Trains load and unload 2× faster",
      livestockPens: "Needed to load livestock here",
    },
    results: {
      title: "Results",
      none: "Nothing sent from or delivered to this station yet — run a train that loads here.",
      /** Shown instead of "$0" when cargo was sent but the trip has not been paid yet (fares are paid on arrival). */
      pending: "on arrival",
      unservedHint: "Platform full \u2014 run more trains.",
      /** Heads of the results table. */
      sentHead: "Sent",
      faresHead: "Fares",
      deliveredHead: "Delivered",
      deliveredTitle: (fares: string) => `Fares for these: ${fares}`,
      unserved: (n: number, fares: string) => `${n} unserved, ${fares}`,
      lastMonthNote: "Last month. Fares go to the station that loaded the cargo, paid on arrival.",
      thisMonthNote:
        "This month so far. Fares go to the station that loaded the cargo, paid on arrival.",
      thisYearNote:
        "This year so far. Fares go to the station that loaded the cargo, paid on arrival.",
      lastYearNote: "Last year. Fares go to the station that loaded the cargo, paid on arrival.",
    },
    estimate: (money: string) => `≈ +${money}/yr at current traffic`,
    waterTowerBenefit: "Steam engines refill water here",
    engineShedBenefit:
      "Buy and service trains here (breakdowns −50%); repair crews start from the nearest shed — more sheds, shorter call-outs",
    /** "Why?" hints shown under a tile when the improvement would (not) help right now. */
    why: {
      needsCity: "No town or city in range",
      ranchInRange: "A livestock ranch is in range",
      noRanch: "No livestock ranch in range yet",
      foodInRange: "Food or livestock is produced in range",
      noFood: "No food or livestock in range yet",
    },
    /** Station type upgrade card: what the next type adds. */
    upgradeBenefit: (side: number, platforms: number, faster: number, cars: number) =>
      `Catchment ${side}×${side} · ${platforms} platforms · ${faster > 0 ? `loads ${faster}% faster` : "standard loading"} · up to ${cars} cars`,
  },
  trains: {
    buyTitle: "Buy Train",
    /** On the disabled Next / Confirm button: a train with no cars earns nothing. */
    addACar: "Add cars",
    needsEngineShed: "Needs an Engine Shed",
    locomotive: "Locomotive",
    cars: "Cars",
    orders: "Orders",
    buy: "Buy",
    sell: "Sell",
    sellConfirm: "Tap again to sell",
    sellFor: (refund: string) => `Sell +${refund}?`,
    status: "Status",
    speed: "Speed",
    consist: "Consist",
    empty: "Empty",
    none: "No trains yet.",
    listTitle: "Trains",
    addStop: "+ Add stop (tap a station)",
    tapAStation: "Tap a station on the map…",
    trainsButton: "Trains",
    newBadge: "New!",
    locoTypes: {
      steam: "Steam",
      diesel: "Diesel",
      electric: "Electric",
    },
    /** Phase 53C: the loading status while the train reverses at the end of its run. */
    turningName: "Turning",
    layUp: "Lay up",
    cancelLayUp: "Cancel lay-up",
    laysUpAt: (station: string) => `Lays up at ${station}`,
    laysUpNext: "Lays up at its next stop",
    backInService: "Back in service",
    returning: (days: number) => `Back in service in ${days} ${days === 1 ? "day" : "days"}`,
    statusNames: {
      loading: "Loading",
      moving: "Moving",
      waitingForBlock: "Waiting for the line",
      waitingForStation: "Waiting for a platform",
      noRoute: "No route",
      stuck: "Stuck",
      broken: "Broken down",
      laidUp: "Laid up",
    },
    loadingRules: {
      auto: "Auto",
      fullLoad: "Full load",
      unloadOnly: "Unload only",
      passThrough: "Pass through",
      /** Unload everything into the Warehouse's transfer stock (PLAN Phase 18 C). */
      transfer: "Unload all (transfer)",
    },
    routeNotElectrified: "Route not electrified",
    /** Repair crews (Phase 26A). */
    repairArriving: (station: string, days: number) =>
      `Broken down — repair crew from ${station} arriving in ${days} ${days === 1 ? "day" : "days"}`,
    repairArrivingFar: (station: string, days: number) =>
      `Broken down — no Engine Shed, slow crew from ${station} arriving in ${days} ${days === 1 ? "day" : "days"}`,
    repairing: (days: number) =>
      `Repair crew at work — back on the line in ${days} ${days === 1 ? "day" : "days"}`,
    /** SPEC §7.5: "the train panel says what they are waiting for." Only shown while `status` is
     * `waitingForBlock`/`waitingForStation` and the train has an actual target to name — falls
     * back to the plain `statusNames` label otherwise (e.g. right after a reroute attempt, before
     * a fresh target is known). */
    /** PLAN Phase 29 D: a train queued in a station's yard says how many are ahead of it. */
    waitingInYard: (station: string, ahead: number) =>
      `Waiting in the yard for a platform at ${station}${ahead > 0 ? ` (${ahead} ahead)` : ""}`,
    waitingForLineClear: (station: string) => `Waiting for line clear to ${station}`,
    waitingForPlatform: (station: string) => `Waiting in the yard at ${station} for a platform`,
    /** PLAN Phase 18 B: the panel names the blocker, not just the destination. */
    waitingForTrainOnLine: (trains: string, station: string) =>
      `Waiting for ${trains} (single track to ${station})`,
    waitingForTrainAtPlatform: (station: string, trains: string) =>
      `Waiting in the yard at ${station} for a platform (${trains})`,
    /** Phase 55: a train held at a station or passing loop to let a faster one by. */
    waitingToLetPass: (trains: string) => `Waiting for ${trains} to pass`,
    /** PLAN Phase 25A: halted just short of a junction/crossing another train is using. */
    waitingAtCrossing: (trains: string) => `Waiting at crossing for ${trains}`,
    /** Floating label for cargo left at a Warehouse hub (no payment yet). */
    transferred: "Transferred",
    /** Merged floating delivery label ("+$1.9k · 3 deliveries"). */
    deliveriesMerged: (n: number) => `${n} deliveries`,
    /** PLAN Phase 33: a car whose cargo no stop of the route accepts never loads. */
    cargoGap: {
      text: (cargo: string, cars: number) =>
        `No stop on this route accepts ${cargo} — the ${cars === 1 ? "car" : `${cars} cars`} will stay empty`,
      nearest: (names: string[]) => `Accepted at: ${names.join(", ")}`,
      buildBeside: "build a station beside one",
      /** Confirm step when buying with gaps: "Steel has nowhere to go on this route". */
      nowhere: (cargo: string) => `${cargo} has nowhere to go on this route`,
      buyAnyway: "Buy anyway",
      /** Collapsed line on the train panel. */
      warnings: (n: number) => `${n} ${n === 1 ? "warning" : "warnings"}`,
    },
    undeliverableChip: (cars: number, cargo: string) =>
      `${cars} ${cars === 1 ? "car" : "cars"} of ${cargo} can't be delivered on this route`,
    noRouteTo: (station: string) => `No route to ${station}`,
    heavyBridge: (loco: string, near: string) =>
      `${loco} is too heavy for the wooden bridge near ${near}`,
    rebuildBridge: (material: string, cost: string) => `Rebuild in ${material} · ${cost}`,
    bridgeMaterial: { stone: "stone", steel: "steel" },
    editCars: "Edit cars",
    editCarsTitle: "Edit Consist",
    /** PLAN Phase 15: shown while `train.pendingConsist` is set (the train isn't at a station right
     * now, so the change waits for its next stop). */
    consistChangeQueued: "Changes apply at next station",
    confirm: "Confirm",
    replace: "Replace",
    replaceTitle: "Replace Locomotive",
    tradeInCredit: "Trade-in credit",
    replaceUnavailable: "Cannot pull this train",
    listSubtitle: (n: number) => (n === 1 ? "1 train" : `${n} trains`),
    /** Buy-train wizard (STYLE §11.1). */
    wizard: {
      title: (station: string) => `Buy train · ${station}`,
      titleShort: "Buy train",
      steps: { engine: "Engine", cars: "Cars", route: "Route" },
      next: "Next",
      back: "Back",
      stepOf: (n: number, total: number, name: string) => `Step ${n} of ${total} · ${name}`,
      filterAll: "All",
      needsElectrification: "Needs electrified track at this station",
      steamRetired: "Steam can no longer be bought",
      chooseEngine: "Choose an engine",
      introduced: (year: number) => `${year}`,
      carsUsed: (used: number, max: number) => `${used} / ${max} cars`,
      passengerMailOnly: "Passenger and mail cars only",
      noCarsYet: "Tap a car to add",
      tapToRemove: "Tap a car to remove it",
      suggested: "Suggested",
      applySuggestion: "Use",
      suggestPassengers: "Passengers + mail",
      suggestFreight: (cargo: string) => `${cargo} train`,
      addCar: (name: string) => `Add ${name} car`,
      removeCar: (name: string) => `Remove ${name} car`,
      clear: "Clear",
      stopsHint: "Add at least two stops",
      tapOnMap: "Tap on map",
      pickDone: "Done",
      pickCancel: "Cancel",
      pickHint: "Tap stations on the map",
      fromList: "From list",
      addFromListTitle: "Add a stop",
      searchStations: "Search stations",
      noStationsFound: "No station matches",
      cash: "Cash",
      short: (amount: string) => `Short ${amount}`,
      borrow: (amount: string) => `Borrow ${amount}`,
      creditMaxed: "Credit limit reached",
      cantAfford: "Can't afford",
      longerRoutesHint:
        "Longer routes pay more per trip and load less often, so a fast engine earns more on them.",
      longerRoutesHintSlow:
        "Slow engines lose the speed bonus on long routes — keep this one to short lines.",
      stopCount: (n: number) => `${n} / 8 stops`,
      /** What the company should gain from the new train (Phase 93, 94): people it only takes from your other trains don't count. */
      estimate: (gain: string) => `Adds about ${gain} a year`,
      /** A works that needs a second input nobody brings: its store fills and it stops taking the first (Phase 95). */
      estimateNeeds: (industry: string, cargo: string) =>
        `${industry} stops buying without ${cargo.toLowerCase()}`,
      estimateLoss: (loss: string) => `Loses about ${loss} a year`,
      estimateTitle: (revenue: string, costs: string) =>
        `The train itself: fares ${revenue}, running costs ${costs}. People it only takes from your other trains add nothing.`,
      yourTrain: "Your train",
    },
    list: {
      sortName: "Name",
      sortProfit: "Profit",
      sortLines: "Lines",
      perYear: "/yr",
      load: (pct: number) => `load ${pct} %`,
      losing: "Losing money",
      noLines: "No lines yet — a line is trains that share the same stops.",
      lineTrains: (n: number) => (n === 1 ? "1 train" : `${n} trains`),
      addTrain: (waiting: number) => `Full trains, ${waiting} waiting — add a train`,
      overServed: (n: number) => `~${n} ${n === 1 ? "train" : "trains"} would carry this demand`,
      lineThisYear: (revenue: string, costs: string) =>
        `This year: revenue ${revenue}, costs ${costs}`,
      spaceEvenly: "Space trains evenly",
      spaceHint:
        'Passenger trains of a line keep an even gap at its ends on their own. This sets a fixed gap at every stop instead: the round-trip time ÷ number of trains. "Wait for full load" also spreads trains, but a train waiting for a full load holds a platform.',
      spaced: (days: number) => `Departures at least ${days} ${days === 1 ? "day" : "days"} apart`,
      rate: "Rate",
      rateNew: "Rate: too new",
      rateHint:
        "Profit per year over the last 12 months (or since bought), for trains owned 3+ months. Costs are running costs and wages.",
    },
    stats: {
      speed: "Top speed",
      power: "Power",
      maxCars: "Max cars",
      reliability: "Reliability",
      price: "Price",
      running: "Running cost",
      perYear: "/yr",
      legend:
        "Top speed, power, maximum cars, reliability, and running cost per year in today's money. Bars compare with the best engine on offer today.",
    },
    /** Train panel v2 (STYLE §11.2). */
    panel: {
      tabs: { route: "Route", stats: "Stats" },
      subtitle: (loco: string) => loco,
      moving: (station: string, speed: string) => `${station} · ${speed}`,
      loadingAt: (station: string, pct: number) => `Loading at ${station} · ${pct}%`,
      keepingGap: (station: string) =>
        `At ${station}, waiting to keep an even gap to the train ahead`,
      atStop: (station: string) => `At ${station}`,
      turning: () => "Turning",
      hereNow: "Here now",
      nextStop: "Next stop",
      addStop: "Add stop",
      passedNote: (from: string) =>
        `Passed without stopping on the way from ${from} — add it again after ${from} to stop both ways`,
      addStopHere: "Add stop here",
      doneAdding: "Done",
      removeStop: "Remove stop",
      moveUp: "Move up",
      moveDown: "Move down",
      changeRule: "Change loading rule",
      earned: "Earned",
      profitThisYear: "Profit this year",
      profitLastYear: "Last year",
      profitLifetime: "Lifetime",
      paidBack: (pct: number, price: string) => `Paid back ${pct}% of ${price}`,
      runningCost: "Fuel & servicing",
      crewOf: (n: number) => `Crew of ${n}`,
      wagesPerYear: "Wages",
      trackWearThisYear: "Track wear",
      repairsThisYear: "Repairs",
      breakdownCallOut: (total: string, wages: string, parts: string) =>
        `Call-out ${total} (crew ${wages}, parts ${parts})`,
      competitionLoss: (pct: number) =>
        `Buses, lorries and airlines take ${pct}% of this route's fares`,
      capacity: "Capacity",
      load: "Load",
      noCars: "No cars",
      loadedOf: (loaded: number, cap: number) => `${loaded} / ${cap} loaded`,
      cargoNow: (name: string, now: number, cap: number, unit: string) =>
        `${name} ${now} / ${cap}${unit ? ` ${unit}` : ""}`,
      averageLoad: (pct: number) => `${pct} % full on average`,
      noLoadYet: "Average after 2 months",
      lowLoadHint: "Often under 30 % full: fewer cars may pay better",
      breakdownChance: (pct: string) => `${pct}% / month breakdown risk`,
      age: "Age",
      ageYears: (n: number) => (n < 1 ? "< 1 yr" : `${n} yr`),
      reliability: "Reliability",
      stopsNeeded: "A train needs at least two stops",
    },
    rulePickerTitle: "Loading at this stop",
    ruleHint: {
      auto: "Load what is waiting, then go",
      fullLoad: "Wait until every car is full",
      unloadOnly: "Drop cargo, take nothing",
      passThrough: "Roll through without stopping",
      transfer: "Unload into the warehouse",
    },
    fullLoadPassengers: "Passenger trains earn less waiting for full",
  },
  /** Short, factual, original notes for the Roster (STYLE §11.3), by locomotive id. */
  locoNotes: {
    "grasshopper-0-4-0":
      "A tiny four-wheeled yard engine with vertical cylinders and a walking-beam drive. Slow and light, it proved that rails could carry paying loads.",
    "planet-2-2-0":
      "Cylinders tucked inside the frame and a single big driving axle made this a smooth, steady runner, and the pattern many early builders copied.",
    "norris-4-2-0":
      "A four-wheel leading truck let this single-driver engine follow sharp, roughly laid curves, opening up hilly country to steam.",
    "american-4-4-0":
      "The 4-4-0 hauled most of the continent's trains in the mid-1800s: four guiding wheels for curves, four drivers for speed.",
    "mogul-2-6-0":
      "Six small drivers gave the Mogul the grip to pull long freight strings up grades where the faster passenger engines slipped.",
    "consolidation-2-8-0":
      "Eight coupled drivers made it the workhorse of heavy freight for half a century: slow, sure-footed and hard to stall.",
    "ten-wheeler-4-6-0":
      "Adding a sixth driver to the American gave more pull at speed, and it became the standard all-round engine of the 1880s.",
    "atlantic-4-4-2":
      "Two large driving wheels and a wide firebox under the cab made it fast, and it reigned on the fastest schedules of its day.",
    "pacific-4-6-2":
      "The trailing truck allowed a big firebox, so the Pacific could sustain high speed with heavy trains. It defined express steam for a generation.",
    "mikado-2-8-2":
      "A trailing truck let the Consolidation's grip be joined to a large firebox, giving the freight engine plenty of steam for long hauls.",
    "hudson-4-6-4":
      "Four-wheel leading and trailing trucks carried a huge boiler at high speed, the last word in fast steam passenger power.",
    "articulated-4-8-8-4":
      "Two sets of eight drivers hinged under a single very long boiler. It was built for the heaviest mountain freight, and it looks the part.",
    "early-electric":
      "Drawing current from an overhead wire or third rail, it needed no smoke or water stops and made tunnels and city approaches far cleaner.",
    "streamliner-diesel":
      "A smooth, wind-cheating nose and a diesel-electric drive gave the 1930s a train that looked like the future and ran like it.",
    "e-unit-electric":
      "A long, smooth-sided electric with an overhead pantograph: quiet, fast and capable of hauling the longest express trains.",
    "cab-unit-diesel":
      "Boxy, streamlined and built to be coupled in sets, the cab unit took over passenger and freight work as steam faded from main lines.",
    "road-switcher-diesel":
      "One short hood with a cab at the end, good to see forward and back. It could shunt in the yard and run the line the same day.",
    "modern-electric":
      "Solid-state controls and a single-arm pantograph give quick acceleration and strong braking, which suits busy suburban timetables.",
    "high-horsepower-diesel":
      "More engine in the same frame: the extra power lets a single locomotive replace a pair on long, heavy freights.",
    "heavy-diesel":
      "A wide-nosed, six-axle diesel built for the heaviest unit trains, prized for steady pulling power rather than top speed.",
    "high-speed-trainset":
      "A fixed set with a wedge nose, powered along its length and built for passengers only. Nothing else on the roster is as fast.",
    "heavy-freight-electric":
      "Wire-fed power and a low centre of gravity: the strongest engine on the roster, made to move mountains of freight.",
  } as Record<string, string>,
  roster: {
    title: "Engine shed",
    subtitle: (owned: number, known: number, total: number) =>
      `${known} of ${total} models known · ${owned} in service`,
    lanes: { steam: "Steam", diesel: "Diesel", electric: "Electric" },
    future: "Not yet built",
    available: "Available",
    retired: "No longer built",
    owned: (n: number) => (n === 0 ? "None in service" : `${n} in service`),
    wheels: "Wheel arrangement",
    introduced: "Introduced",
    detailBack: "Back to roster",
  },
  newEngine: {
    overline: "New locomotive",
    overlineMany: (n: number) => `${n} new locomotives`,
    cars: "cars",
    roster: "Roster",
    details: "Details",
    ok: "OK",
    year: (y: number) => `${y}`,
  },
  finance: {
    title: "Finance",
    subtitle: "Company accounts",
    tabs: { overview: "Overview", year: "This year" },
    noneYet: "Nothing yet",
    cash: "Cash",
    debt: "Debt",
    creditLimit: "Credit",
    borrow: "Borrow",
    repay: "Repay",
    borrowTip: "Borrow $100k; the monthly payment is repayment plus interest",
    repayTip: "Repay $100k",
    creditNote: "Loans come in $100k steps",
    /** `yearly` is the first year's interest and repayment together; it falls as the loan is paid down. */
    borrowTerms: (step: string, rate: string, years: number, yearly: string) =>
      `Borrow ${step}: ${rate}, ${years} years, first year ${yearly}`,
    /** Phase 109: the map's own rate level (src/data/mapRates.ts), in whole percent; not shown at 0. */
    mapRates: (percent: number) =>
      percent < 0
        ? `Fares on this map: ${-percent} % below the usual, its towns are large and close`
        : `Fares on this map: ${percent} % above the usual, its towns are small or far apart`,
    netWorth: "Net worth",
    thisYear: "This year",
    lastYear: "Last year",
    revenue: "Revenue",
    passengers: "Passengers",
    mail: "Mail",
    freight: "Freight",
    contracts: "Contracts",
    contractPenalty: "Contract penalty",
    expenses: "Expenses",
    trainMaintenance: "Fuel & servicing",
    crewWages: "Crew wages",
    trackMaintenance: "Track upkeep",
    trackWear: "Track wear",
    stationMaintenance: "Stations & staff",
    administration: "Head office",
    propertyTax: "Property tax",
    incomeTax: "Income tax (provisional)",
    breakdownRepairs: "Repairs",
    /** Economic model v2: what each cost line is (shown on hover / in Help). */
    costNotes: {
      trainMaintenance: "Coal, oil, water and depot servicing for every locomotive",
      crewWages:
        "Drivers, firemen and guards — bigger trains need bigger crews, and wages rise faster than prices",
      trackMaintenance:
        "Platelayers' wages plus ballast, sleepers and rail for every tile; double track and catenary cost more",
      trackWear: "Rail wear caused by the trains that ran: heavy, fast, loaded trains wear it most",
      stationMaintenance: "Building upkeep plus the station staff's wages",
      administration:
        "Officers, clerks, accounts, insurance and claims: a share of everything else you spend on running",
      propertyTax: "Local tax on the book value of your track, stations and improvements",
      incomeTax:
        "Corporate tax on the year's operating profit (from the 1910s; losses carry forward). Set aside every month and settled at the year's end",
      breakdownRepairs:
        "Repair crews' wages for the distance driven from the nearest Engine Shed, plus parts",
    },
    interest: "Interest",
    construction: "Construction",
    rollingStock: "Rolling stock",
    netProfit: "Net profit",
    operatingProfit: "Operating profit",
    perYear: "/ year",
    operatingIncome: "Income",
    operatingCosts: "Running costs",
    avg12: (months: number) => (months >= 12 ? "12-month average" : `${months}-month average`),
    last30: "Last 30 days",
    investments: "Investments",
    investmentsNote: "track, stations, trains — not in operating profit",
    investmentLabel: (label: string) => `${label} (investment)`,
    chartTitle: "Cash & net worth",
    chartCash: "Cash",
    chartNetWorth: "Net worth",
    yearlyReport: "Yearly Report",
    lendersNervous: (percent: number) => `Lenders nervous: debt is ${percent} % of net worth`,
    insolvent: (months: number) =>
      `Insolvent: ${months} month${months === 1 ? "" : "s"} to recover`,
    panic: (name: string, fall: number, months: number, fuelRise = 0) =>
      `${name}: demand −${fall} %, credit tight, ${months} mo left` +
      (fuelRise > 0 ? `, fuel +${Math.round(fuelRise * 100)} %` : ""),
    bankruptWarning: "Cash has been negative for months — borrow, sell trains, or cut costs.",
  },
  yearlyReport: {
    title: (year: number) => `${year} Year in Review`,
    close: "Close",
    newTechnology: "New technology",
    toast: (year: number) => `${year} Year in Review is ready — open it from Finance`,
  },
  help: {
    menuEntry: "Help",
    title: "Help",
    tabs: { upgrades: "Stations", money: "Money", lines: "Lines", upkeep: "Upkeep" },
    upgrades: {
      typesTitle: "Station size",
      typesIntro: "Bigger stations reach further and handle more trains.",
      improvementsTitle: "Improvements",
    },
    money: {
      title: "How money works",
      lines: [
        { icon: "coin", text: "You earn money when a train unloads cargo where it is wanted." },
        {
          icon: "trendUp",
          text: "Pay grows with distance and speed: longer, faster trips earn more.",
        },
        {
          icon: "cargo",
          text: "Freight pays per ton; passengers and mail need towns at both ends.",
        },
        {
          icon: "city",
          text: "Towns that get good service grow — bigger towns send more passengers and want more goods.",
        },
        {
          icon: "wrench",
          text: "Fuel, crew wages, track upkeep and wear, and station staff cost money every month. Wages rise faster than prices, and heavy, fast trains wear the track most.",
        },
        {
          icon: "wrench",
          text: "A breakdown sends a repair crew from the nearest Engine Shed — the farther it drives, the longer the train waits and the more the call-out costs. Build sheds near the ends of long lines.",
        },
        {
          icon: "anchor",
          text: "A Port accepts all bulk freight — coal, ore, wood, grain, livestock, oil, steel, lumber, food and fuel — for export. A station next to one shows those demands with an anchor badge; tap a demand to see who accepts it.",
        },
        {
          icon: "coin",
          text: "Property tax is charged on everything you build. From the 1910s the company pays income tax on its profit, and the rate climbs through the century.",
        },
        {
          icon: "trendUp",
          text: "Fares fall in real terms as rail becomes mass transit. From the 1920s buses, lorries and airlines take short trips and short-haul freight; long, fast and bulk traffic keeps its share.",
        },
        {
          icon: "finance",
          text: "Short of cash? Take a loan from Finance — but interest is charged monthly.",
        },
      ],
    },
  },
  /** Help pages added in Phase 30B (Playtest 2: "the Help says nothing about waiting piles, single track, ...").
   * Wording for the 30A mechanisms follows their PLAN/SPEC descriptions. */
  helpMore: {
    linesTitle: "Running a line",
    upkeepTitle: "Upkeep and capital",
    lines: [
      {
        icon: "town",
        text: "Waiting passengers and mail are people: the longer they wait, the more give up and go by road or stay home. Frequent trains keep them. A station's panel shows how many it turned away and the fares lost.",
      },
      {
        icon: "trains",
        text: "Frequency pays: more trains on a busy pair mean shorter waits and more fares — until the line is full. Warehouses store freight only; they do not make passengers wait longer.",
      },
      {
        icon: "track",
        text: "On single track trains can only pass at stations. Several trains on one line end up waiting for each other, and income can fall as you add trains.",
      },
      {
        icon: "swap",
        text: "A passing loop is a short double section on single track where two trains can meet. It is cheap, and spaced departures let three or four trains share one line. A loop also lets a fast train overtake a slow one. The Signals tool shows where one helps.",
      },
      {
        icon: "signals",
        text: "The works department builds loops and signal boxes where trains wait most, when it pays. Switch it and set its budget in the Signals tool.",
      },
      {
        icon: "signals",
        text: "A signal box lets trains through a junction closer together. A flyover carries one crossing line over the other. A red arm shows where a train is waiting.",
      },
      {
        icon: "doubleTrack",
        text: "Double track lets trains run both ways at once: the fix for a busy line. Build it on the stretch where trains queue.",
      },
      {
        icon: "waterTower",
        text: (km: number): string =>
          `A steam locomotive needs water. Run more than about ${km} km without a Water Tower and it loses 20% of its speed. Put a tower at a station on long lines.`,
      },
      {
        icon: "finance",
        text: "A line is the trains that share the same stops. Open Trains and tap Lines to see each line's revenue, costs and profit a year, and drop the ones that lose money.",
      },
      {
        icon: "cargo",
        text: "“Wait for full load” holds a train until every car is full. It suits freight at a mine; on a passenger line it can leave the track idle.",
      },
      {
        icon: "warning",
        text: "Wooden bridges wash out now and then, and a heavy engine cannot cross one. A washed-out bridge cuts the line, with a marker on the map, until you rebuild it in wood, stone or steel.",
      },
    ],
    upkeep: [
      {
        icon: "wrench",
        text: "Track wears with tonnage and speed. Worn track gets slow orders until you relay it for a cost per tile. Light early traffic barely wears; heavy, fast late traffic needs relaying every couple of decades.",
      },
      {
        icon: "clock",
        text: "Locomotives age: after 15 years running cost and breakdowns creep up. A steam engine is worn out at about 35 years, a diesel at 40, an electric at 45 — then overhaul it in the shed or replace it.",
      },
      {
        icon: "city",
        text: "Land costs money: track and stations cost more near big cities than in open country, and land gets dearer with the years. The build preview shows land as its own line.",
      },
      {
        icon: "finance",
        text: "Loans come in $100k steps from Finance. The more you owe against what the company is worth, the higher the interest rate; your credit limit follows your earnings.",
      },
      {
        icon: "coin",
        text: "Income tax is set aside every month as provisional tax, so there is no surprise at year end. Finance shows it as its own line.",
      },
      {
        icon: "trendUp",
        text: "Upgrade cards show an estimated gain per year at your current traffic. It is an estimate: check the station's Results and the Lines view afterwards.",
      },
    ],
  },
  /** Wording used when a name lookup fails (a sold train, a bulldozed station, an empty map): text never
   * shows a bare "?" (PLAN Phase 27 D). */
  fallback: {
    train: "a train",
    station: "a station",
    city: "a nearby town",
    place: "the line",
    locomotive: "a new locomotive",
    goal: "a goal",
  },
  news: {
    title: "News",
    button: "News",
    empty: "No news yet.",
    clearAll: "Clear all",
    times: (n: number) => `×${n}`,
    kinds: {
      newLocomotive: (locoName: string) => `New engine: ${locoName}`,
      breakdown: (trainName: string) => `${trainName} has broken down`,
      washout: (nearName: string) => `Bridge near ${nearName} washed out`,
      locoWornOut: (trainName: string) => `${trainName}: engine worn out — overhaul it`,
      slowOrders: (n: number, nearName: string) =>
        `Worn track near ${nearName}: ${n} slow ${n === 1 ? "section" : "sections"}`,
      trafficJam: (nearName: string) => `Traffic jam near ${nearName}`,
      /** A jam where the sim can count the trains involved (Phase 30B). */
      trafficJamSingle: (n: number, nearName: string) =>
        `${n} trains share a single line near ${nearName} — see Signals`,
      trafficJamBusy: (n: number, nearName: string) =>
        `${n} trains queue near ${nearName} — add platforms`,
      noRoute: (trainName: string, stationName: string) =>
        `${trainName}: no route to ${stationName}`,
      heavyBridge: (loco: string, near: string) =>
        `${loco} is too heavy for the wooden bridge near ${near}`,
      undeliverable: (trainName: string, cars: number, cargo: string) =>
        `${trainName}: ${cars} ${cars === 1 ? "car" : "cars"} of ${cargo} nobody accepts`,
      stationDemolished: (name: string, trains: number) =>
        trains === 0
          ? `${name} demolished`
          : `${name} demolished — ${trains} ${trains === 1 ? "train" : "trains"} re-ordered`,
      forcedLoan: (amount: string) => `Borrowed ${amount} to stay solvent`,
      loansCalled: (amount: string) => `Lenders called ${amount}`,
      panic: (name: string, months: number, fuelRise = 0) =>
        `${name}: weak demand, tight credit ~${months} months` +
        (fuelRise > 0 ? `; fuel +${Math.round(fuelRise * 100)} %` : ""),
      insolvent: (months: number) =>
        `Insolvent: ${months} month${months === 1 ? "" : "s"} to recover`,
      startupCreditEnding: (months: number, limit: string) =>
        `Bank start-up credit ends in ${months} month${months === 1 ? "" : "s"}: you can then borrow up to ~${limit}`,
      overLimit: (debt: string, limit: string) =>
        `Debt ${debt}, limit ${limit}: lenders call 25 %/month`,
      addTrain: (trainName: string, waiting: number) =>
        `${trainName}'s line: full trains, ${waiting} waiting — add a train`,
      layUpHint: (fall: number) => `Traffic down ${fall} % — lay up trains on losing lines`,
      fewStops: (trainName: string) => `${trainName}: fewer than 2 stops`,
      cityGrowth: (cityName: string, tierName: string) => `${cityName} grew into a ${tierName}`,
      civicInvestment: (cityName: string) => `Civic Investment in ${cityName}`,
      cityFounded: (cityName: string) => `${cityName} founded`,
      discovery: (cargo: string, nearName: string) => `${cargo} discovered near ${nearName}`,
      goalCompleted: (tierName: string, description: string, grant?: string) =>
        `${tierName} goal: ${description}${grant ? ` — ${grant}` : ""}`,
      /** Economic model v2: other transport arrives (docs/SPEC.md §9). */
      competition: {
        road: "Buses now compete on short trips",
        truck: "Lorries now compete for short-haul freight",
        air: "Airlines now compete for long-distance trips",
      },
      board: "Board meeting: choose a course",
      townEvent: {
        fair: (town: string, pct: number, date: string) =>
          `${town} holds a great fair from ${date}: +${pct}\u00a0% travellers`,
        fairStart: (town: string, pct: number, until: string) =>
          `Great fair in ${town} until ${until}: +${pct}\u00a0% travellers`,
        boom: (town: string, cargo: string, pct: number, date: string) =>
          `${town} is building: +${pct}\u00a0% for ${cargo} from ${date}`,
        boomStart: (town: string, cargo: string, pct: number, until: string) =>
          `${town} pays +${pct}\u00a0% for ${cargo} until ${until}`,
        harvest: (town: string, date: string) => `A bumper harvest near ${town} from ${date}`,
        harvestStart: (town: string, pct: number, until: string) =>
          `Bumper harvest near ${town}: farms +${pct}\u00a0% until ${until}`,
      },
    },
  },
  goals: {
    title: "Goals",
    button: "Goals",
    tierNames: {
      bronze: "Bronze",
      silver: "Silver",
      gold: "Gold",
    },
    complete: "Complete",
    overdue: "Overdue",
    /** Phase 30A: a goal pays in land (credit against land and way-leave bills). */
    reward: (amount: string) => `Reward: ${amount} land grant`,
    rewardReceived: "Land grant received",
    byYear: (year: number) => `By ${year}`,
    none: "This map has no goals.",
    /** Short lines for the first steps (Phase 93). */
    stepNames: {
      firstLine: "Run a train",
      profit50k: "$50k yearly profit",
      trains10: "Own 10 trains",
      profit150k: "$150k yearly profit",
    } as Record<string, string>,
    doneCount: (done: number, total: number) => `${done}/${total}`,
    types: {
      connect: (cities: string) => `Connect ${cities}`,
      annualRevenue: (amount: string) => `Annual revenue ${amount}`,
      annualProfit: (amount: string) => `Yearly profit ${amount}`,
      cityTier: (city: string, tier: string) => `${city} reaches ${tier}`,
      delivered: (amount: number, cargo: string) =>
        `Deliver ${amount} carloads of ${cargo} in a year`,
      electrifiedTiles: (n: number) => `Electrify ${n} tiles`,
    },
  },
  /** Phase 45: contracts. One-liners; the sentences are built in ui/contractStrings.ts. */
  contracts: {
    title: "Contracts",
    /** Phase 111: the fair, boom or harvest announced or going on. */
    townEvents: "In the news",
    button: "Contracts",
    none: "No offers right now. Towns and companies ask for something every few months.",
    offers: "Offers",
    active: "Accepted",
    accept: "Accept",
    decline: "Later",
    abandon: "Give up",
    abandonConfirm: "Fine if you give up",
    daysLeft: (days: number) => `${days}d`,
    expiresIn: (days: number) => `${days}d`,
    pays: (money: string) => money,
    paysUpTo: (money: string) => `≤ ${money}`,
    connected: "Connected",
    notConnected: "Not connected yet",
    subsidyPaid: (paid: string, cap: string) => `${paid} of ${cap} refunded`,
    delivery: (city: string, amount: string, cargo: string, date: string) =>
      `${city}: ${amount} ${cargo} by ${date}`,
    connection: (city: string, date: string) => `${city}: connect by ${date}`,
    connectionTip: (share: number) =>
      `Refunds ${share} % of the track you lay there, up to the sum shown.`,
    service: (a: string, b: string, amount: string, date: string) =>
      `${a} \u2194 ${b}: ${amount} passengers by ${date}`,
    rescue: (industry: string, near: string, amount: string, cargo: string, date: string) =>
      `${industry} near ${near}: haul ${amount} ${cargo} by ${date}`,
    rescueTip: "The industry winds down unless you haul this.",
    /** The same four sentences without the deadline, for the news. */
    short: {
      delivery: (city: string, amount: string, cargo: string) => `${city}: ${amount} ${cargo}`,
      connection: (city: string) => `Contract: connect ${city} by rail`,
      service: (a: string, b: string, amount: string) => `${a} \u2194 ${b}: ${amount} passengers`,
      rescue: (industry: string, near: string, amount: string, cargo: string) =>
        `${industry} near ${near}: haul ${amount} ${cargo}`,
    },
    offerEnds: (days: number) => `Offer ends in ${days} days`,
    daysLeftTitle: (days: number) => `${days} days left`,
    news: {
      offered: (text: string, money: string) => `${text} \u00b7 ${money}`,
      completed: (text: string, money: string) => `Done: ${text}${money ? ` \u00b7 ${money}` : ""}`,
      failed: (text: string, fine: string) =>
        `Failed: ${text}${fine ? ` \u00b7 fined ${fine}` : ""}`,
    },
  },
  /** Phase 113: the rival railway. "you" is the player; the telegrams are from its president. */
  rival: {
    name: "Rocky Mountain & Pacific",
    short: "R.M. & P.",
    president: "Silas Crane",
    title: "Rival railway",
    button: "Rival",
    option: "Rival railway",
    optionNote: "Trial: another company races you to the towns",
    you: "You",
    worth: "Company worth",
    towns: "Towns with trains",
    profit: "Profit last year",
    surveying: (town: string, months: number) =>
      `Surveying a line to ${town}, work starts in ${months} ${months === 1 ? "month" : "months"}`,
    building: (town: string) => `Building to ${town}`,
    planning: "Looking for its next town",
    raceHint: "Get your first train there before them: the town pays a bonus and stays loyal.",
    lateHint: "You are there already: they will want your travellers.",
    now: "What they are doing",
    shares: "Their shares",
    shared: "Shared towns",
    sharedNone: "No town has both railways yet.",
    sharedNote:
      "More trains and bigger stations win travellers. The first railway in a town is favoured.",
    yourShare: (pct: number) => `${pct} % yours`,
    gaining: "rising",
    losing: "falling",
    owned: (n: number) => `You own ${n} of 4 quarters`,
    buy: (price: string) => `Buy a quarter: ${price}`,
    buyLast: (price: string) => `Take over: ${price}`,
    buyNote:
      "Each quarter pays you a share of their profit. With two they can't bid for you. With all four their lines and trains are yours.",
    buyLater: (year: number) => `Its owners will not sell before ${year}.`,
    buyConfirm: (price: string) => `Tap again: ${price}`,
    bidNote: (date: string, amount: string) =>
      `They will buy your company in ${date} unless it is worth ${amount} by then.`,
    boughtNote: "The company is yours.",
    /** Headlines: a line over it, the headline, what it means. */
    kicker: "The Western Telegraph",
    headlines: {
      founded: (name: string, town: string) => `${name} founded in ${town}`,
      survey: (town: string) => `Race to ${town}`,
      arrived: (town: string) => `Rival first in ${town}`,
      second: (town: string) => `Rival opens in ${town}`,
      youFirst: (town: string) => `You are first in ${town}`,
      youSecond: (town: string) => `Two railways in ${town}`,
      bid: "They want your company",
      bidOff: "The bid is off",
      quarter: (n: number) => `You own ${n} of 4 quarters`,
      bought: "The West is yours",
      tookOver: "Your company is sold",
    },
    subs: {
      founded: (town: string) => `Their first line goes to ${town}.`,
      survey: "Their rails start in three months. The first train wins the town.",
      arrived: "They took the bonus. You can still fight for the travellers.",
      second: "They want a share of your travellers.",
      youFirst: (bonus: string) => `The town pays ${bonus}.`,
      youSecond: "Better service wins their travellers.",
      bid: (year: number) => `Grow by ${year}, or they take over.`,
      bidOff: "You are too big for them now.",
      quarter: "Their profit now pays you too.",
      bought: "Their lines and trains now run for you.",
      tookOver: "They own your lines now.",
    },
    telegrams: {
      founded: [
        "Room for one railway out here. Mine. STOP.",
        "Enjoy your little line while it lasts. STOP.",
      ],
      survey: [
        "My surveyors left this morning. Yours still asleep? STOP.",
        "The mayor already knows my name. STOP.",
        "Do not trouble yourself, I have this one. STOP.",
      ],
      arrived: [
        "The band played for me. Shame you missed it. STOP.",
        "Lovely town. You should visit, by horse. STOP.",
        "Too slow, my friend. STOP.",
      ],
      second: ["Your passengers like my seats. STOP.", "I shall take half, to begin with. STOP."],
      youFirst: [
        "Beginner's luck. STOP.",
        "My engineers have been dismissed. STOP.",
        "Keep it. I never liked that town. STOP.",
      ],
      youSecond: ["You are late. They know me here. STOP."],
      bid: ["Name your price. No, I shall name it. STOP."],
      bidOff: ["A misunderstanding. Forget I asked. STOP."],
      quarter: ["Who sold you that? STOP.", "You will never get the rest. STOP."],
      bought: ["You drive a hard bargain. I am going fishing. STOP."],
      tookOver: ["You may keep your hat. STOP."],
    },
    gameOver: "Your company was bought",
    gameOverNote: (name: string) => `${name} owns your railway now.`,
  },
  /** Phase 111: the board meeting every five years. */
  board: {
    title: "Board meeting",
    until: (year: number) => `until ${year}`,
    next: (year: number) => `Next meeting in ${year}.`,
    choose: "Choose",
    waiting: "The board is waiting",
    none: "Business as usual",
    toast: (course: string, year: number) => `${course} until ${year}`,
    courses: {
      passengers: "Passengers first",
      freight: "Freight first",
      expansion: "Expand",
      thrift: "Tight budget",
      workshops: "Better workshops",
      bankers: "Friends at the bank",
      neighbours: "Good neighbours",
    },
    effects: {
      passengerFares: "passenger and mail fares",
      freightRates: "freight rates",
      building: "building costs",
      running: "train running costs",
      breakdowns: "breakdowns",
      interest: "base interest rate",
      land: "land prices",
      contracts: "contract rewards",
    },
  },
  celebration: {
    title: "Goal reached!",
    close: "Continue",
  },
  gameOver: {
    title: "Bankrupt",
    /** Phase 47: months under a year ("8 months"), then whole years ("1 year", "3 years"). */
    duration: (months: number) => {
      const unit = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
      return `${months < 12 ? unit(months, "month") : unit(Math.floor(months / 12), "year")} of railroading`;
    },
    bestWorth: (amount: string) => `Peak ${amount}`,
    owed: (amount: string) => `Owed ${amount}`,
    network: (trains: number, stations: number) => `${trains} trains · ${stations} stations`,
    loadLast: "Load autosave",
    noSave: "No earlier autosave to load.",
    newGame: "New game",
  },
  /** Phase 46: company history. */
  history: {
    button: "History",
    title: "Company history",
    menuEntry: "Company history",
    timeline: "Timeline",
    more: "More",
    fewer: "Fewer",
    none: "Nothing yet - build a line.",
    charts: { netWorth: "Net worth", revenue: "Revenue by year", track: "Track" },
    events: {
      firstTrain: "First train bought",
      firstLine: "First line opened",
      track: (km: number) => `${km.toLocaleString("en-US")} km of track`,
      panic: (name: string) => `Survived the ${name}`,
      contract: "Contract completed",
      contractFailed: "Contract failed",
      goal: (tier: string) => `${tier} goal reached`,
      recordRevenue: (amount: string) => `Record year: ${amount} revenue`,
      avoidedBankruptcy: "Avoided bankruptcy",
      bankrupt: "Bankrupt",
      achievement: (name: string) => `Achievement: ${name}`,
      scenarioWon: "Scenario won",
      scenarioLost: "Scenario failed",
    },
  },
  /** Phase 46: achievements. */
  achievements: {
    title: "Achievements",
    menuEntry: "Achievements",
    locked: "Locked",
    count: (n: number, total: number) => `${n} of ${total}`,
    toast: (name: string) => `Achievement: ${name}`,
    more: (first: string, n: number) => `${first} (+${n} more)`,
    items: {
      firstTrain: { name: "First train", desc: "Buy a locomotive." },
      firstLine: { name: "First line", desc: "Send a train between two stops." },
      track100: { name: "100 km of track", desc: "Lay 100 km of track." },
      track1000: { name: "1,000 km of track", desc: "Lay 1,000 km of track." },
      track5000: { name: "5,000 km of track", desc: "Lay 5,000 km of track." },
      trains10: { name: "Ten trains", desc: "Run 10 trains at once." },
      trains50: { name: "Fifty trains", desc: "Run 50 trains at once." },
      stations20: { name: "Station master", desc: "Own 20 stations." },
      panicSurvived: { name: "Survived a panic", desc: "Come through a financial panic." },
      outOfDebt: { name: "Out of debt", desc: "Repay every loan." },
      firstContract: { name: "First contract", desc: "Complete a contract." },
      contracts5: { name: "Dependable", desc: "Complete 5 contracts." },
      silverDelivered: { name: "Silver delivered", desc: "Deliver silver bars to the Mint." },
      uraniumDelivered: { name: "Uranium delivered", desc: "Deliver enriched uranium." },
      bridges10: { name: "Bridge builder", desc: "Own 10 bridge spans." },
      electrified: { name: "Electrified", desc: "Electrify a stretch of track." },
      metropolisServed: { name: "Metropolis served", desc: "Serve a metropolis with a station." },
      profit50k: { name: "$50k a year", desc: "Earn $50k operating profit in a year." },
      profit150k: { name: "$0.15M a year", desc: "Earn $0.15M operating profit in a year." },
      profit1m: { name: "$1M a year", desc: "Earn $1M operating profit in a year." },
      profit3m: { name: "$3M a year", desc: "Earn $3M operating profit in a year." },
      passengers100k: { name: "100,000 passengers", desc: "Carry 100,000 passengers." },
      freight10k: { name: "10,000 t of freight", desc: "Deliver 10,000 t of freight." },
      goalReached: { name: "Goal reached", desc: "Complete a bronze, silver or gold goal." },
      scenarioWon: { name: "Scenario won", desc: "Win a scenario." },
      hardSurvivor20: {
        name: "Hard-mode survivor",
        desc: "Play 20 years on Hard without going bankrupt.",
      },
    } as Record<string, { name: string; desc: string }>,
  },
  /** Phase 46: scenarios. */
  scenarios: {
    title: "Scenarios",
    start: "Start",
    best: (stars: number) => (stars > 0 ? "★".repeat(stars) + "☆".repeat(3 - stars) : "Not played"),
    stars: (n: number) => "★".repeat(n) + "☆".repeat(3 - n),
    deadline: (year: number) => `By ${year}`,
    items: {
      semmering: {
        name: "The Semmering line",
        blurb: "Connect Vienna to Trieste over the Alps by 1855.",
      },
      panic1873: {
        name: "Panic of 1873",
        blurb: "Start deep in debt and survive to 1878 with debt below $500k.",
      },
      coalTrieste: {
        name: "Coal for Trieste",
        blurb: "Deliver 8,000 t of coal to the Trieste docks by 1865.",
      },
      transcontinental: {
        name: "Transcontinental",
        blurb: "Connect Sacramento to Salt Lake City by 1866.",
      },
      silverRush: {
        name: "Silver rush",
        blurb: "Deliver 600 t of silver bars to the Mint by 1890.",
      },
    } as Record<string, { name: string; blurb: string }>,
    goalLine: {
      connect: (cities: string, year: number) => `Connect ${cities} by ${year}`,
      survive: (year: number, debt: string) => `Survive to ${year} with debt below ${debt}`,
      deliver: (amount: string, cargo: string, year: number) =>
        `Deliver ${amount} of ${cargo} by ${year}`,
    },
    progress: (current: string, target: string) => `${current} of ${target}`,
    next: {
      by: (mark: string, year: number) => `${mark} by ${year}`,
      profit: (mark: string, need: string, now: string) => `${mark} profit ${need} (now ${now})`,
    },
    ladder: {
      earlier: (base: string, year: number) => `${base}, finished by ${year}`,
      earlierProfit: (base: string, year: number, profit: string) =>
        `${base}, finished by ${year} and yearly profit ${profit}`,
      survive: (base: string, profit: string) => `${base} and yearly profit ${profit}`,
    },
    /** The card a scenario opens with (Phase 93). */
    begin: "Begin",
    panelTitle: "Scenario",
    won: "Complete",
    lost: "Failed",
    profit: (amount: string) => `Last year's profit ${amount}`,
    reasons: {
      deadline: "The deadline passed.",
      bankrupt: "The company went bankrupt.",
      debt: "Debt was still above the limit.",
    },
    newBest: "New best!",
    keepPlaying: "Keep playing",
    retry: "Try again",
    toScenarios: "Scenarios",
  },
  intro: {
    /** Rotating lines on the first-load intro. */
    boot: ["Laying track…", "Stoking the boiler…", "Surveying the land…", "Polishing the brass…"],
    buildingMap: "Building the map…",
    loadingSave: "Loading your railway…",
  },
  titleScreen: {
    gameTitle: "Iron & Steam",
    overline: "A Railway Tycoon",
    tagline: "Build the line. Move the world.",
    scenarios: "Scenarios",
    achievements: "Achievements",
    newGame: "New Game",
    continue: "Continue",
    loadGame: "Load Game",
    settings: "Settings",
  },
  settings: {
    title: "Settings",
    groupPlay: "Gameplay",
    groupDisplay: "Display & sound",
    units: "Speed units",
    unitsNames: { kmh: "km/h", mph: "mph" },
    quickBuild: "Quick build",
    quickBuildDesc: "Skip the confirm bar — releasing a drag builds immediately",
    sound: "Sound",
    soundNames: { off: "Off", low: "Low", normal: "Normal" },
    music: "Music",
    grid: "Show tile grid",
    uiScale: "UI scale",
    uiScaleNames: { "0.85": "Small", "1": "Normal", "1.15": "Large" },
    groupAbout: "About",
    aboutTitle: "Iron & Steam",
    version: (v: string) => `Version ${v}`,
    privacy: "No ads, no accounts, no network use. Your saves stay on this device.",
    credits: "Made by David Cufer. Every picture and sound is drawn or made by code.",
  },
  saveLoad: {
    loadTitle: "Load Game",
    saveTitle: "Save Game",
    autosaveLabel: (n: number) => `Autosave ${n}`,
    emptySlot: "Empty slot",
    load: "Load",
    save: "Save",
    overwrite: "Overwrite",
    delete: "Delete",
    deleteConfirm: "Delete this save?",
    oldMapScale: "This save uses the old map scale and can't be loaded",
    namePrompt: "Save name",
    nameDefault: "My Game",
  },
  hints: {
    /** Each waits for the player to do it (Phase 93). */
    track: "Pick Track, then drag between two towns.",
    station: "Pick Station, then tap both ends.",
    buy: "Tap your first station, then Buy Train.",
    run: "Watch your train earn its first fare.",
    earned: "First fare earned! Goals shows what's next.",
    hardMoney: "Hard: save cash for the engine before laying track. Short? Borrow in Finance.",
    earlyEngines: (loco: { name: string; introYear: number }): string =>
      `Early engines are slow: keep lines short. ${loco.name} arrives in ${loco.introYear}.`,
    next: "OK",
    nextLabel: "Got it",
    done: "Done",
    doneLabel: "Finish tips",
    skip: "Skip",
    skipLabel: "Skip tips",
  },
  newGame: {
    title: "New Game",
    tabRealWorld: "Real World",
    tabRandom: "Random",
    startYear: "Start year",
    difficulty: "Difficulty",
    difficultyNames: {
      easy: "Easy",
      normal: "Normal",
      hard: "Hard",
    },
    /** Phase 47: one line under the selector, built from the difficulty's data (`difficultyNote`). */
    difficultyNote: {
      noBankruptcy: "no bankruptcy",
      grace: (months: number) => `${months} months to fix negative cash`,
      loans: (pct: string) => `${pct} loans`,
      riskDebt: (pct: string) => `lenders charge more when debt exceeds ${pct} of net worth`,
      revenue: (pct: string) => `revenue ${pct}`,
      /** Phase 87: a difficulty that pays less says why (Hard: rival lines undercut the rates). */
      revenueLess: (pct: string) => `revenue ${pct} (rival lines, tighter rates)`,
    },
    startingCash: "Starting cash",
    expertStart: "Expert: few, expensive first lines",
    /** Phase 69: under the difficulty note when the start year is in the Great Depression (`isDepressionYear`). */
    depressionHint: "Depression years: a tough start.",
    start: "Start Game",
    seed: "Seed",
    randomizeSeed: "Randomize seed",
    /** Phase 110: under the picture of the random map. */
    previewTowns: (n: number) => `${n} towns`,
    previewFares: (percent: number) =>
      Math.abs(percent) < 2
        ? "Usual fares"
        : `Fares ${percent > 0 ? "+" : "\u2212"}${Math.abs(percent)} %`,
    size: "Map size",
    sizeNames: {
      small: "Small",
      medium: "Medium",
      large: "Large",
    },
    waterLevel: "Water level",
    waterLevelNames: {
      low: "Low",
      normal: "Normal",
      high: "High",
    },
    roughness: "Terrain",
    roughnessNames: {
      flat: "Flat",
      normal: "Normal",
      mountainous: "Mountainous",
    },
    cityCount: "Cities",
    cityCountNames: {
      few: "Few",
      normal: "Normal",
      many: "Many",
    },
    resourceDensity: "Resources",
    resourceDensityNames: {
      low: "Low",
      normal: "Normal",
      high: "High",
    },
    regionDescriptions: {
      "us-east": "Coastlines, the Appalachians, and the industrial Northeast.",
      gb: "London to Glasgow — Great Britain's first railway age.",
      "central-eu": "The Alps divide Italy from Germany and Austria.",
      "us-west": "Deserts, the Rockies, and the Pacific coast.",
    } as Record<string, string>,
  },
  debug: {
    regenerate: "New seed",
    seedLabel: "Seed",
    sizeLabel: "Size",
    sizeSmall: "Small",
    sizeMedium: "Medium",
    sizeLarge: "Large",
  },
  errorBoundary: {
    title: "Something went wrong",
    body: "Iron & Steam hit an unexpected error. Your progress has been saved to a recovery slot — reload and use Load Game to pick it up.",
    reload: "Save & Reload",
  },
};
