import { CARGO, type CargoType } from "../data/cargo";
import { INDUSTRIES } from "../data/industries";
/**
 * News panel (SPEC §10.1: "News button with unread badge") — history of news items (capped at
 * `NEWS_HISTORY_MAX` in the sim), newest first. Also the shared formatter `formatNewsItem` used
 * both here and for toasts (src/main.ts drains `state.pendingNews` on every tick).
 */
import { locomotiveById } from "../data/trains";
import { clearAllNews } from "../sim/commands";
import { markAllNewsRead, unreadNewsCount, type NewsItem } from "../sim/news";
import type { GameState } from "../sim/state";
import { describeGoal } from "./goalStrings";
import { describeTownEvent, townEventFocus } from "./townEventStrings";
import { contractFocusTile, describeContractShort } from "./contractStrings";
import { formatMoney } from "./format";
import { calendarFromTicks } from "../sim/time";
import { openBoardPanel } from "./boardPanel";
import { rivalHeadline, rivalSub } from "./rivalStrings";
import { cardList, cardRow } from "./components/cardRow";
import { emptyState } from "./components/emptyState";
import type { Tone } from "./components/tone";
import { formatDate } from "./format";
import { footerButton } from "./components/footer";
import { h } from "./h";
import { locoArt } from "./trainArt";
import { icon, type IconName } from "./icons";
import { closePanel, openPanel } from "./panel";
import { trainWeightBridgeBlock } from "../sim/trains/bridgeBlock";
import { suggestPassingLoop } from "../sim/loopSuggest";
import { worksStrings } from "./worksStrings";
import { diagnoseJam, queueFix } from "./jamDiagnosis";
import { panelStrings } from "./panelStrings";
import { openTrainListPanel, openTrainPanel } from "./trainPanels";
import { strings } from "./strings";
import { loadSettings } from "./settings";
import { recordValue, story } from "./storyStrings";
import { nearestStationName } from "./placeNames";

function trainName(state: GameState, trainId: number): string {
  return state.trains.find((t) => t.id === trainId)?.name ?? strings.fallback.train;
}

function stationName(state: GameState, stationId: number): string {
  return state.stations.find((s) => s.id === stationId)?.name ?? strings.fallback.station;
}

function cityName(state: GameState, cityId: number): string {
  return state.cities.find((c) => c.id === cityId)?.name ?? strings.fallback.city;
}

function nearestCityName(state: GameState, x: number, y: number): string {
  let best: { name: string; d: number } | null = null;
  for (const c of state.cities) {
    const d = Math.hypot(c.anchorX - x, c.anchorY - y);
    if (!best || d < best.d) best = { name: c.name, d };
  }
  return best?.name ?? strings.fallback.place;
}

