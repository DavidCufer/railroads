/**
 * New game screen (SPEC §4.4): Real World tab (a card per region, thumbnail rendered from the
 * committed map data, default start year, short description) and Random tab (seed + all SPEC §4.2
 * generator options), plus the common difficulty picker with starting cash shown. Fits 800x360.
 */
import type { MapSizeName, Roughness, WaterLevel } from "../data/mapGen";
import {
  DEFAULT_START_YEAR,
  RANDOM_DEFAULT_START_YEAR,
  RANDOM_START_YEAR_CHOICES,
} from "../data/mapGen";
import type { CityCount, ResourceDensity } from "../data/cities";
import {
  DEFAULT_DIFFICULTY,
  isExpertStart,
  startingCashFor,
  type Difficulty,
} from "../data/finance";
import { REGIONS } from "../sim/regions";
import { REGION_IDS, type RegionId } from "../sim/regions/types";
import type { NewGameOptions } from "../sim/state";
import { drawMapThumbnail, renderRegionThumbnail } from "../render/regionThumbnail";
import { isDepressionYear } from "../data/panics";
import { difficultyNote } from "./difficultyNote";
import { formatMoney } from "./format";
import { charterSwitch } from "./charterUi";
import { RIVAL_REGIONS } from "../data/rival";
import { toggleRow } from "./components/toggleRow";
import { h } from "./h";
import { icon } from "./icons";
import { requestMapPreview, type MapPreview } from "./mapPreview";
import { screenHeader } from "./screenHeader";
import { strings } from "./strings";

type Tab = "realWorld" | "random";

interface RandomOptions {
  seed: number;
  size: MapSizeName;
  waterLevel: WaterLevel;
  roughness: Roughness;
  cityCount: CityCount;
  resourceDensity: ResourceDensity;
  startYear: number;
}

function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}

export interface NewGameScreenHandlers {
  onStart: (options: NewGameOptions) => void;
  onBack: () => void;
}

/** A row of mutually-exclusive segmented buttons (44px targets, SPEC §10.1). */
function segmented<T>(
  value: T,
  choices: readonly T[],
  labelFor: (v: T) => string,
  onPick: (v: T) => void,
): HTMLElement {
  return h(
    "div",
    { className: "segmented-row" },
    ...choices.map((c) =>
      h(
        "button",
        {
          className: `segmented-btn${c === value ? " active" : ""}`,
          onClick: () => onPick(c),
        },
        labelFor(c),
      ),
    ),
  );
}

