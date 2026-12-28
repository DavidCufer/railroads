/** Phase 114, panel polish: the words the panels gained. */
export const panelStrings = {
  buildShed: (cost: string) => `Build Engine Shed · ${cost}`,
  carPrice: (capacity: string, price: string) => `${capacity} · ${price}`,
  /** One word per engine bar. */
  stat: {
    speed: "speed",
    power: "power",
    cars: "cars",
    reliability: "reliable",
    price: "price",
    running: "upkeep",
  } as Record<string, string>,
  landReward: (amount: string) => `+${amount} land`,
  jamQueue: (n: number, near: string) => `${n} trains queue near ${near}`,
  jamSignals: (n: number, near: string) => `${n} trains queue near ${near} — see Signals`,
  worksExplained: "Builds loops and signals where trains queue",
  thisMonthSoFar: "This month so far",
};
