import type { RivalId } from "../../data/rival";
import { createRng } from "../rng";
import type { RivalState } from "./types";

export function createRival(seed: number, who: RivalId = "crane"): RivalState {
  return {
    rng: createRng((seed ^ 0x5249564c) >>> 0),
    status: "waiting",
    who,
    cash: 0,
    towns: [],
    lines: [],
    first: {},
    nextSurveyTick: 0,
    months: [],
    quarters: 0,
  };
}