export function formatNewsItem(state: GameState, item: NewsItem): string {
  switch (item.kind) {
    case "newLocomotive":
      return strings.news.kinds.newLocomotive(
        locomotiveById(item.locoId)?.name ?? strings.fallback.locomotive,
      );
    case "breakdown":
      return strings.news.kinds.breakdown(trainName(state, item.trainId));
    case "washout":
      return strings.news.kinds.washout(nearestStationName(state, item.tile));
    case "locoWornOut":
      return strings.news.kinds.locoWornOut(trainName(state, item.trainId));
    case "slowOrders":
      return strings.news.kinds.slowOrders(item.edges, nearestStationName(state, item.tile));
    case "trafficJam": {
      const near = nearestStationName(state, item.tile);
      const jam = diagnoseJam(state, item.tile);
      if (jam.trains < 2) return strings.news.kinds.trafficJam(near);
      if (jam.singleTrack) return strings.news.kinds.trafficJamSingle(jam.trains, near);
      // "add platforms" only where bigger platforms can be bought and are the fix
      const fix = queueFix(state, item.tile).kind;
      return fix === "upgrade"
        ? strings.news.kinds.trafficJamBusy(jam.trains, near)
        : fix === "signals"
          ? panelStrings.jamSignals(jam.trains, near)
          : panelStrings.jamQueue(jam.trains, near);
    }
    case "works":
      return worksStrings.news(item.what, nearestStationName(state, item.tile), item.cost);
    case "worksNeed":
      return worksStrings.newsNeed(nearestStationName(state, item.tile), item.need);
    case "noRoute": {
      const train = state.trains.find((t) => t.id === item.trainId);
      const loco = train && locomotiveById(train.locoModelId);
      const block =
        train &&
        loco &&
        trainWeightBridgeBlock(state, train, loco.weightClass, loco.type === "electric");
      if (block && loco)
        return strings.news.kinds.heavyBridge(loco.name, nearestStationName(state, block.a));
      return strings.news.kinds.noRoute(
        trainName(state, item.trainId),
        stationName(state, item.stationId),
      );
    }
    case "undeliverable":
      return strings.news.kinds.undeliverable(
        trainName(state, item.trainId),
        item.cars,
        CARGO[item.cargo].name.toLowerCase(),
      );
    case "stationDemolished":
      return strings.news.kinds.stationDemolished(item.name, item.trains);
    case "forcedLoan":
      return strings.news.kinds.forcedLoan(formatMoney(item.amount));
    case "insolvent":
      return strings.news.kinds.insolvent(item.monthsLeft);
    case "loansCalled":
      return strings.news.kinds.loansCalled(formatMoney(item.amount));
    case "startupCreditEnding":
      return strings.news.kinds.startupCreditEnding(item.months, formatMoney(item.limit));
    case "overLimit":
      return strings.news.kinds.overLimit(formatMoney(item.debt), formatMoney(item.limit));
    case "panic":
      return strings.news.kinds.panic(item.name, item.months, item.fuelRise ?? 0);
    case "layUpHint":
      return strings.news.kinds.layUpHint(item.fall);
    case "fewStops":
      return strings.news.kinds.fewStops(trainName(state, item.trainId));
    case "addTrain":
      return strings.news.kinds.addTrain(trainName(state, item.trainId), item.waiting);
    case "cityGrowth":
      return strings.news.kinds.cityGrowth(
        cityName(state, item.cityId),
        strings.city.tierNames[item.tier],
      );
    case "civicInvestment":
      return strings.news.kinds.civicInvestment(cityName(state, item.cityId));
    case "cityFounded":
      return strings.news.kinds.cityFounded(cityName(state, item.cityId));
    case "discovery": {
      const industry = state.industries.find((i) => i.id === item.industryId);
      const cargo = industry
        ? (Object.keys(INDUSTRIES[industry.type].produces)[0] as CargoType | undefined)
        : undefined;
      return strings.news.kinds.discovery(
        cargo ? CARGO[cargo].name : "Resources",
        industry ? nearestCityName(state, industry.x, industry.y) : strings.fallback.place,
      );
    }
    case "competition":
      return strings.news.kinds.competition[item.mode];
    case "board":
      return strings.news.kinds.board;
    case "record":
      return story.records.news(
        item.record,
        item.trainName,
        recordValue(item.record, item.value, loadSettings().units),
        item.place,
      );
    case "rival":
      return `${rivalHeadline(state, item)}. ${rivalSub(state, item)}`;
    case "townEvent":
      return describeTownEvent(state, item.event, item.phase === "start");
    case "contract": {
      const text = describeContractShort(state, item.contract);
      const money = formatMoney(item.money);
      if (item.event === "offered") return strings.contracts.news.offered(text, money);
      if (item.event === "completed")
        return strings.contracts.news.completed(text, item.money > 0 ? money : "");
      return strings.contracts.news.failed(text, item.money > 0 ? money : "");
    }
    case "goalCompleted": {
      const goal = state.goals.find((g) => g.id === item.goalId);
      const description = goal ? describeGoal(state, goal) : strings.fallback.goal;
      return strings.news.kinds.goalCompleted(
        strings.goals.tierNames[item.tier],
        description,
        item.grant ? formatMoney(item.grant) : undefined,
      );
    }
  }
}

/** Tile a news item is about, for "tap to look" (discoveries, new/growing towns, washouts, jams), else null. */
export function newsFocusTile(state: GameState, item: NewsItem): { x: number; y: number } | null {
  const width = state.map.width;
  switch (item.kind) {
    case "discovery": {
      const industry = state.industries.find((i) => i.id === item.industryId);
      return industry ? { x: industry.x, y: industry.y } : null;
    }
    case "rival":
    case "cityFounded":
    case "cityGrowth":
    case "civicInvestment": {
      const city = state.cities.find((c) => c.id === item.cityId);
      return city ? { x: city.anchorX, y: city.anchorY } : null;
    }
    case "contract":
      return contractFocusTile(state, item.contract);
    case "townEvent":
      return townEventFocus(state, item.event);
    case "trafficJam": {
      // Show where a loop would help, if anywhere
      const tile = suggestPassingLoop(state, item.tile)?.tile ?? item.tile;
      return { x: tile % width, y: Math.floor(tile / width) };
    }
    case "works":
    case "worksNeed":
    case "washout":
    case "slowOrders":
      return { x: item.tile % width, y: Math.floor(item.tile / width) };
    default:
      return null;
  }
}

