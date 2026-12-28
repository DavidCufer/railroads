/** Words of the Signals tool and the works department (Phase 114). */
import type { Work, WorksNeed } from "../sim/works/works";
import { formatMoney } from "./format";

const NAME: Record<Work, string> = {
  loop: "Passing loop",
  box: "Signal box",
  flyover: "Flyover",
};

const NEED: Record<WorksNeed, string> = {
  double: "needs double track",
  spot: "no straight stretch for a loop",
  cash: "not enough cash",
  budget: "this year's works budget is spent",
};

export const worksStrings = {
  tool: "Signals",
  name: NAME,
  need: NEED,
  department: "Works department",
  budget: { small: "Small", normal: "Normal", large: "Large" },
  none: "No trains are held up.",
  waits: (hours: number) => `Trains wait ${Math.round(hours)} h a month here`,
  noWait: "No trains wait here yet",
  place: (near: string, hours: number) => `${near} · ${Math.round(hours)} h`,
  build: "Build",
  remove: "Remove",
  title: (what: Work) => NAME[what],
  tapHint: "Tap a ring or a track",
  news: (what: Work, near: string, cost: number) =>
    `Works: ${NAME[what].toLowerCase()} near ${near}, ${formatMoney(cost)}`,
  newsNeed: (near: string, need: WorksNeed) => `Trains held up near ${near}: ${NEED[need]}`,
};
