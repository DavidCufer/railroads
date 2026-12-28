/** Which sound goes with what happens in the game (Phase 103). */
import type { NewsItem } from "../sim/news";
import { locomotiveById } from "../data/trains";
import type { SoundName } from "./synth";

/** Bad news rings a bell, other news comes over the telegraph, and a goal has its own fanfare with the dialog. */
export function newsSound(item: NewsItem): SoundName | null {
  switch (item.kind) {
    case "breakdown":
    case "washout":
    case "locoWornOut":
    case "noRoute":
    case "insolvent":
    case "loansCalled":
    case "forcedLoan":
    case "panic":
      return "alarm";
    case "goalCompleted":
    case "works": // done quietly
      return null;
    case "rival":
      return item.event === "bid"
        ? "alarm"
        : item.event === "youFirst" || item.event === "bought"
          ? "fanfare"
          : "telegraph";
    default:
      return "telegraph";
  }
}

/** The full whistle or horn of an engine, for buying one. */
export function engineSound(locoId: string): SoundName {
  const type = locomotiveById(locoId)?.type;
  return type === "diesel" ? "dieselHorn" : type === "electric" ? "electricHorn" : "steamWhistle";
}

/** Bigger payments ring a little deeper and fuller. */
export function coinSound(amount: number): { volume: number; rate: number } {
  const size = Math.min(1, Math.max(0, Math.log10(Math.max(1, amount) / 500) / 2.3));
  return { volume: 0.6 + 0.4 * size, rate: 1.12 - 0.24 * size };
}
