import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";

/** Phase 114: the Signals tool, the works department, signal boxes, flyovers and semaphores on a phone screen. */
test.use({ deviceScaleFactor: 2 });

const Y = 60;
const shot = (name: string): string => `docs/screenshots/phase-114-${name}.png`;

/** Flat ground in central Europe, far enough from the towns' own sprites to read the track. */
async function setup(page: Page, year = 1900): Promise<void> {
  await page.setViewportSize({ width: 800, height: 360 });
  await page.addInitScript(() => window.localStorage.setItem("railroads.hintsSeen", "1"));
  await page.goto("/?debug=1&debugHud=0");
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate((startYear) => {
    const game = window.__game!;
    game.regenerate({ seed: 1, region: "central-eu", startYear });
    game.setSpeed(0);
    const map = game.getMap() as unknown as {
      width: number;
      terrain: Uint8Array;
      riverNext: Int32Array;
      riverFlow: Uint16Array;
      industryId: Int16Array;
      cityId: Int16Array;
      elevation: Uint8Array;
    };
    for (let y = 40; y < 82; y++)
      for (let x = 28; x < 72; x++) {
        const i = y * map.width + x;
        map.terrain[i] = 0;
        map.riverNext[i] = -1;
        map.riverFlow[i] = 0;
        map.industryId[i] = -1;
        map.cityId[i] = -1;
        map.elevation[i] = 0;
      }
    game.debugSetCash(20_000_000);
  }, year);
}

/** Lays track through the points, builds stations and one train per pair given. */
async function network(
  page: Page,
  lines: Array<Array<[number, number]>>,
  stations: Array<[number, number]>,
  trains: Array<[number, number]>,
): Promise<void> {
  await page.evaluate(
    ({ lines, stations, trains }) => {
      const game = window.__game!;
      const w = game.getMap().width;
      for (const points of lines) {
        const tiles: number[] = [];
        for (let i = 0; i + 1 < points.length; i++) {
          let [x, y] = points[i]!;
          const [bx, by] = points[i + 1]!;
          if (i === 0) tiles.push(y * w + x);
          while (x !== bx || y !== by) {
            x += Math.sign(bx - x);
            y += Math.sign(by - y);
            tiles.push(y * w + x);
          }
        }
        if (!game.buildTrackPath(tiles).ok) throw new Error("track");
      }
      for (const [x, y] of stations)
        if (!game.buildStation(y * w + x, "station").ok) throw new Error(`station ${x},${y}`);
      const ids = game.getStations().map((s) => s.id);
      // every station can turn out engines here
      const state = game.getState() as { stations: Array<{ hasEngineShed: boolean }> };
      for (const s of state.stations) s.hasEngineShed = true;
      for (const [a, b] of trains) {
        const bought = game.buyTrain(ids[a]!, "american-4-4-0", ["passengers", "passengers"]);
        if (!bought.ok) throw new Error(`buy ${bought.reason}`);
        game.setOrders(bought.trainId!, [
          { stationId: ids[a]!, rule: "auto" },
          { stationId: ids[b]!, rule: "auto" },
        ]);
      }
    },
    { lines, stations, trains },
  );
}

async function look(page: Page, x: number, y: number, zoom: number): Promise<void> {
  await page.evaluate(
    ({ x, y, zoom }) => {
      window.__game!.camera.setZoom(zoom);
      window.__game!.camera.setCenter((x + 0.5) * 32, (y + 0.5) * 32);
    },
    { x, y, zoom },
  );
  await page.waitForTimeout(350);
}

async function tapTile(page: Page, x: number, y: number): Promise<void> {
  const p = await page.evaluate(({ x, y }) => window.__game!.tileScreenPoint(x, y), { x, y });
  await page.mouse.click(p.x, p.y);
}

const tool = (page: Page, name: string): Promise<void> =>
  page.getByRole("button", { name, exact: true }).click();

test("the Station tool places a station with no popup", async ({ page }) => {
  await setup(page);
  await network(
    page,
    [
      [
        [34, Y],
        [66, Y],
      ],
    ],
    [],
    [],
  );
  await tool(page, "Station");
  await look(page, 50, Y, 1.2);
  await tapTile(page, 46, Y);
  await expect(page.getByTestId("chooser")).toHaveCount(0);
  await expect(page.locator(".panel-title")).toHaveText("New Station");
});

test("Signals tool on a jammed line: rings, a loop, and the works department", async ({ page }) => {
  await setup(page);
  await network(
    page,
    [
      [
        [36, Y],
        [62, Y],
      ],
    ],
    [
      [36, Y],
      [62, Y],
    ],
    [
      [0, 1],
      [1, 0],
      [0, 1],
    ],
  );
  await page.evaluate(() => window.__game!.runDays(75));
  // with the works department off, the jam is marked on the map
  await look(page, 49, Y, 0.8);
  await page.screenshot({ path: shot("jam-mark") });
  await tool(page, "Signals");
  await expect(page.getByTestId("signals-card")).toBeVisible();
  await expect(page.locator(".signals-place").first()).toContainText(/\d+ h/);
  await page.locator(".signals-place").first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot("tool-zoom1") });
  await look(page, 49, Y, 1.8);
  await page.screenshot({ path: shot("tool-zoom2") });
  // tap the ring: name, price and why
  await look(page, 49, Y, 1);
  await tapTile(page, 49, Y);
  await expect(page.locator(".confirm-bar-title")).toHaveText("Passing loop");
  await expect(page.locator(".confirm-bar-note")).toContainText(/Trains wait \d+ h a month here/);
  await page.screenshot({ path: shot("tool-confirm") });
  await page.locator(".confirm-bar-cancel").click();

  const loops = (): Promise<number> =>
    page.evaluate(
      () => window.__game!.getStations().filter((s) => s.name.startsWith("Passing")).length,
    );
  expect(await loops()).toBe(0);
  await page.getByTestId("works-switch").click();
  await expect(page.locator(".signals-budget button")).toHaveCount(3);
  await page.screenshot({ path: shot("tool-works-on") });
  // no town lies on this stretch of test ground: give the trains takings for the department to judge by
  await page.evaluate(() => {
    const s = window.__game!.getState() as {
      trains: Array<{ profit: { lifetime: { revenue: number } } }>;
    };
    for (const t of s.trains) t.profit.lifetime.revenue += 60_000;
  });
  await page.evaluate(() => window.__game!.runDays(150));
  expect(await loops()).toBeGreaterThan(0);
  await look(page, 49, Y, 1);
  await page.screenshot({ path: shot("works-built") });
});

