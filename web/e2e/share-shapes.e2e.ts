// Shaped pocket bins in share links (2026-12-11): the link carries each traced outline it uses, so a link opened on
// another installation (E2E_URL_B: a second instance with its own data) makes the shape there too; an older link
// without outlines still opens on the installation that knows them and says what it cannot make elsewhere.
import { deflateRawSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { bin, openLayout, state } from "./helpers";

const B = process.env.E2E_URL_B;

// a wrench seen from above, about 142 x 32 mm: two round heads joined by a handle
function wrench(): [number, number][] {
  const pts: [number, number][] = [];
  for (const [cx, a0] of [[-55, 0.35], [55, Math.PI + 0.35]]) {
    for (let k = 0; k <= 24; k++) {
      const a = a0 + ((2 * Math.PI - 0.7) * k) / 24;
      pts.push([cx + 16 * Math.cos(a) + 100, 16 * Math.sin(a) + 140]);
    }
  }
  return pts;
}

const shaped = (id: string, label = "wrench") => ({ id: "w", file: `pockets/print-shaped-bin-${id}-4x1x3.stl`, x: 0, y: 0, rot: 0, label });

// a share link as older versions wrote it: the project only, no outlines
function oldLink(base: string, bins: object[]) {
  const project = { version: 2, active: 0, drawers: [{ id: "d1", name: "Drawer 1", layout: { plate: { plate_size: [216, 342] }, bins, colorMode: "height" } }] };
  const code = deflateRawSync(Buffer.from(JSON.stringify({ v: 1, plate: {}, project, tab: "layout" }))).toString("base64url");
  return `${base.replace(/\/$/, "")}/#share=${code}`;
}

async function openLink(page: Page, url: string) {
  await page.goto(url);
  await page.waitForFunction(() => (window as any).studio?.getState().layout.bins.length > 0, null, { timeout: 30_000 });
}

test.describe("traced shapes travel with the project", () => {
  test.skip(!B, "needs a second installation: E2E_URL_B");

  test("a share link makes its traced shape on another installation", async ({ page, browser, context }) => {
    test.setTimeout(240_000);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openLayout(page);
    // a shape kept on installation A, used by an older link (no outline in it): A knows it, so it opens, and the
    // page learns the outline from A's record
    const h = 5 + (Date.now() % 80) / 10;   // a new shape each run (the id is a hash of outline and height)
    const rec = await (await page.request.post("/api/shapes", { data: { outline: wrench(), h, name: "wrench" } })).json();
    expect(rec.id).toMatch(/^[0-9a-f]{12}$/);
    await openLink(page, oldLink(new URL(page.url()).origin, [shaped(rec.id)]));
    await expect(page.locator(".toast", { hasText: "could not be made" })).toHaveCount(0);
    // its new link carries the outline
    await page.locator("button.share").click();
    await expect(page.locator(".toast", { hasText: "Link copied" })).toBeVisible();
    const url = await page.evaluate(() => navigator.clipboard.readText());
    const other = new URL(B!);
    const onB = url.replace(new URL(url).origin, other.origin);
    expect((await page.request.get(`${other.origin}/api/shapes/${rec.id}`)).status()).toBe(404);   // B never saw it
    const pageB = await (await browser.newContext()).newPage();
    await openLink(pageB, onB);
    await expect(pageB.locator(".toast", { hasText: "could not be made" })).toHaveCount(0);
    expect(await state<string>(pageB, "s.layout.bins[0].file")).toBe(shaped(rec.id).file);
    const kept = await (await pageB.request.get(`${other.origin}/api/shapes/${rec.id}`)).json();
    expect(kept.id).toBe(rec.id);
    expect(kept.outline).toEqual(rec.outline);   // the very same outline: the id checks out
    expect(kept.name).toBe("wrench");
    // and B renders the bin from it
    const stl = await pageB.request.get(`${other.origin}/files/bins/${shaped(rec.id).file}`, { timeout: 180_000 });
    expect(stl.status()).toBe(200);
    expect((await stl.body()).readUInt32LE(80)).toBeGreaterThan(1000);
  });

  test("an older link from elsewhere opens and says which shape it cannot make", async ({ page }) => {
    await openLink(page, oldLink(B!, [shaped("abcabcabcabc"), bin("g", 1, 1, 3, 3, 0)]));
    await expect(page.locator(".toast", { hasText: "1 traced shapes could not be made here" })).toBeVisible();
    expect(await state<number>(page, "s.layout.bins.length")).toBe(2);
  });
});