const NEWS_ICONS: Record<NewsItem["kind"], { icon: IconName; tone: Tone }> = {
  newLocomotive: { icon: "steam", tone: "brass" },
  breakdown: { icon: "wrench", tone: "signal" },
  washout: { icon: "water", tone: "signal" },
  slowOrders: { icon: "warning", tone: "signal" },
  locoWornOut: { icon: "wrench", tone: "signal" },
  trafficJam: { icon: "warning", tone: "signal" },
  works: { icon: "signals", tone: "go" },
  worksNeed: { icon: "signals", tone: "brass" },
  noRoute: { icon: "warning", tone: "signal" },
  undeliverable: { icon: "warning", tone: "signal" },
  stationDemolished: { icon: "trash", tone: "brass" },
  fewStops: { icon: "warning", tone: "signal" },
  addTrain: { icon: "trains", tone: "brass" },
  layUpHint: { icon: "trains", tone: "signal" },
  forcedLoan: { icon: "coin", tone: "signal" },
  insolvent: { icon: "warning", tone: "signal" },
  loansCalled: { icon: "coin", tone: "signal" },
  panic: { icon: "warning", tone: "signal" },
  startupCreditEnding: { icon: "coin", tone: "brass" },
  overLimit: { icon: "coin", tone: "signal" },
  cityGrowth: { icon: "city", tone: "go" },
  civicInvestment: { icon: "coin", tone: "go" },
  cityFounded: { icon: "village", tone: "go" },
  discovery: { icon: "coin", tone: "go" },
  goalCompleted: { icon: "trophy", tone: "brass" },
  contract: { icon: "coin", tone: "brass" },
  competition: { icon: "warning", tone: "brass" },
  board: { icon: "goals", tone: "brass" },
  townEvent: { icon: "city", tone: "go" },
  rival: { icon: "goals", tone: "brass" },
  record: { icon: "trophy", tone: "brass" },
};

/** Good and neutral news does not come with the red edge of trouble (Phase 111). */
export function newsToastKind(item: NewsItem): "warn" | "info" {
  return NEWS_ICONS[item.kind].tone === "signal" ? "warn" : "info";
}

/** The list as the player reads it, newest first: the same news again (a jam at the same place) is one line with its latest date and how often
 * it came, not a page of its own (Phase 110). News about money or a deal is never folded. */
export function foldNews(state: GameState, news: readonly NewsItem[]): NewsItem[] {
  const seen = new Map<string, NewsItem>();
  const out: NewsItem[] = [];
  for (let i = news.length - 1; i >= 0; i--) {
    const item = news[i] as NewsItem;
    if (!REPEATS.has(item.kind)) {
      out.push(item);
      continue;
    }
    const key = `${item.kind}:${formatNewsItem(state, item)}`;
    const newer = seen.get(key);
    if (newer) newer.count = (newer.count ?? 1) + (item.count ?? 1);
    else {
      const copy = { ...item };
      seen.set(key, copy);
      out.push(copy);
    }
  }
  return out;
}
const REPEATS = new Set<NewsItem["kind"]>([
  "trafficJam",
  "worksNeed",
  "breakdown",
  "washout",
  "slowOrders",
  "noRoute",
  "undeliverable",
  "fewStops",
  "locoWornOut",
]);

