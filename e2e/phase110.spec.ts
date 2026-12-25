/** Phase 110: the random map is shown before it is started, and a phone's side panels leave room for their content. */
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 800, height: 360 } });

test("New Game shows the random map, and the dice another one", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  await page.getByRole("button", { name: "Random" }).click();
  const text = page.getByTestId("map-preview-text");
  await expect(text).toContainText(/\d+ towns/, { timeout: 15_000 });
  await expect(page.locator(".map-preview-busy")).toHaveCount(0);
  const picture = (): Promise<string> =>
    page.locator(".map-preview-canvas").evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const first = await picture();
  const seed = await page.locator(".seed-input").inputValue();
  await page.getByRole("button", { name: "Randomize seed" }).click();
  await expect(page.locator(".seed-input")).not.toHaveValue(seed);
  await expect.poll(picture, { timeout: 15_000 }).not.toBe(first);
  // the start year is on screen without scrolling
  await expect(page.locator(".segmented-btn", { hasText: "1900" })).toBeInViewport();
  await page.screenshot({ path: "docs/screenshots/phase-110-new-game.png" });
});

test("on a phone a side panel's content gets more than half of its height", async ({ page }) => {
  await page.goto("/?debug=1");
  await expect(page.locator(".top-bar")).toBeVisible();
  await page.getByRole("button", { name: "Finance" }).click();
  const share = await page.locator(".panel").evaluate((panel) => {
    const body = panel.querySelector(".panel-body")!;
    return body.getBoundingClientRect().height / panel.getBoundingClientRect().height;
  });
  expect(share).toBeGreaterThan(0.55);
});

test.describe("a nearly square screen (an unfolded phone)", () => {
  test.use({ viewport: { width: 732, height: 823 } });

  test("every map card is on screen, and the title on one line", async ({ page }) => {
    await page.goto("/");
    const title = await page.locator(".title-game-name").boundingBox();
    expect(title!.height).toBeLessThan(70);
    await page.getByRole("button", { name: "New Game" }).click();
    const cards = page.locator(".region-card");
    await expect(cards).toHaveCount(4);
    for (const card of await cards.all()) await expect(card).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: "docs/screenshots/phase-110-square-new-game.png" });
  });

  test("the build bar keeps clear of the mini-map and the dock", async ({ page }) => {
    await page.goto("/?debug=1");
    await expect(page.locator(".top-bar")).toBeVisible();
    await page.getByRole("button", { name: "Track", exact: true }).click();
    await page.mouse.move(250, 200);
    await page.mouse.down();
    await page.mouse.move(420, 260, { steps: 6 });
    await page.mouse.up();
    const bar = (await page.locator(".confirm-bar").boundingBox())!;
    const map = await page.evaluate(() => window.__game!.getMiniMapRect());
    expect(bar.x).toBeGreaterThan(map.x + map.width + 3);
    const goals = (await page.getByRole("button", { name: "Goals" }).boundingBox())!;
    expect(bar.x + bar.width).toBeLessThan(goals.x);
  });

  test("the tool rail is as tall as its tools, and no button of the panel is cut off", async ({
    page,
  }) => {
    await page.goto("/?debug=1");
    await expect(page.locator(".top-bar")).toBeVisible();
    const rail = await page.locator(".toolbar").evaluate((bar) => {
      const tools = [...bar.children].map((c) => c.getBoundingClientRect());
      const used = Math.max(...tools.map((r) => r.bottom)) - Math.min(...tools.map((r) => r.top));
      return used / bar.getBoundingClientRect().height;
    });
    expect(rail).toBeGreaterThan(0.9);
    await page.getByRole("button", { name: "Finance" }).click();
    const cut = await page
      .locator(".panel .fbtn > span")
      .evaluateAll((spans) => spans.filter((s) => s.scrollWidth > s.clientWidth + 1).length);
    expect(cut).toBe(0);
    await page.waitForTimeout(400); // the panel slides in
    await page.screenshot({ path: "docs/screenshots/phase-110-square-finance.png" });
  });
});
