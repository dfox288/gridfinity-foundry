import { expect, test } from "@playwright/test";
import { openLayout, state } from "./helpers";

test.beforeEach(async ({ page }) => openLayout(page));

const card = (page: import("@playwright/test").Page) => page.locator(".card", { has: page.locator("h3", { hasText: "Bins for your things" }) });

test("typed things get ranked bins; Place puts them in the drawer with label and lid", async ({ page }) => {
  const c = card(page);
  await c.locator("textarea").fill("LiPo 65x36x10 x2 precious\npen 140x10x10 x8 stand lid\nnothing here");
  await c.getByRole("button", { name: "Propose bins" }).click();
  await expect(c.getByTestId("proposal-thing")).toHaveCount(3);
  const lipo = c.getByTestId("proposal-thing").nth(0);
  await expect(lipo.getByTestId("proposal").first()).toContainText("2×2×3U pocket bin");
  await lipo.getByTestId("proposal").first().getByRole("button", { name: "Place in this drawer" }).click();
  expect(await state<string[]>(page, "s.layout.bins.map(b => b.file + ' ' + b.label)")).toEqual(["pockets/print-pocket-bin-65x36x10-2x2x3.stl LiPo"]);
  const pen = c.getByTestId("proposal-thing").nth(1);
  await expect(pen.getByTestId("proposal").first()).toContainText("hood lid 21 mm");
  await pen.getByTestId("proposal").first().getByRole("button").click();
  expect(await state<object>(page, "s.layout.bins.find(b => b.label === 'pen').lid")).toEqual({ style: "flat", hood: 21 });
  await expect(c.getByTestId("proposal-thing").nth(2)).toContainText("No size in");
});

test("a divided bin for several things puts its dividers in the print list", async ({ page }) => {
  const c = card(page);
  await c.locator("textarea").fill("nut 15x13x6.3 x60\ndisc d6x3 x100\nmodule 34x17x14 x4");
  await c.getByText("also one divided bin for all").click();
  await c.getByRole("button", { name: "Propose bins" }).click();
  const all = c.locator(".prop-thing", { hasText: "All together" });
  await expect(all).toContainText("5×2×3U divided bin");
  await all.getByRole("button").click();
  expect(await state<object[]>(page, "s.layout.parts.map(p => [p.file, p.count])")).toEqual([["dividers/print-divider-2x3.stl", 4]]);
});