/** A branch off the line, with stations at the three ends. */
async function junction(page: Page): Promise<void> {
  await network(
    page,
    [
      [
        [42, Y],
        [58, Y],
      ],
      [
        [49, Y],
        [50, Y],
        [55, Y - 5],
      ],
    ],
    [
      [42, Y],
      [58, Y],
      [55, Y - 5],
    ],
    [
      [0, 1],
      [1, 0],
      [0, 2],
      [2, 0],
      [1, 0],
    ],
  );
}

test("a signal box at a junction, with semaphores red and green", async ({ page }) => {
  await setup(page);
  await junction(page);
  await tool(page, "Signals");
  await look(page, 50, Y, 1);
  await tapTile(page, 50, Y);
  await expect(page.locator(".confirm-bar-title")).toHaveText("Signal box");
  await page.locator(".confirm-bar-build").click();
  await tool(page, "Info");
  // run until a train stands at one of the signals
  const held = await page.evaluate(() => {
    for (let i = 0; i < 400; i++) {
      window.__game!.runDays(0.25);
      const s = window.__game!.getState() as {
        trains: Array<{
          speed: number;
          crossingWait?: unknown;
          status: string;
          waitingOn?: { kind: string };
        }>;
      };
      if (s.trains.some((t) => t.crossingWait && t.speed < 5)) return "junction";
    }
    return "none";
  });
  await look(page, 50, Y, 1);
  await page.screenshot({ path: shot("box-zoom1") });
  await look(page, 50, Y, 2);
  await page.screenshot({ path: shot(`box-zoom2-${held === "junction" ? "red" : "green"}`) });
  await look(page, 43, Y, 2);
  await page.screenshot({ path: shot("station-signals") });
});

test("a train waiting for the line shows a red arm at the station exit", async ({ page }) => {
  await setup(page);
  await network(
    page,
    [
      [
        [44, Y],
        [56, Y],
      ],
    ],
    [
      [44, Y],
      [56, Y],
    ],
    [
      [0, 1],
      [1, 0],
    ],
  );
  const waiting = await page.evaluate(() => {
    for (let i = 0; i < 400; i++) {
      window.__game!.runDays(0.25);
      const s = window.__game!.getState() as {
        stations: Array<{ tile: number }>;
        trains: Array<{ route: number[]; routeIndex: number; waitingOn?: { kind: string } }>;
      };
      const t = s.trains.find((x) => x.waitingOn?.kind === "line");
      if (t) return t.route[t.routeIndex]! % window.__game!.getMap().width;
    }
    return 0;
  });
  expect(waiting).toBeGreaterThan(0);
  await look(page, waiting, Y, 1);
  await page.screenshot({ path: shot("semaphore-red-zoom1") });
  await look(page, waiting, Y, 2);
  await page.screenshot({ path: shot("semaphore-red-zoom2") });
});

test("a flyover where two lines cross", async ({ page }) => {
  await setup(page, 1900);
  await network(
    page,
    [
      [
        [42, Y],
        [58, Y],
      ],
      [
        [50, Y - 8],
        [50, Y + 8],
      ],
    ],
    [
      [42, Y],
      [58, Y],
      [50, Y - 8],
      [50, Y + 8],
    ],
    [
      [0, 1],
      [2, 3],
    ],
  );
  await tool(page, "Signals");
  await look(page, 50, Y, 1);
  await tapTile(page, 50, Y);
  await expect(page.getByTestId("chooser").locator("button")).toHaveCount(2);
  await page.screenshot({ path: shot("crossing-choice") });
  await page.getByTestId("chooser").locator("button", { hasText: "Flyover" }).click();
  await page.locator(".confirm-bar-build").click();
  await expect(page.locator(".confirm-bar")).toHaveCount(0);
  await tool(page, "Info");
  // run until a train is on the crossing
  await page.evaluate(() => {
    const w = window.__game!.getMap().width;
    const node = 60 * w + 50;
    for (let i = 0; i < 2000; i++) {
      window.__game!.runDays(1 / 24);
      const s = window.__game!.getState() as {
        trains: Array<{ route: number[]; routeIndex: number }>;
      };
      if (s.trains.some((t) => t.route[t.routeIndex] === node)) return;
    }
  });
  await look(page, 50, Y, 1);
  await page.screenshot({ path: shot("flyover-zoom1") });
  await look(page, 50, Y, 2);
  await page.screenshot({ path: shot("flyover-zoom2") });
});
