import { test, expect, type Page } from "@playwright/test";

test("the host can replace a shared device while guesses are pending", async ({
  page: host,
  browser,
}) => {
  const button = (p: Page, name: string | RegExp) =>
    p.getByRole("button", { name, exact: typeof name === "string" });
  await host.goto("/");
  await host.getByLabel("Your nickname").fill("Host");
  await button(host, "Create a room").click();
  await expect(host.getByText("Pick your side")).toBeVisible();
  await button(host, /Be Red.s operator/).click();
  async function join(name: string) {
    const p = await browser.newPage();
    await p.goto(host.url());
    await p.getByLabel("Your nickname").fill(name);
    await button(p, "Join room").click();
    await expect(p.getByText("Pick your side")).toBeVisible();
    return p;
  }
  const blue = await join("Blue");
  await button(blue, /Be Blue.s operator/).click();
  const desk = await join("Desk");
  await desk.setViewportSize({ width: 320, height: 568 });
  await button(host, /Change Desk.s seat/).click();
  await button(host, "Pass-around device").click();
  await host.locator(".board-settings summary").click();
  for (const label of ["Rows", "Columns"]) {
    const group = host.getByRole("group", { name: label, exact: true });
    for (const value of ["5", "6"]) {
      await group.getByRole("button", { name: /increase/i }).click();
      await expect(group.locator("output")).toHaveText(value);
    }
  }
  await button(host, "Start game").click();
  await button(host, "Start now").click();
  await Promise.all([host, blue].map((p) => button(p, "Submit clue").click()));
  await button(desk, /Enter Red.s guesses/).click();
  const tile = desk.locator("button.tile").first();
  const word = await tile.locator(".word").innerText();
  await desk.context().setOffline(true);
  await tile.click();
  await expect(desk.getByText(/Lost connection/)).toBeVisible();
  await expect(desk.locator(".badge-red")).toHaveCount(0);
  await desk.context().setOffline(false);
  await tile.click();
  await expect(button(desk, "Submit 1 guess")).toBeEnabled();
  await desk.evaluate(() => window.scrollTo(0, 0));
  const bottom = await desk.locator(".tile").last().boundingBox();
  const controls = await desk.locator(".dock").boundingBox();
  expect(bottom!.y + bottom!.height).toBeLessThanOrEqual(controls!.y + 1);
  await desk.context().close();
  const backup = await browser.newPage();
  await backup.goto(host.url());
  await backup.getByLabel("Your nickname").fill("Backup");
  await button(backup, "Join room").click();
  await button(host, "Room menu").click();
  await host.getByText("Replace a missing player").click();
  await host
    .getByRole("combobox", { name: "Missing player" })
    .selectOption({ label: "Desk, Pass-around device" });
  await button(host, /^Replace/).click();
  await button(host, "Seat Backup for Desk").click();
  await button(backup, /Enter Red.s guesses/).click();
  await expect(button(backup, "Submit 1 guess")).toBeEnabled();
  await expect(backup.locator(".tile-by-red .word")).toHaveText(word);
  await expect(backup.locator(".tile-plain")).toHaveCount(36);
  await Promise.all([blue, backup].map((p) => p.context().close()));
});

test("shared table, private typed clues, invite links and timed pass", async ({
  page: table,
  browser,
}, info) => {
  const button = (p: Page, name: string | RegExp) =>
    p.getByRole("button", { name, exact: typeof name === "string" });
  await table.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      value: async ({ url }: ShareData) => {
        document.body.dataset.invite = url;
      },
    });
  });
  await table.goto("/");
  await table.getByLabel("Your nickname").fill("Table");
  await table.screenshot({ path: info.outputPath("home.png"), fullPage: true });
  await button(table, "Create a room").click();
  await button(table, "Share invite").click();
  const link = table.url();
  await expect(table.locator("body")).toHaveAttribute("data-invite", link);
  await expect(table.locator(".invite-qr svg")).toBeVisible();
  await table.getByText("Not enough phones?").click();
  await button(table, "Pass this device around").click();
  await expect(button(table, /Be Red.s operator/i)).toBeVisible();
  const typed = table.getByRole("switch", { name: "Type clues too" });
  await typed.click();
  await expect(typed).toBeChecked();
  await table.getByRole("combobox").selectOption("15");
  await expect(table.getByRole("combobox")).toHaveValue("15");
  async function operator(team: string) {
    const p = await browser.newPage();
    await p.goto(link);
    await p.getByLabel("Your nickname").fill(team);
    await button(p, "Join room").click();
    await button(p, new RegExp("Be " + team + ".s operator", "i")).click();
    return p;
  }
  const red = await operator("Red");
  const blue = await operator("Blue");
  await button(table, "Start game").click();
  await button(table, "Start now").click();
  await expect(table.locator(".tile-plain")).toHaveCount(16);
  await red.getByLabel("Your clue", { exact: true }).fill("Midnight");
  await button(red, "Words that fit your clue: increase").click();
  await button(red, "Submit clue").click();
  await button(red, "Edit clue").click();
  await expect(red.getByLabel("Your clue", { exact: true })).toHaveValue(
    "Midnight",
  );
  await expect(red.locator(".clue-form output")).toHaveText("3");
  await button(red, "Words that fit your clue: decrease").click();
  await button(red, "Submit clue").click();
  await expect(button(red, "Edit clue")).toBeVisible();
  await expect(table.getByText("Midnight")).toHaveCount(0);
  await expect(blue.getByText("Midnight")).toHaveCount(0);
  await blue.getByLabel("Your clue", { exact: true }).fill("Beach");
  await button(blue, "Submit clue").click();
  await expect(table.getByText("Midnight")).toBeVisible();
  await button(table, /Enter Red.s guesses/).click();
  await table.locator("button.tile").first().click();
  await expect(button(table, "Submit 1 guess")).toBeEnabled();
  await button(table, "Hide guesses").click();
  await button(table, /Enter Blue.s guesses/).click();
  await expect(table.locator(".badge-red")).toHaveCount(0);
  await expect(button(table, "Next round")).toBeEnabled({ timeout: 20000 });
  await button(table, "Next round").click();
  await expect(button(blue, "Submit clue")).toBeVisible();
  await expect(button(table, "Next round")).toBeEnabled({ timeout: 20000 });
  await expect(
    table.getByText(/Round 2 .*red passed.*blue passed/i),
  ).toBeVisible();
  await button(table, /Paircast home/).click();
  await table.getByRole("link", { name: /Return to room/ }).click();
  await expect(button(table, "Next round")).toBeEnabled();
  for (const p of [red, blue]) await p.context().close();
});