export function renderNewGameScreen(handlers: NewGameScreenHandlers): HTMLElement {
  const s = strings.newGame;
  let tab: Tab = "realWorld";
  let selectedRegion: RegionId = REGION_IDS.find((id) => REGIONS[id]) ?? REGION_IDS[0];
  let difficulty: Difficulty = DEFAULT_DIFFICULTY;
  /** Phase 113: a rival railway, where the map has one. */
  let rival = false;
  /** Phase 114: play for the Charter (src/ui/charterUi.ts). */
  let charter = false;
  const rivalOffered = (): boolean => tab === "realWorld" && RIVAL_REGIONS.includes(selectedRegion);
  let random: RandomOptions = {
    seed: randomSeed(),
    size: "medium",
    waterLevel: "normal",
    roughness: "normal",
    cityCount: "normal",
    resourceDensity: "normal",
    startYear: RANDOM_DEFAULT_START_YEAR,
  };

  const root = h("div", { className: "new-game-screen" });

  // Phase 110: the random map as it will be. The canvas stays the same element, so a change of options does not blink.
  const previewCanvas = h("canvas", { className: "map-preview-canvas" });
  const previewText = h("div", {
    className: "map-preview-text",
    "data-testid": "map-preview-text",
  });
  let previewKey = "";
  let previewTimer = 0;
  function showPreview(p: MapPreview): void {
    const scale = p.width / 192;
    drawMapThumbnail(previewCanvas, {
      ...p,
      dot: (population) =>
        Math.round((population > 20_000 ? 5 : population > 4_000 ? 4 : 3) * scale),
    });
    const biggest = p.towns[0];
    previewText.replaceChildren(
      h("b", null, s.previewTowns(p.towns.length)),
      ` · ${biggest ? biggest.name : ""}`,
      h("br", null),
      s.previewFares(Math.round((p.rate - 1) * 100)),
    );
    previewCanvas.parentElement?.classList.remove("map-preview-busy");
  }
  function refreshPreview(): void {
    const { seed, size, waterLevel, roughness, cityCount, resourceDensity, startYear } = random;
    const key = JSON.stringify(random);
    if (key === previewKey) return;
    previewKey = key;
    previewCanvas.parentElement?.classList.add("map-preview-busy");
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(() => {
      requestMapPreview(
        { seed, size, waterLevel, roughness, cityCount, resourceDensity, startYear },
        showPreview,
      );
    }, 150);
  }

  function currentOptions(): NewGameOptions {
    return { ...mapOptions(), ...(charter ? { charter: true } : {}) };
  }

  function mapOptions(): NewGameOptions {
    if (tab === "realWorld") {
      return {
        seed: 1,
        region: selectedRegion,
        difficulty,
        works: true,
        ...(rival && rivalOffered() ? { rival: true } : {}),
      };
    }
    return {
      seed: random.seed,
      size: random.size,
      waterLevel: random.waterLevel,
      roughness: random.roughness,
      cityCount: random.cityCount,
      resourceDensity: random.resourceDensity,
      startYear: random.startYear,
      difficulty,
      works: true,
    };
  }

  function optionRow<K extends keyof RandomOptions>(
    label: string,
    choices: readonly RandomOptions[K][],
    key: K,
    nameOf: (v: RandomOptions[K]) => string,
  ): HTMLElement {
    return h(
      "div",
      { className: "option-row" },
      h("span", { className: "option-label" }, label),
      segmented(random[key], choices, nameOf, (v) => {
        random = { ...random, [key]: v };
        render();
      }),
    );
  }

  function render(): void {
    // Choosing an option far down the list must not jump back to its top.
    const scroll = root.querySelector(".random-options")?.scrollTop ?? 0;
    const tabs = h(
      "div",
      { className: "new-game-tabs" },
      h(
        "button",
        {
          className: `new-game-tab${tab === "realWorld" ? " active" : ""}`,
          onClick: () => {
            tab = "realWorld";
            render();
          },
        },
        s.tabRealWorld,
      ),
      h(
        "button",
        {
          className: `new-game-tab${tab === "random" ? " active" : ""}`,
          onClick: () => {
            tab = "random";
            render();
          },
        },
        s.tabRandom,
      ),
    );

    const content =
      tab === "realWorld"
        ? h(
            "div",
            { className: "region-card-row" },
            ...REGION_IDS.filter((id) => REGIONS[id]).map((id) => {
              const region = REGIONS[id];
              if (!region) return h("div");
              const thumb = renderRegionThumbnail(region);
              thumb.className = "region-thumb";
              return h(
                "button",
                {
                  className: `region-card${id === selectedRegion ? " selected" : ""}`,
                  onClick: () => {
                    selectedRegion = id;
                    render();
                  },
                },
                thumb,
                h("div", { className: "region-card-name" }, region.name),
                h("div", { className: "region-card-year" }, `${region.startYear}`),
                h("div", { className: "region-card-desc" }, s.regionDescriptions[id] ?? ""),
              );
            }),
          )
        : h(
            "div",
            { className: "random-tab" },
            h(
              "div",
              { className: "map-preview" },
              h(
                "div",
                { className: "map-preview-frame" },
                previewCanvas,
                h(
                  "button",
                  {
                    className: "dice-btn",
                    "aria-label": s.randomizeSeed,
                    onClick: () => {
                      random = { ...random, seed: randomSeed() };
                      render();
                    },
                  },
                  icon("dice"),
                ),
              ),
              previewText,
            ),
            h(
              "div",
              { className: "random-options" },
              optionRow(s.startYear, RANDOM_START_YEAR_CHOICES, "startYear", String),
              optionRow(s.size, ["small", "medium", "large"], "size", (v) => s.sizeNames[v]),
              optionRow(
                s.waterLevel,
                ["low", "normal", "high"],
                "waterLevel",
                (v) => s.waterLevelNames[v],
              ),
              optionRow(
                s.roughness,
                ["flat", "normal", "mountainous"],
                "roughness",
                (v) => s.roughnessNames[v],
              ),
              optionRow(
                s.cityCount,
                ["few", "normal", "many"],
                "cityCount",
                (v) => s.cityCountNames[v],
              ),
              optionRow(
                s.resourceDensity,
                ["low", "normal", "high"],
                "resourceDensity",
                (v) => s.resourceDensityNames[v],
              ),
              h(
                "div",
                { className: "option-row" },
                h("span", { className: "option-label" }, s.seed),
                h("input", {
                  className: "seed-input",
                  type: "number",
                  value: String(random.seed),
                  onInput: (e: Event) => {
                    const v = Number((e.target as HTMLInputElement).value);
                    if (!Number.isFinite(v)) return;
                    random = { ...random, seed: v };
                    refreshPreview();
                  },
                }),
              ),
            ),
          );

    const shownStartYear =
      tab === "random"
        ? random.startYear
        : (REGIONS[selectedRegion]?.startYear ?? DEFAULT_START_YEAR);
    const footer = h(
      "div",
      { className: "new-game-footer new-game-footer-row" },
      segmented(
        difficulty,
        ["easy", "normal", "hard"] as const,
        (v) => s.difficultyNames[v],
        (v) => {
          difficulty = v;
          render();
        },
      ),
      h(
        "span",
        { className: "starting-cash" },
        formatMoney(startingCashFor(difficulty, shownStartYear)),
      ),
      isExpertStart(shownStartYear, tab === "random")
        ? h("span", { className: "expert-start", "data-testid": "expert-start" }, s.expertStart)
        : null,
      charterSwitch(charter, tab === "random" ? "random" : selectedRegion, (on) => {
        charter = on;
        render();
      }),
      h(
        "button",
        {
          className: "new-game-start-btn",
          onClick: () => handlers.onStart(currentOptions()),
        },
        s.start,
      ),
    );

    root.replaceChildren(
      screenHeader(s.title, handlers.onBack),
      tabs,
      h("div", { className: "new-game-content" }, content),
      rivalOffered()
        ? h(
            "div",
            { className: "rival-option" },
            toggleRow({
              label: strings.rival.option,
              desc: strings.rival.optionNote,
              on: rival,
              testId: "rival-option",
              onToggle: () => {
                rival = !rival;
                render();
              },
            }),
          )
        : "",
      h(
        "div",
        { className: "difficulty-note", "data-testid": "difficulty-note" },
        difficultyNote(difficulty),
      ),
      ...(isDepressionYear(shownStartYear)
        ? [
            h(
              "div",
              { className: "depression-hint", "data-testid": "depression-hint" },
              s.depressionHint,
            ),
          ]
        : []),
      footer,
    );
    const options = root.querySelector(".random-options");
    if (options) {
      options.scrollTop = scroll;
      refreshPreview();
    }
  }

  render();
  return root;
}
