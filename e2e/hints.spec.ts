import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";

const PHONE_VIEWPORT = { width: 800, height: 360 };

async function startGame(page: Page, tab: "Random" | "Real World"): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  await page.getByRole("button", { name: tab }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await expect(page.locator(".toolbar")).toBeVisible();
}
const seen = (page: Page): Promise<string | null> =>
  page.evaluate(() => window.localStorage.getItem("railroads.hintsSeen"));

test.describe("First-game tips (Phase 11, Phase 93)", () => {
  test("each tip waits for the player, rings what to press, and they never come back", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(PHONE_VIEWPORT);
    await startGame(page, "Real World"); // New York: the same map every time
    const hint = page.locator(".hint-card");
    const ringed = page.locator(".tip-target");
    const line = page.getByRole("button", { name: "Line", exact: true });

    await expect(hint).toContainText("Tap Line.");
    await expect(line).toHaveClass(/tip-target/);
    await page.screenshot({ path: "docs/screenshots/phase-11-hint.png" });
    await line.click();
    await expect(ringed).toHaveCount(0);

    await expect(hint).toContainText("then Build");
    await page.screenshot({ path: "docs/screenshots/phase-93-tip-buy.png" });
    await page.mouse.click(400, 195); // New York, in the middle of the screen
    // The card makes way for the line's bar.
    await expect(page.locator(".line-asking")).toBeVisible();
    await expect(hint).toBeHidden();
    await page.waitForTimeout(600); // the view zooms out to the best partner, Philadelphia, and marks it
    await page.mouse.click(306, 252);
    await page.locator(".line-build").click();

    await expect(hint).toContainText("Watch your train");
    expect(await seen(page)).toBeNull();
    await page.getByRole("button", { name: "Skip tips" }).click();
    await expect(hint).toHaveCount(0);
    expect(await seen(page)).toBe("1");

    // The first steps come before the first big goal.
    await page.locator(".goals-button").click();
    await expect(page.getByTestId("first-step")).toContainText("Run a train");
    await page.waitForTimeout(400);
    await page.screenshot({ path: "docs/screenshots/phase-93-goals.png" });

    // A second game in the same browser doesn't show them again.
    await startGame(page, "Random");
    await expect(page.locator(".hint-card")).toHaveCount(0);
  });

  test("by hand: the station's routes and the train's estimate are shown before paying", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(PHONE_VIEWPORT);
    await page.addInitScript(() => window.localStorage.setItem("railroads.hintsSeen", "1"));
    await startGame(page, "Real World");
    // Phase 114: the game opens on New York and Philadelphia together. This walk-through wants New York close up in the
    // middle: zoom right in and halve that (zoom 1), then drag the town there, resting before letting go (no fling).
    await page.mouse.move(535, 73);
    await page.mouse.wheel(0, -5000);
    await page.mouse.wheel(0, Math.LN2 / 0.0015);
    await page.waitForTimeout(100);
    await page.mouse.move(500, 100);
    await page.mouse.down();
    await page.mouse.move(365, 207, { steps: 8 });
    await page.waitForTimeout(200);
    await page.mouse.move(365, 207);
    await page.mouse.up();
    await page.waitForTimeout(500);
    const track = page.getByRole("button", { name: "Track", exact: true });
    const station = page.getByRole("button", { name: "Station", exact: true });
    await track.click();
    await page.mouse.move(320, 200);
    await page.mouse.down();
    await page.mouse.move(240, 200, { steps: 6 });
    await page.mouse.move(130, 200, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator(".confirm-bar")).toBeVisible();
    await page.locator(".confirm-bar-build").click();

    await station.click();
    for (const x of [130, 320]) {
      await page.mouse.click(x, 200);
      // In a town: how many people each route would bring, before any money is spent.
      if (x === 320) {
        await expect(page.getByTestId("route-preview")).toContainText(/\w \d/);
        await expect(page.locator(".panel.panel-open")).toHaveCount(1);
        await page.waitForTimeout(400); // the panel slides in
        await page.getByTestId("route-preview").scrollIntoViewIfNeeded();
        await page.screenshot({ path: "docs/screenshots/phase-93-station-routes.png" });
      }
      await page.locator(".panel .panel-action-build").click();
      await expect(page.locator(".panel")).toHaveCount(0);
    }

    await page.mouse.click(130, 200);
    await page.locator(".station-buy-train-btn").click();
    await page.locator(".wizard-next").last().click();
    await page.locator(".car-tile-name", { hasText: "Mail car" }).click();
    await page.locator(".wizard-next").last().click();

    // The station the train is bought at is already the first stop.
    await expect(page.locator(".route-count")).toHaveText(/^1 /);
    await page.locator(".rs-list-btn").click();
    await page.locator('[data-testid="rs-station"]').last().click();
    await expect(page.locator(".route-count")).toHaveText(/^2 /);
    await expect(page.getByTestId("train-estimate")).toContainText("a year");
    await page.screenshot({ path: "docs/screenshots/phase-93-estimate.png" });
    await page.locator(".route-sheet .panel-action-build").click();
    const anyway = page.locator(".gap-buy-anyway");
    if (await anyway.isVisible().catch(() => false)) await anyway.click();
  });

  test("Skip tips dismisses immediately and marks hints as seen", async ({ page }) => {
    await page.setViewportSize(PHONE_VIEWPORT);
    await startGame(page, "Random");
    await expect(page.locator(".hint-card")).toBeVisible();
    await page.getByRole("button", { name: "Skip tips" }).click();
    await expect(page.locator(".hint-card")).toHaveCount(0);
    expect(await seen(page)).toBe("1");
  });

  test("a scenario opens with its goal, paused, and flags its towns", async ({ page }) => {
    await page.setViewportSize(PHONE_VIEWPORT);
    await page.goto("/");
    await page.getByRole("button", { name: "Scenarios" }).click();
    await page.getByTestId("scenario-semmering").getByRole("button", { name: "Start" }).click();
    const card = page.getByTestId("scenario-start");
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card).toContainText("Vienna – Trieste by 1855");
    await page.screenshot({ path: "docs/screenshots/phase-93-scenario-start.png" });
    await card.getByRole("button", { name: "Begin" }).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator(".hint-card")).toContainText("Tap Line.");
    await expect(page.locator(".top-bar")).toContainText("Jan 1, 1850");
    await page.screenshot({ path: "docs/screenshots/phase-93-scenario-flags.png" });
  });
});
