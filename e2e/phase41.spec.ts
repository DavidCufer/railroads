import { expect, test } from "@playwright/test";
import "./gameWindow";

/** Phase 41: visible causes (bridge weight), warnings, era start, chain bottlenecks, honest chain pay. */
test.use({ deviceScaleFactor: 2 });

type Page = import("@playwright/test").Page;

async function freshGame(page: Page, startYear: number): Promise<void> {
  await page.setViewportSize({ width: 800, height: 360 });
  await page.goto("/?debug=1");
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate(
    (year) => window.__game?.regenerate({ seed: 1, region: "central-eu", startYear: year }),
    startYear,
  );
  await page.evaluate(() => window.__game!.setSpeed(0));
}

/** A flat 10-tile strip with a station at each end; the middle edge is turned into a wooden bridge. */
async function bridgeLine(page: Page): Promise<{ a: number; b: number }> {
  return page.evaluate(() => {
    const game = window.__game!;
    const map = game.getMap();
    const m = map as unknown as {
      terrain: Uint8Array;
      riverNext: Int32Array;
      riverFlow: Uint16Array;
      industryId: Int32Array;
    };
    const y = Math.floor(map.height / 2);
    const tiles: number[] = [];
    for (let x = 30; x < 40; x++) {
      const idx = y * map.width + x;
      m.terrain[idx] = 0;
      m.riverNext[idx] = -1;
      m.riverFlow[idx] = 0;
      m.industryId[idx] = -1;
      tiles.push(idx);
    }
    game.debugSetCash(5_000_000);
    if (!game.buildTrackPath(tiles).ok) throw new Error("track");
    if (!game.buildStation(tiles[0]!, "station").ok) throw new Error("station a");
    if (!game.buildStation(tiles[9]!, "station").ok) throw new Error("station b");
    const state = game.getState() as {
      trackGraph: {
        getEdge: (a: number, b: number) => { bridge: string | null; bridgeSpan: number[] };
      };
    };
    const edge = state.trackGraph.getEdge(tiles[4]!, tiles[5]!);
    edge.bridge = "wood";
    edge.bridgeSpan = [tiles[4]!];
    const [sa, sb] = game.getStations();
    const bought = game.buyTrain(sa!.id, "hudson-4-6-4", []);
    if (!bought.ok) throw new Error(`buy ${bought.reason}`);
    game.setOrders(bought.trainId!, [
      { stationId: sa!.id, rule: "auto" },
      { stationId: sb!.id, rule: "auto" },
    ]);
    return { a: bought.trainId!, b: sb!.id };
  });
}

test("a heavy engine behind a wooden bridge says so and can fix it in one tap", async ({
  page,
}) => {
  await freshGame(page, 1930);
  const { a: trainId } = await bridgeLine(page);
  await page.evaluate(() => window.__game!.runDays(3));
  await page.evaluate((id) => window.__game!.debugOpenTrain(id), trainId);
  const status = page.getByTestId("train-status");
  await expect(status).toContainText(/too heavy for the wooden bridge near/);
  const fix = page.getByTestId("bridge-fix");
  await expect(fix).toHaveText(/Rebuild in (stone|steel) · \$/);
  await page.screenshot({ path: "docs/screenshots/phase-41-heavy-bridge.png" });
  await fix.click();
  await page.evaluate(() => window.__game!.runDays(5));
  const trains = await page.evaluate(() => window.__game!.getTrains());
  expect(trains[0]!.status).not.toBe("noRoute");
  await expect(page.getByTestId("bridge-fix")).toHaveCount(0);
});

test("the insolvency banner is not covered by toasts, and says what the news says", async ({
  page,
}) => {
  await freshGame(page, 1900);
  await page.evaluate(() => {
    const state = window.__game!.getState() as {
      ticks: number;
      cash: number;
    };
    state.ticks = 30 * 30 * 24;
    state.cash = -400_000;
  });
  await page.evaluate(() => window.__game!.runDays(31));
  const banner = page.locator(".status-banner");
  await expect(banner).toBeVisible();
  const text = (await banner.textContent())!;
  expect(text).toMatch(/Insolvent: \d+ months? to recover/);
  // the news toast says the same thing, and the stack starts below the banner
  const toast = page.locator(".toast").filter({ hasText: /Insolvent/ });
  await expect(toast.first()).toBeVisible();
  expect(await toast.first().textContent()).toContain(text.trim());
  const bannerBox = (await banner.boundingBox())!;
  const stackBox = (await page.locator(".toast-container").boundingBox())!;
  expect(stackBox.y).toBeGreaterThanOrEqual(bannerBox.y + bannerBox.height);
  await page.screenshot({ path: "docs/screenshots/phase-41-banner-and-toasts.png" });
});