export function openNewsPanel(
  container: HTMLElement,
  state: GameState,
  onChange: () => void = () => {},
  onFocus?: (tile: { x: number; y: number }) => void,
  /** Phase 114: opens a station at its Build tab (a queue warning's upgrade, ready to pay). */
  onUpgrade?: (stationId: number) => void,
): void {
  const unreadFrom = state.newsReadUpTo;
  const items = foldNews(state, state.news);
  const body: Node[] =
    items.length === 0
      ? [emptyState(strings.news.empty, "news")]
      : [
          cardList(
            ...items.map((item) => {
              const meta = NEWS_ICONS[item.kind];
              // Locomotive news (new model, a breakdown, no route) shows the engine's side view.
              const trainLoco =
                item.kind === "breakdown" ||
                item.kind === "noRoute" ||
                item.kind === "fewStops" ||
                item.kind === "undeliverable"
                  ? locomotiveById(
                      state.trains.find((t) => t.id === item.trainId)?.locoModelId ?? "",
                    )
                  : undefined;
              const loco = item.kind === "newLocomotive" ? locomotiveById(item.locoId) : trainLoco;
              const thumb = loco
                ? h("span", { className: "news-thumb-art" }, locoArt(loco, 30))
                : h("span", { className: `news-thumb tone-${meta.tone}` }, icon(meta.icon));
              const focusTile = onFocus ? newsFocusTile(state, item) : null;
              const editTrain =
                "trainId" in item && state.trains.some((t) => t.id === item.trainId)
                  ? item.trainId
                  : undefined;
              const jam =
                item.kind === "trafficJam" && onUpgrade ? diagnoseJam(state, item.tile) : null;
              const queue =
                jam && jam.trains >= 2 && !jam.singleTrack && item.kind === "trafficJam"
                  ? queueFix(state, item.tile)
                  : null;
              const upgrade = queue?.kind === "upgrade" ? queue.stationId : undefined;
              return cardRow({
                className: `news-item${item.id > unreadFrom ? " unread" : ""}${focusTile || editTrain !== undefined || item.kind === "layUpHint" || upgrade !== undefined ? " tappable" : ""}`,
                ...(editTrain !== undefined
                  ? {
                      chevron: true,
                      onClick: () => {
                        closePanel();
                        openTrainPanel(container, state, editTrain);
                      },
                    }
                  : upgrade !== undefined
                    ? {
                        chevron: true,
                        onClick: () => {
                          closePanel();
                          onUpgrade?.(upgrade);
                        },
                      }
                    : item.kind === "board" && state.board?.offer.length
                      ? { chevron: true, onClick: () => openBoardPanel(container, state) }
                      : item.kind === "layUpHint"
                        ? {
                            chevron: true,
                            onClick: () => {
                              closePanel();
                              openTrainListPanel(container, state, (id) =>
                                openTrainPanel(container, state, id),
                              );
                            },
                          }
                        : focusTile && onFocus
                          ? {
                              chevron: true,
                              onClick: () => {
                                closePanel();
                                onFocus(focusTile);
                              },
                            }
                          : {}),
                thumb,
                title:
                  formatNewsItem(state, item) +
                  ((item.count ?? 1) > 1 ? ` ${strings.news.times(item.count as number)}` : ""),
                meta: formatDate(calendarFromTicks(state.startYear, item.tick)),
              });
            }),
          ),
        ];

  markAllNewsRead(state);
  const clearBtn = footerButton({
    icon: "trash",
    label: strings.news.clearAll,
    kind: "danger",
    className: "news-clear-btn btn-danger",
    disabled: items.length === 0,
    onClick: () => {
      clearAllNews(state);
      onChange();
      openNewsPanel(container, state, onChange, onFocus, onUpgrade);
    },
  });
  openPanel(container, {
    title: strings.news.title,
    thumb: icon("news"),
    // at the end of the list, not in a bar of its own (Phase 110); a line or two need no clearing
    body: items.length > 2 ? [...body, h("div", { className: "news-clear" }, clearBtn)] : body,
    key: "news",
  });
}

export interface NewsButtonController {
  root: HTMLElement;
  /** Takes the *current* `GameState` explicitly each call (rather than closing over one) so it
   * stays correct across `regenerate()`/new-game, which replaces `main.ts`'s `state` binding with
   * a fresh object entirely — a captured reference here would go stale. */
  refreshBadge: (state: GameState) => void;
}

/** Floating "News" button (SPEC §10.1, bottom-right alongside the Trains button) with an unread
 * count badge. Call `refreshBadge` whenever `state.news`/`newsReadUpTo` might have changed (new
 * items pushed, the panel just marked everything read, or a new game started). */
export function createNewsButton(
  container: HTMLElement,
  onClick: () => void,
): NewsButtonController {
  const badge = h("span", { className: "news-unread-badge" });
  const btn = h(
    "button",
    { className: "news-button", "aria-label": strings.news.button, onClick },
    icon("news"),
    h("span", null, strings.news.button),
    badge,
  );
  container.appendChild(btn);

  function refreshBadge(state: GameState): void {
    const unread = unreadNewsCount(state);
    const count = unread > 1 ? foldNews(state, state.news.slice(-unread)).length : unread;
    badge.textContent = count > 0 ? String(Math.min(count, 99)) : "";
    badge.classList.toggle("visible", count > 0);
  }

  return { root: btn, refreshBadge };
}
