// Battery bins for any cell: "Custom cells" in the batteries tab (components/CustomCells.tsx, server/cell_layout.py)
import { expect, test } from "@playwright/test";
import { clickAt, openLayout, setBins, state, toScreen } from "./helpers";

const result = (page: import("@playwright/test").Page) => page.getByTestId("custom-cells-result");

test("custom cells: an 18650 bin is counted, placed with its hood and goes into the print list and the downloads", async ({ page }) => {
  await openLayout(page);
  await page.locator(".library .seg button", { hasText: "batteries" }).click();
  const box = page.getByTestId("custom-cells");
  await box.getByRole("combobox", { name: "Cell" }).selectOption("18650");
  await box.getByRole("combobox", { name: "Footprint" }).selectOption("2x2");
  await expect(result(page)).toHaveText("12 cells · hood 49 mm · bin with hood 75.3 mm high");
  await box.getByRole("button", { name: "Place" }).click();
  await clickAt(page, await toScreen(page, 1, 1, 5));
  await expect.poll(() => state(page, "s.layout.bins.length")).toBe(1);
  const file = "batteries/print-cell-bin-18.6x65.2-2x2x3.stl";
  expect(await state(page, "s.layout.bins[0].file")).toBe(file);
  expect(await state(page, "s.layout.bins[0].lid")).toEqual({ style: "flat", hood: 49 });
  await expect(page.locator(".bom-name", { hasText: "18650 × 12 · 2×2×3" })).toBeVisible();
  await expect(page.locator(".lid-line .bom-name", { hasText: "Hood lid 2×2 · 49 mm flat" })).toBeVisible();
  // the bin itself: rendered on demand, a binary STL of 2×2 cells
  const stl = await page.request.get(`/files/bins/${file}`);
  expect(stl.status()).toBe(200);
  expect((await stl.body()).length).toBeGreaterThan(100_000);
  const zip = await page.request.post("/api/zip", {
    data: { name: "t", bins: [{ file, count: 1 }], parts: [{ file: "lids/hood/print-hood-lid-2x2-49mm-flat.stl", count: 1 }] },
  });
  expect(zip.status()).toBe(200);
  const body = (await zip.body()).toString("latin1");
  expect(body).toContain("bins/1x_print-cell-bin-18.6x65.2-2x2x3.stl");
  expect(body).toContain("parts/1x_print-hood-lid-2x2-49mm-flat.stl");
  const bambu = await page.request.post("/api/bambu", {
    data: { name: "t", printer: "Bambu Lab P1S 0.4 nozzle", bins: [{ file, count: 1, filament: "PLA Basic · Jade White", color: "#FFFFFF" }],
            parts: [{ file: "lids/hood/print-hood-lid-2x2-49mm-flat.stl", count: 1, filament: "PLA Basic · Jade White", color: "#FFFFFF" }], plate: null },
  });
  expect(bambu.status()).toBe(200);
  expect(Number(bambu.headers()["x-plates"])).toBeGreaterThanOrEqual(1);
});

test("custom cells: a 9 V block, an own round size, a footprint too small, and names the server does not make", async ({ page }) => {
  await openLayout(page);
  await page.locator(".library .seg button", { hasText: "batteries" }).click();
  const box = page.getByTestId("custom-cells");
  await box.getByRole("combobox", { name: "Cell" }).selectOption("9V");
  await box.getByRole("combobox", { name: "Footprint" }).selectOption("2x1");
  await expect(result(page)).toHaveText("4 cells · hood 35 mm · bin with hood 61.3 mm high");
  await box.getByRole("combobox", { name: "Cell" }).selectOption("round");
  await box.getByRole("textbox", { name: "Diameter" }).fill("21.7");
  await box.getByRole("textbox", { name: "Length" }).fill("70.4");
  await expect(result(page)).toHaveText("3 cells · hood 56 mm · bin with hood 82.3 mm high");
  await box.getByRole("textbox", { name: "Diameter" }).fill("40");
  await box.getByRole("combobox", { name: "Footprint" }).selectOption("1x1");
  await expect(result(page)).toHaveText("No cell fits this footprint: pick a bigger one");
  await expect(box.getByRole("button", { name: "Place" })).toBeDisabled();
  const api = await page.request.get("/api/cells?cell=CR123A&w=1&d=1&h=3");
  expect(await api.json()).toMatchObject({ count: 2, hood: 14, file: "batteries/print-cell-bin-17x34.5-1x1x3.stl" });
  expect((await page.request.get("/api/cells?cell=AA&w=1&d=2&h=3")).status()).toBe(400);
  for (const bad of ["17.0x34.5-1x1x3", "17x34.5-1x2x3", "17x34.5-1x1x9", "40x70-1x1x3"])
    expect((await page.request.get(`/files/bins/batteries/print-cell-bin-${bad}.stl`)).status()).toBe(404);
});

test("custom cells: a saved layout with such a bin finds it again", async ({ page }) => {
  await openLayout(page);
  await setBins(page, [{ id: "c", file: "batteries/print-cell-bin-21.7x70.4-2x1x3.stl", x: 0, y: 0, rot: 0, lid: { style: "flat", hood: 53.2 } }]);
  await expect(page.locator(".bom-name", { hasText: "Ø21.7 × 70.4 · 2×1×3" })).toBeVisible();
  await expect(page.locator(".lid-line .bom-name", { hasText: "Hood lid 2×1 · 53.2 mm flat" })).toBeVisible();
});

test("custom cells: SD cards stand in slots with room to pinch one out, placed under their hood", async ({ page }) => {
  await openLayout(page);
  await page.locator(".library .seg button", { hasText: "batteries" }).click();
  const box = page.getByTestId("custom-cells");
  await expect(box.getByRole("combobox", { name: "Cell" }).locator("option", { hasText: "SD card" }).first()).toHaveText("SD card");
  await box.getByRole("combobox", { name: "Cell" }).selectOption("SD");
  await box.getByRole("combobox", { name: "Footprint" }).selectOption("2x1");
  await expect(result(page)).toContainText(/^16 cells · hood 21 mm/);
  await box.getByRole("button", { name: "Place" }).click();
  await clickAt(page, await toScreen(page, 1, 0.5, 5));
  await expect.poll(() => state(page, "s.layout.bins.length")).toBe(1);
  expect(await state(page, "s.layout.bins[0].file")).toBe("batteries/print-cell-bin-24x2.1x32-2x1x3.stl");
  await expect(page.locator(".bom-name", { hasText: "SD card × 16 · 2×1×3" })).toBeVisible();
  await box.getByRole("combobox", { name: "Cell" }).selectOption("bit");
  await expect(result(page)).toContainText(/^\d+ cells · hood 14 mm/);
});