test("start-up credit ending is announced three months ahead, and Borrow shows its terms", async ({
  page,
}) => {
  await freshGame(page, 1900);
  await page.evaluate(() => {
    const state = window.__game!.getState() as { ticks: number; finance: { loans: number } };
    state.finance.loans = 300_000;
    state.ticks = 21 * 30 * 24 - 24 * 3;
  });
  await page.evaluate(() => window.__game!.runDays(5));
  await expect(page.locator(".status-banner")).toHaveText(
    /Bank start-up credit ends in 3 months: you can then borrow up to ~\$/,
  );
  await page.screenshot({ path: "docs/screenshots/phase-41-startup-credit.png" });
  await page.locator(".status-banner").click(); // opens Finance
  await expect(page.getByTestId("borrow-terms")).toHaveText(
    /Borrow \$100k: \d+\.\d %.*30 years, first year \$10k/,
  );
  await page.getByTestId("borrow-terms").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "docs/screenshots/phase-41-borrow-terms.png" });
});

test("late starts are labelled and start with more cash", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 360 });
  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  await page.getByRole("button", { name: "Random" }).click();
  await expect(page.getByTestId("expert-start")).toHaveCount(0);
  await expect(page.locator(".starting-cash")).toHaveText("$1.0M");
  await page.getByRole("button", { name: "1930" }).click();
  await expect(page.getByTestId("expert-start")).toHaveText(/Expert: few, expensive first lines/);
  await expect(page.locator(".starting-cash")).toHaveText("$1.5M");
  await page.getByRole("button", { name: "1950" }).click();
  await expect(page.getByTestId("expert-start")).toHaveCount(0); // Phase 100: its mines and farms start grown
  await expect(page.locator(".starting-cash")).toHaveText("$3.0M");
  await page.screenshot({ path: "docs/screenshots/phase-41-new-game-1950.png" });
});

test("a start in the Depression years shows a one-line warning (Phase 69)", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 360 });
  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  await page.getByRole("button", { name: "Random" }).click();
  await expect(page.getByTestId("depression-hint")).toHaveCount(0);
  await page.getByRole("button", { name: "1930" }).click();
  await expect(page.getByTestId("depression-hint")).toHaveText("Depression years: a tough start.");
  await page.screenshot({ path: "docs/screenshots/phase-69-depression-hint.png" });
  await page.getByRole("button", { name: "1950" }).click();
  await expect(page.getByTestId("depression-hint")).toHaveCount(0);
});

/** Two flat stations a few tiles apart on single track, two trains going opposite ways. */
async function singleTrackPair(page: Page): Promise<{ mid: number; stationId: number }> {
  return page.evaluate(() => {
    const game = window.__game!;
    const map = game.getMap();
    const m = map as unknown as {
      terrain: Uint8Array;
      riverNext: Int32Array;
      riverFlow: Uint16Array;
      industryId: Int32Array;
    };
    const y = Math.floor(map.height / 2);
    const tiles: number[] = [];
    for (let x = 30; x < 42; x++) {
      const idx = y * map.width + x;
      m.terrain[idx] = 0;
      m.riverNext[idx] = -1;
      m.riverFlow[idx] = 0;
      m.industryId[idx] = -1;
      tiles.push(idx);
    }
    game.debugSetCash(5_000_000);
    if (!game.buildTrackPath(tiles).ok) throw new Error("track");
    if (!game.buildStation(tiles[0]!, "station").ok) throw new Error("station a");
    if (!game.buildStation(tiles[11]!, "station").ok) throw new Error("station b");
    const [sa, sb] = game.getStations();
    for (const [from, to] of [
      [sa!, sb!],
      [sb!, sa!],
    ] as const) {
      const bought = game.buyTrain(sa!.id, "american-4-4-0", ["passengers"]); // only the first station has a shed
      if (!bought.ok) throw new Error(`buy ${bought.reason}`);
      game.setOrders(bought.trainId!, [
        { stationId: from.id, rule: "auto" },
        { stationId: to.id, rule: "auto" },
      ]);
    }
    return { mid: tiles[6]!, stationId: sa!.id };
  });
}

