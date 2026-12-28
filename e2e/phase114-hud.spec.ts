import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";
import { pickTool } from "./tools";

const PHONE = { width: 800, height: 360 };
const ROW_Y = 145; // flat, clear row of seed 12345 (as e2e/trains.spec.ts)

async function setup(page: Page, startYear: number): Promise<void> {
  await page.setViewportSize(PHONE);
  await page.addInitScript(() => window.localStorage.setItem("railroads.hintsSeen", "1"));
  await page.goto("/?debug=1&debugHud=0");
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate((year) => {
    window.__game!.regenerate({ seed: 12345, size: "medium", startYear: year });
    window.__game!.setSpeed(0);
  }, startYear);
}

/** Track along the row, a station at each end if asked, the view on `x`. */
async function line(page: Page, stations: boolean, x: number): Promise<void> {
  await page.evaluate(
    ({ y, x, stations }) => {
      const g = window.__game!;
      g.debugSetCash(5_000_000);
      const w = g.getMap().width;
      const path = Array.from({ length: 30 }, (_, i) => y * w + 62 + i);
      g.buildTrackPath(path);
      if (stations) for (const t of [path[0]!, path[29]!]) g.buildStation(t, "depot");
      g.camera.setZoom(1);
      g.camera.setCenter((x + 0.5) * 32, (y + 0.5) * 32);
    },
    { y: ROW_Y, x, stations },
  );
  await page.waitForTimeout(200);
}

const point = (page: Page, x: number): Promise<{ x: number; y: number }> =>
  page.evaluate(({ x, y }) => window.__game!.tileScreenPoint(x, y), { x, y: ROW_Y });

/** True when a finger `dy` px above or below the middle of the element still hits it. */
const hits = (page: Page, selector: string, dy: number): Promise<boolean> =>
  page
    .locator(selector)
    .first()
    .evaluate((el, dy) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2 + dy);
      return hit === el || el.contains(hit);
    }, dy);

test.describe("Phase 114 — map and HUD polish", () => {
  test("New Station panel leaves the site in view", async ({ page }) => {
    await setup(page, 1860);
    await line(page, false, 72); // the tile at x=80 is then under the panel's side of the screen
    await pickTool(page, "Station");
    const site = await point(page, 80);
    expect(site.x).toBeGreaterThan(600);
    await page.mouse.click(site.x, site.y);
    const panel = page.locator(".panel.panel-open");
    await expect(panel).toBeVisible();
    await page.waitForTimeout(400);
    const after = await point(page, 80);
    expect(after.x).toBeLessThan((await panel.boundingBox())!.x - 40);
  });

  test("Quick build stands clear of the pill, and the Rival button moves no other", async ({
    page,
  }) => {
    await setup(page, 1860);
    await pickTool(page, "Track");
    const goals = page.locator(".goals-button");
    const before = await goals.boundingBox();
    await page.locator(".rival-button").evaluate((el) => el.classList.remove("floating-hidden"));
    expect(await goals.boundingBox()).toEqual(before);
    const pill = (await page.locator(".float-pill").boundingBox())!;
    const quick = (await page.locator(".quick-build-toggle").boundingBox())!;
    expect(quick.x + quick.width).toBeLessThanOrEqual(pill.x);
    expect(pill.y).toBeGreaterThan(48); // under the top bar
  });

  test("Electrify before 1905 says why", async ({ page }) => {
    await setup(page, 1865);
    await line(page, false, 70);
    await pickTool(page, "Electrify");
    const a = await point(page, 66);
    const b = await point(page, 74);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator(".confirm-bar-why")).toHaveText("Electric wires arrive in 1905");
    await expect(page.locator(".confirm-bar-build")).toBeDisabled();
  });

  test("a tap with a drag tool says to drag", async ({ page }) => {
    await setup(page, 1860);
    await line(page, false, 70);
    for (const tool of ["Bulldoze", "Double"]) {
      await pickTool(page, tool);
      const p = await point(page, 70);
      await page.mouse.click(p.x, p.y);
      await expect(page.getByText("Drag along your track").first()).toBeVisible();
    }
  });

  test("no mini-map behind a panel; the route step shows the other stations", async ({ page }) => {
    await setup(page, 1860);
    await line(page, true, 62);
    const mini = await page.evaluate(() => window.__game!.getMiniMapRect());
    const pixel = (): Promise<number[]> =>
      page.evaluate(
        ({ x, y }) => {
          const canvas = document.querySelector("canvas")!;
          const k = canvas.width / window.innerWidth;
          return [...canvas.getContext("2d")!.getImageData((x - 2) * k, (y - 2) * k, 1, 1).data];
        },
        { x: mini.x, y: mini.y },
      );
    const framed = await pixel();
    const p = await point(page, 62);
    await page.mouse.click(p.x, p.y);
    await expect(page.locator(".panel.panel-open")).toBeVisible();
    await page.waitForTimeout(200);
    expect(await pixel()).not.toEqual(framed); // the mini-map's frame is gone

    await page.locator(".station-buy-train-btn").click();
    await expect.poll(() => hits(page, ".sheet-close", -20)).toBe(true);
    await page.locator(".wizard-next").click();
    await page.locator(".car-tile-name", { hasText: "Mail car" }).click();
    await page.locator(".wizard-next").click();
    const sheet = page.locator(".route-sheet");
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400);
    const top = (await sheet.boundingBox())!.y;
    for (const x of [62, 91]) {
      const s = await point(page, x);
      expect(s.x).toBeGreaterThan(62);
      expect(s.x).toBeLessThan(PHONE.width);
      expect(s.y).toBeGreaterThan(48);
      expect(s.y).toBeLessThan(top);
    }
  });

  test("a tap on the last car opens the train", async ({ page }) => {
    await setup(page, 1860);
    await line(page, true, 76);
    await page.evaluate(() => {
      const g = window.__game!;
      const [a, b] = g.getStations();
      const t = g.buyTrain(a!.id, "american-4-4-0", ["mail", "mail", "mail", "mail", "mail"]);
      if (!t.ok) throw new Error(t.reason);
      g.setOrders(t.trainId!, [
        { stationId: a!.id, rule: "any" },
        { stationId: b!.id, rule: "any" },
      ]);
    });
    // out on the line, running east
    await page.waitForFunction(() => {
      const g = window.__game!;
      const t = g.getTrains()[0]!;
      if (t.renderX > 72 && t.renderX < 80) return true;
      g.setSpeed(1);
      return false;
    });
    await page.evaluate(() => window.__game!.setSpeed(0));
    await page.waitForTimeout(200);
    const tap = await page.evaluate(() => {
      const t = window.__game!.getTrains()[0]!;
      const p = window.__game!.tileScreenPoint(t.renderX - 0.5, t.renderY - 0.5);
      return { x: p.x - 1.7 * 32, y: p.y }; // the engine and five cars are about 1.9 tiles long
    });
    await page.mouse.click(tap.x, tap.y);
    await expect(page.locator(".panel-title")).toHaveText("Train 1");
  });
});
