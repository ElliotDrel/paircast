import { test, expect } from "@playwright/test";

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
  await page.goto("about:blank");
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