test("a single-track jam goes to News without a toast, and the Signals tool builds the loop", async ({
  page,
}) => {
  await freshGame(page, 1860);
  const { mid } = await singleTrackPair(page);
  await page.evaluate(() => window.__game!.runDays(2)); // both trains are under way: their routes cross the mid tile (Phase 53C: a train that has reached its end is turning, with no route)
  await page.evaluate((tile) => {
    const state = window.__game!.getState() as {
      ticks: number;
      nextNewsId: number;
      news: unknown[];
      pendingNews: unknown[];
    };
    const item = { kind: "trafficJam", tile, id: state.nextNewsId++, tick: state.ticks };
    state.news.push(item);
    state.pendingNews.push(item);
  }, mid);
  await page.evaluate(() => window.__game!.runDays(1));
  await expect(
    page.locator(".toast").filter({ hasText: /share a single line|Traffic jam/ }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /News/ }).click();
  // (The news counts the trains whose routes cross the spot when it is read: a train turning at its end has none.)
  await expect(page.locator(".panel")).toContainText(/share a single line near|Traffic jam near/);
  await expect(page.locator(".panel")).not.toContainText("tap to build");
  await page.locator(".panel-close").click();
  await page.getByRole("button", { name: "Signals", exact: true }).click();
  const p = await page.evaluate((tile) => {
    const game = window.__game!;
    const w = game.getMap().width;
    game.camera.setCenter(((tile % w) + 0.5) * 32, (Math.floor(tile / w) + 0.5) * 32);
    return game.tileScreenPoint(tile % w, Math.floor(tile / w));
  }, mid);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator(".confirm-bar-title")).toHaveText("Passing loop");
  await page.screenshot({ path: "docs/screenshots/phase-41-passing-loop.png" });
  const before = await page.evaluate(() => window.__game!.getStations().length);
  await page.locator(".confirm-bar-build").click();
  const after = await page.evaluate(() => window.__game!.getStations().length);
  expect(after).toBe(before + 1);
});

test("a station whose pile is full says how much was lost and what a Terminal holds", async ({
  page,
}) => {
  await freshGame(page, 1860);
  const { stationId } = await singleTrackPair(page);
  await page.evaluate((id) => {
    const state = window.__game!.getState() as {
      stationEconomy: Map<number, { supply: Record<string, number> }>;
    };
    state.stationEconomy.get(id)!.supply["coal"] = 200; // a mine making far more than a Station's pile holds
  }, stationId);
  // as if last month's production had overflowed the pile (the daily accounting is in the sim unit tests)
  await page.evaluate((id) => {
    const flow = window.__game!.getStationFlow(id)! as unknown as {
      lastMonth: Record<string, unknown>;
    };
    flow.lastMonth["coal"] = {
      revenue: 0,
      units: 0,
      lostUnits: 0,
      lostRevenue: 0,
      pileFullUnits: 47,
    };
  }, stationId);
  await page.evaluate((id) => window.__game!.debugOpenStation(id), stationId);
  const line = page.getByTestId("pile-full");
  await expect(line).toHaveText(/Pile full: \d+ t lost last month · Terminal holds 150 t/);
  await page.screenshot({ path: "docs/screenshots/phase-41-pile-full.png" });
});

test("the buy wizard starts on an engine you can run, not the locked electric", async ({
  page,
}) => {
  await freshGame(page, 1930);
  const stationId = await page.evaluate(() => {
    const game = window.__game!;
    const map = game.getMap();
    const m = map as unknown as {
      terrain: Uint8Array;
      riverNext: Int32Array;
      riverFlow: Uint16Array;
      industryId: Int32Array;
    };
    const y = Math.floor(map.height / 2);
    const tiles: number[] = [];
    for (let x = 30; x < 38; x++) {
      const idx = y * map.width + x;
      m.terrain[idx] = 0;
      m.riverNext[idx] = -1;
      m.riverFlow[idx] = 0;
      m.industryId[idx] = -1;
      tiles.push(idx);
    }
    game.debugSetCash(5_000_000);
    game.buildTrackPath(tiles);
    game.buildStation(tiles[0]!, "station");
    return game.getStations()[0]!.id;
  });
  await page.evaluate((id) => window.__game!.debugOpenStation(id), stationId);
  await page.getByRole("button", { name: "Buy Train" }).click();
  await expect(page.getByTestId("engine-e-unit-electric")).toBeVisible();
  await expect(page.getByTestId("engine-e-unit-electric")).not.toHaveClass(/active/);
  await expect(page.locator(".eng-card.active")).toHaveCount(1);
  await expect(page.locator(".eng-card.active.locked")).toHaveCount(0);
  await page.screenshot({ path: "docs/screenshots/phase-41-wizard-default.png" });
});
