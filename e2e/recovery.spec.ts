import { test, expect } from "@playwright/test";

test("a failed board change restores the last saved settings", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const value = (label: string) =>
    page.getByRole("group", { name: label, exact: true }).locator("output");
  await page.goto("/");
  await page.getByLabel("Your nickname").fill("Kit");
  await button("Create a room").click();
  await page.locator(".board-settings summary").click();
  const saved = page.waitForResponse((response) => {
    if (!response.url().endsWith("/api/room") || !response.ok()) return false;
    const options = response.request().postDataJSON()?.action?.options;
    return options?.rows === 5;
  });
  await button("Rows: increase").click();
  await saved;
  await page.reload();
  await page.locator(".board-settings summary").click();
  await expect(value("Rows")).toHaveText("5");
  await page.route("**/api/room", async (route) => {
    if (route.request().postDataJSON()?.action?.type === "settings")
      return route.abort();
    await route.continue();
  });
  await button("Rows: decrease").click();
  await expect(page.getByText(/Lost connection/)).toBeVisible();
  await expect(value("Rows")).toHaveText("5");
});

test("resizing explains the new target and leaving stops refreshes", async ({
  page,
}) => {
  const forbidden: string[] = [];
  page.on("response", (response) => {
    if (response.status() === 403 && response.url().endsWith("/api/room"))
      forbidden.push(response.url());
  });
  await page.goto("/");
  await page.getByLabel("Your nickname").fill("Juniper");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Create a room").click();
  await page.locator(".board-settings summary").click();
  await button("Rows: decrease").click();
  await button("Columns: decrease").click();
  const note = page.getByText(/Words per team dropped from 5 to 4/);
  await expect(note).toBeVisible();
  await button("Rows: increase").click();
  await expect(note).toHaveCount(0);
  await button("Room menu").click();
  await button("Leave room").click();
  await button("Leave room").click();
  await expect(button("Create a room")).toBeVisible();
  expect(forbidden).toEqual([]);
});

test("a lost join response can be retried with the same nickname", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.getByLabel("Your nickname").fill("Adrian");
  await page.getByRole("button", { name: "Create a room" }).click();
  await expect(page.getByText("Pick your side")).toBeVisible();
  const p = await browser.newPage();
  await p.goto(page.url());
  await p.getByLabel("Your nickname").fill("Miles");
  await p.route(
    "**/api/room",
    async (route) => {
      const committed = await route.fetch();
      expect(committed.ok()).toBeTruthy();
      await route.abort();
    },
    { times: 1 },
  );
  const join = p.getByRole("button", { name: "Join room" });
  await join.click();
  await expect(p.getByText(/Lost connection/)).toBeVisible();
  await join.click();
  await expect(p.getByText("Pick your side")).toBeVisible();
  await expect(page.getByText("Miles", { exact: true })).toHaveCount(1);
  await p.context().close();
});

test("an absent host can be replaced and returns without reclaiming the room", async ({
  page,
  browser,
}) => {
  test.setTimeout(145000);
  await page.goto("/");
  await page.getByLabel("Your nickname").fill("Robin");
  await page.getByRole("button", { name: "Create a room" }).click();
  await expect(page.getByText("Pick your side")).toBeVisible();
  const link = page.url();
  const friend = await browser.newPage();
  await friend.goto(link);
  await friend.getByLabel("Your nickname").fill("Sky");
  await friend.getByRole("button", { name: "Join room" }).click();
  await expect(page.getByText("Sky", { exact: true })).toBeVisible();
  // A switch to a group chat should keep the room alive while timers can run.
  const checkIn = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/room") &&
      response.ok() &&
      !response.request().postDataJSON().action,
  );
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await checkIn;
  await page.goto("about:blank");
  await friend.getByRole("button", { name: "Room menu" }).click();
  const takeover = friend.getByRole("button", { name: "Become host" });
  await expect(takeover).toHaveCount(0);
  await expect(takeover).toBeVisible({ timeout: 116000 });
  await takeover.click();
  await expect(
    friend.getByRole("button", { name: "Start game" }),
  ).toBeVisible();
  await page.goto(link);
  await expect(page.getByText("Pick your side")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start game" })).toHaveCount(0);
  await friend.context().close();
});
