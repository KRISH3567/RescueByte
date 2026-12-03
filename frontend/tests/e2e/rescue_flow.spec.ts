import { expect, test } from "@playwright/test";
import path from "node:path";

const SAMPLE_MEAL_PNG = path.join(process.cwd(), "public", "images", "sample_meal.png");

test.describe("RescueByte End-to-End Rescue & QA Suite", () => {
  test("full rescue lifecycle, failed inspection block, live SSE, and responsive QA", async ({
    browser,
    request,
  }) => {
    const consoleErrors: string[] = [];

    // Context 1: Donor (Desktop 1280x720)
    const donorCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const donorPage = await donorCtx.newPage();
    donorPage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`donor: ${msg.text()}`);
    });
    donorPage.on("response", (res) => {
      if (res.status() >= 400) consoleErrors.push(`donor-http ${res.status()} ${res.url()}`);
    });
    donorPage.on("pageerror", (err) => consoleErrors.push(`donor pageerror: ${err.message}`));

    // Context 2: NGO Coordinator (Desktop 1440x900)
    const ngoCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ngoPage = await ngoCtx.newPage();
    ngoPage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`ngo: ${msg.text()}`);
    });

    // Context 3: Volunteer (Mobile 390x844 phone-first)
    const volCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const volPage = await volCtx.newPage();
    volPage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`vol: ${msg.text()}`);
    });

    // Reset demo DB cleanly before starting
    await donorPage.goto("/login");
    await donorPage.getByRole("button", { name: /Admin — RescueByte Operations/i }).click();
    await donorPage.waitForURL("**/review");
    await donorPage.goto("/admin");
    await donorPage.getByLabel("Confirm resetting demo database").check();
    await donorPage.getByRole("button", { name: /Reset demo seed/i }).click();
    await expect(donorPage.getByText(/Demo database reset/i)).toBeVisible();
    await donorPage.getByRole("button", { name: /Sign out/i }).click();
    await donorPage.waitForURL("**/login");

    // Sign in all three contexts
    await donorPage.getByRole("button", { name: /Donor — Saffron Hearth Bakery/i }).click();
    await donorPage.waitForURL("**/");

    await ngoPage.goto("/login");
    await ngoPage.getByRole("button", { name: /NGO Coordinator — Asha Community Kitchen/i }).click();
    await ngoPage.waitForURL("**/dispatch");

    await volPage.goto("/login");
    await volPage.getByRole("button", { name: /Volunteer — Vikram Singh/i }).click();
    await volPage.waitForURL("**/volunteer");

    // Visual & layout assertions at 1280x720 (Donor), 1440x900 (NGO), and 390x844 (Volunteer)
    for (const [label, pg] of [
      ["donor-1280", donorPage],
      ["ngo-1440", ngoPage],
      ["vol-390", volPage],
    ] as const) {
      const metrics = await pg.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth;
        const headerSvg = document.querySelector("header svg");
        const rect = headerSvg?.getBoundingClientRect();
        const footer = document.querySelector("footer");
        const fRect = footer?.getBoundingClientRect();
        return {
          overflow,
          svgW: rect?.width || 0,
          svgH: rect?.height || 0,
          footerBottom: fRect?.bottom || 0,
          scrollHeight: document.documentElement.scrollHeight,
        };
      });
      expect(metrics.overflow, `${label} horizontal overflow`).toBe(false);
      expect(metrics.svgW, `${label} SVG width`).toBeGreaterThan(0);
      expect(metrics.svgH, `${label} SVG height`).toBeGreaterThan(0);
    }

    // Open-popup verification: Notifications dialog on Donor & Mobile Menu on Volunteer
    await donorPage.getByRole("button", { name: "Notifications" }).click();
    await expect(donorPage.getByRole("dialog", { name: "Notifications" })).toBeVisible();
    await donorPage.keyboard.press("Escape");
    await expect(donorPage.getByRole("dialog", { name: "Notifications" })).toBeHidden();

    await volPage.getByRole("button", { name: "Toggle navigation menu" }).click();
    await expect(volPage.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
    await volPage.keyboard.press("Escape");

    // Verify 768x1024 tablet layout on Dispatch
    await ngoPage.setViewportSize({ width: 768, height: 1024 });
    expect(await ngoPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await ngoPage.setViewportSize({ width: 1440, height: 900 });

    // --- Journey 1: Donor creates Listing #1 -> NGO claims -> Volunteer FAILS inspection ---
    await donorPage.goto("/donate");
    await donorPage.getByLabel("Food name *").fill("Chilled Herb Pasta Trays");
    await donorPage.locator('input[type="file"]').setInputFiles(SAMPLE_MEAL_PNG);
    await donorPage.getByRole("button", { name: "Submit for review" }).click();
    await donorPage.waitForURL("**/donations/*");
    await expect(donorPage.getByText("Available", { exact: true }).first()).toBeVisible();

    // NGO sees it live on Dispatch (via SSE / refresh) and claims
    await expect(ngoPage.getByText("Chilled Herb Pasta Trays")).toBeVisible({ timeout: 5000 });
    const pastaCard = ngoPage.locator("div.rounded-xl", { hasText: "Chilled Herb Pasta Trays" }).first();
    await pastaCard.getByRole("button", { name: "Claim with ETA" }).click();
    await expect(pastaCard.getByRole("button", { name: /Assign volunteer/i })).toBeVisible();
    await pastaCard.getByRole("button", { name: /Assign volunteer/i }).click();

    // Volunteer sees task live, marks arrival, FAILS odour check -> Rejected at pickup
    await expect(volPage.getByText("Chilled Herb Pasta Trays")).toBeVisible({ timeout: 5000 });
    await volPage.getByRole("button", { name: /Mark arrival/i }).click();
    const odourRow = volPage.getByRole("group", { name: /Odour normal/i });
    await odourRow.getByRole("button", { name: "Fail" }).click();
    await volPage.getByPlaceholder(/Record observed condition/i).fill("Sour smell on opening tray");
    await volPage.getByRole("button", { name: /Reject food and block pickup/i }).click();
    await expect(volPage.getByText("Rejected at pickup").first()).toBeVisible();

    // --- Journey 2: Donor creates Listing #2 -> Pass inspection -> Pickup Code -> Delivery -> Metrics ---
    await donorPage.goto("/donate");
    await donorPage.getByLabel("Food name *").fill("Fresh Paneer Rice Bowls");
    await donorPage.locator('input[type="file"]').setInputFiles(SAMPLE_MEAL_PNG);
    await donorPage.getByRole("button", { name: "Submit for review" }).click();
    await donorPage.waitForURL("**/donations/*");

    await expect(ngoPage.getByText("Fresh Paneer Rice Bowls")).toBeVisible({ timeout: 5000 });
    const riceCard = ngoPage.locator("div.rounded-xl", { hasText: "Fresh Paneer Rice Bowls" }).first();
    await riceCard.getByRole("button", { name: "Claim with ETA" }).click();
    await riceCard.getByRole("button", { name: /Assign volunteer/i }).click();

    // Volunteer passes inspection
    await expect(volPage.getByText("Fresh Paneer Rice Bowls")).toBeVisible({ timeout: 5000 });
    await volPage.getByPlaceholder(/Record observed condition/i).fill("Sealed trays at 4.5C");
    await volPage.getByRole("button", { name: /Pass inspection/i }).click();
    await expect(volPage.getByText("Inspection passed").first()).toBeVisible();

    // Donor generates pickup code
    await expect(donorPage.getByRole("button", { name: /Generate pickup code/i })).toBeVisible({ timeout: 5000 });
    await donorPage.getByRole("button", { name: /Generate pickup code/i }).click();
    const codeText = (await donorPage.locator("div.tracking-widest").innerText()).trim();
    expect(codeText.length).toBe(6);

    // Volunteer verifies typed backup code
    await volPage.getByPlaceholder(/Enter 6-char backup code/i).fill(codeText);
    await volPage.getByRole("button", { name: /Confirm pickup/i }).click();
    await expect(volPage.getByText("Picked up").first()).toBeVisible();

    // NGO opens detail and confirms delivery
    await ngoPage.locator("div.rounded-xl", { hasText: "Fresh Paneer Rice Bowls" }).first().getByRole("link", { name: "Open" }).click();
    await ngoPage.waitForURL("**/donations/*");
    await ngoPage.getByRole("button", { name: /Confirm receipt/i }).click();
    await expect(ngoPage.getByText("Completed").first()).toBeVisible();

    // Check Reports page shows updated rescued weight (14.0 + 22.0 + 10.0 = 46.0 kg)
    await ngoPage.goto("/reports");
    await expect(ngoPage.getByText("46.0 kg")).toBeVisible();

    // Capture verification screenshots across desktop & mobile for inspection
    await donorPage.goto("/");
    await expect(donorPage.getByRole("heading", { name: "Operations overview" })).toBeVisible();
    await expect(donorPage.getByText("Fresh Paneer Rice Bowls")).toBeVisible();
    await donorPage.screenshot({ path: path.join("..", "qa_screenshots", "desktop_1280_top.png") });
    await donorPage.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await donorPage.screenshot({ path: path.join("..", "qa_screenshots", "desktop_1280_bottom.png") });
    await ngoPage.goto("/dispatch");
    await expect(ngoPage.getByRole("heading", { name: "NGO dispatch board" })).toBeVisible();
    await expect(ngoPage.getByText("Packaged Millet Crackers & Fruit Cups")).toBeVisible();
    await ngoPage.screenshot({ path: path.join("..", "qa_screenshots", "desktop_1440_full.png"), fullPage: true });
    await volPage.screenshot({ path: path.join("..", "qa_screenshots", "mobile_390_top.png") });

    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);

    await donorCtx.close();
    await ngoCtx.close();
    await volCtx.close();
  });
});
