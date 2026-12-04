import { expect, test } from "@playwright/test";

test.describe("SiteLens End-to-End Browser Verification", () => {
  test("verifies live hero, horizontal dispatch strip, architectural sheets, modal, tabs, and OS&D toast on desktop", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Your site.");

    // Live initial CH-4B scenario loads (allow generous timeout for cold hybrid Gemini response)
    await expect(page.getByText("Critical Hold — Equipment Found on Wrong Floor")).toBeVisible({
      timeout: 25_000,
    });
    await expect(page.getByText("WRONG_LOCATION_CRITICAL", { exact: true })).toBeVisible();
    await expect(page.getByText("Spatial Mismatch — Hold Rigging Before Bolting")).toBeVisible();
    await expect(page.getByText("FOUND HERE")).toBeVisible();
    await expect(page.getByText("SPECIFIED SPOT")).toBeVisible();

    // Open crafted architectural sheet inspector dialog and close via Escape
    await page.getByRole("button", { name: "Inspect M-301 full drawing" }).click();
    await expect(page.getByText("Observed on Site — Sheet M-301")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Observed on Site — Sheet M-301")).toBeHidden();

    // Switch workflow tab to Gate slip and trigger live PO-4422 reconciliation via Dispatch Strip
    await page.getByRole("tab", { name: "Gate slip" }).click();
    await expect(page.getByText("Purchase order hint (optional)")).toBeVisible();
    await page.getByRole("button", { name: /Gate B slip PO-4422/i }).click();
    await expect(page.getByText("Gate Hold — Short Shipment Variance")).toBeVisible();
    await expect(page.getByText("SHORT_SHIPMENT_HOLD", { exact: true })).toBeVisible();
    await expect(page.getByText("LUG-KIT-400A", { exact: true })).toBeVisible();

    // Copy OS&D hold notice and assert toast confirmation appears
    await page.getByRole("button", { name: /Copy OS&D hold/i }).click();
    await expect(page.getByText("Copied OS&D hold notice to clipboard")).toBeVisible();

    // Open Project Registry dialog and switch to PO lines tab cleanly
    await page.getByRole("button", { name: "Registry", exact: true }).click();
    await page.getByRole("tab", { name: /PO lines/i }).click();
    await expect(page.getByText(/PO-4419/i).first()).toBeVisible();
    await page.keyboard.press("Escape");

    // Verify full-screen cockpit route loads cleanly
    await page.goto("/workbench");
    await expect(page.getByText("SiteLens Field Cockpit")).toBeVisible();
    await expect(page.getByText("WRONG_LOCATION_CRITICAL", { exact: true })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("renders cleanly at 390px mobile viewport without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByText("WRONG_LOCATION_CRITICAL", { exact: true })).toBeVisible();

    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth - document.documentElement.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
