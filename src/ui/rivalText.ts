/** The words for the rival railway (Phase 113/114). Kept apart from strings.ts, which takes them in as `strings.rival`. */
import type { RivalId } from "../data/rival";

export interface RivalWho {
  president: string;
  /** Company names: on the American West, and anywhere else. */
  west: string;
  company: string;
  short: string;
  /** What kind of opponent, in a word or two, and in a line. */
  tag: string;
  blurb: string;
}

export const RIVAL_WHO: Record<RivalId, RivalWho> = {
  crane: {
    president: "Silas Crane",
    west: "Rocky Mountain & Pacific",
    company: "Crane Consolidated Railway",
    short: "Crane's",
    tag: "Races you to towns",
    blurb: "Races you to towns and starts fare wars.",
  },
  vane: {
    president: "Augusta Vane",
    west: "Sterling Trust Railway",
    company: "Sterling Trust Railway",
    short: "Sterling",
    tag: "Careful, buys you out",
    blurb: "Few lines, all profitable. Watch for her bid.",
  },
  stahl: {
    president: "Bruno Stahl",
    west: "Stahl Coal & Freight",
    company: "Stahl Coal & Freight",
    short: "Stahl's",
    tag: "Wants your freight",
    blurb: "Goes for mines and works, and fights you for cargo.",
  },
};

/** The presidents' telegrams; a news item always brings the same one. */
export const RIVAL_TELEGRAMS: Record<RivalId, Record<string, string[]>> = {
  crane: {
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
    fareWar: ["Cheap seats today. Yours look empty. STOP."],
    peace: ["Enough charity. Full fare again. STOP."],
    retreat: ["Nobody wanted that line anyway. STOP."],
    freight: ["That cargo looks better on my wagons. STOP."],
  },
  vane: {
    founded: ["There is money here. I shall collect it. STOP."],
    survey: ["My accountants approve of that town. STOP.", "A sound investment. Mine. STOP."],
    arrived: [
      "Open, on time and under budget. STOP.",
      "The dividend thanks you for staying away. STOP.",
    ],
    second: ["Your passengers were undervalued. STOP."],
    youFirst: ["It would not have paid. Probably. STOP."],
    youSecond: ["Competition is so wasteful. Do reconsider. STOP."],
    bid: ["My offer is generous. It will not be repeated. STOP."],
    bidOff: ["The figures have changed. The offer is withdrawn. STOP."],
    quarter: ["Sold at a fair price. Fairer to me. STOP."],
    bought: ["A handsome sum. I retire to Europe. STOP."],
    tookOver: ["Thank you. Your books were a mess. STOP."],
    fareWar: ["A temporary reduction. Temporary for you too. STOP."],
    peace: ["The reduction has ended. STOP."],
    retreat: ["One writes off a loss and moves on. STOP."],
    freight: ["Freight never complains. I have signed. STOP."],
  },
  stahl: {
    founded: ["Coal, grain, iron. All of it rides with me. STOP."],
    survey: ["I smell trade there. STOP.", "Lay it straight and lay it heavy. STOP."],
    arrived: ["First train in. Full of my goods. STOP."],
    second: ["Room for my wagons beside yours. STOP."],
    youFirst: ["Keep the town. I want what it digs. STOP."],
    youSecond: ["My yard. You are visiting. STOP."],
    bid: ["I am buying your railway by the ton. STOP."],
    bidOff: ["Too heavy even for me. STOP."],
    quarter: ["That is a slice of my bread. STOP."],
    bought: ["Take it all. Mind the boilers. STOP."],
    tookOver: ["Your wagons carry my name now. STOP."],
    fareWar: ["Half price till you give up. STOP."],
    peace: ["My patience is spent. So was my money. STOP."],
    retreat: ["A dry hole. Pull up the rails. STOP."],
    freight: ["Your mine? We shall see whose. STOP.", "Every load I take, you do not. STOP."],
  },
};

export const rivalText = {
  title: "Rival railway",
  button: "Rival",
  option: "Rival",
  none: "None",
  you: "You",
  worth: "Company worth",
  towns: "Towns with trains",
  profit: "Profit last year",
  surveying: (town: string, months: number) =>
    `Surveying, work starts in ${months} ${months === 1 ? "month" : "months"}: ${town}`,
  building: (town: string) => `Building to ${town}`,
  /** What it is after, and what you can do about it. */
  plan: {
    expand: (town: string) => `Expanding to ${town}`,
    race: (town: string) => `Racing you to ${town}`,
    attack: (town: string) => `Going after ${town}`,
    war: (town: string, until: string) => `Fare war in ${town} until ${until}`,
    defend: (town: string) => `Fighting for ${town}`,
    consolidate: "Cutting costs",
    modernise: "Improving its lines",
    freight: (cargo: string, town: string) => `After the ${cargo} near ${town}`,
    looking: "Looking for its next line",
  },
  counter: {
    race: "Get your first train there before them: the town pays a bonus and stays loyal.",
    late: "You are there already: they will want your travellers.",
    attack: "It wants your best town: keep your service there strong.",
    war: "Add trains or a bigger station there, or wait it out: it loses money meanwhile.",
    defend: "It is spending there. Outbid it, or let it pay.",
    consolidate: "It is weak now: a good time to buy a share.",
    modernise: "It is adding track and faster trains: keep yours up to date.",
    freight: "Load there yourself, with more trains, to keep your part.",
  },
  now: "What they are doing",
  shares: "Their shares",
  shared: "Shared towns",
  sharedNone: "No town has both railways yet.",
  sharedNote:
    "More trains and bigger stations win travellers. The first railway in a town is favoured.",
  freightAt: (cargo: string, town: string) => `${cargo} near ${town}`,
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
  bidNote: (date: string, amount: string, now: string) =>
    `They will buy your company in ${date} unless it is worth ${amount} by then. Now: ${now}.`,
  /** Headlines: a line over it, the headline, what it means. */
  kicker: "The Evening Telegraph",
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
    bought: "The field is yours",
    tookOver: "Your company is sold",
    fareWar: (town: string) => `Fare war in ${town}`,
    peace: (town: string) => `Fare war over in ${town}`,
    retreat: (town: string) => `Rival gives up ${town}`,
    retreatLine: "Rival takes up a line",
    freight: (town: string) => `Rival after freight at ${town}`,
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
    fareWar: "Cheap fares draw your travellers. More trains hold them.",
    peace: "They charge the full fare again.",
    retreat: "The line did not pay.",
    freight: "Load there yourself to keep your part of the cargo.",
  },
  gameOver: "Your company was bought",
  gameOverNote: (name: string) => `${name} owns your railway now.`,
};
