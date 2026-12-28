/** Words of the tunnel choice in the build bar (Phase 114). */
export const tunnelStrings = {
  overTheHill: "Over the hill",
  roundTheHills: "Round",
  inTheWay: "a tunnel is there",
  tunnel: (cost: string) => `Tunnel ${cost}`,
  choose: "Over the hill, or through it in a tunnel",
  quicker: (share: number) => `Heavy goods trains ${Math.round(share * 100)}% quicker`,
  twiceAsFast: "Heavy goods trains twice as fast",
};
