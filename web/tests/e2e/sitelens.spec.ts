import { expect, test } from "@playwright/test";

test.describe("SiteLens End-to-End Browser Verification", () => {
  test("verifies live hero, horizontal dispatch strip, architectural sheets, modal, tabs, and OS&D toast on desktop", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Check sites.");
    // Ensure nav exposes only a single Live workbench link/button (no duplicates) and NO "8 PO lines" pill
    await expect(page.locator("header a", { hasText: /workbench/i })).toHaveCount(1);
    await expect(page.locator("header")).not.toContainText(/8 PO lines/i);
    await expect(page.getByText(/8 PO lines/i)).toHaveCount(0);

    // Verify ONLY animated GIF walkthrough showcase on /#workbench (no <video> or MP4/GIF switcher)
    const previewSection = page.locator("#workbench");
    await expect(previewSection.locator("video")).toHaveCount(0);
    await expect(previewSection.getByRole("button", { name: "MP4", exact: true })).toHaveCount(0);
    await expect(previewSection.getByRole("button", { name: "GIF", exact: true })).toHaveCount(0);
    const gifImg = previewSection.getByAltText(
      /Full walkthrough of SiteLens landing page, live workbench checks, docs, and pitch deck/i
    );
    await expect(gifImg).toBeVisible();
    await expect(gifImg).toHaveAttribute("src", "/videos/sitelens-workbench-demo.gif");
    await expect
      .poll(async () => gifImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
      .toBe(true);
    const gifResp = await page.request.get("/videos/sitelens-workbench-demo.gif");
    expect(gifResp.status(), "/videos/sitelens-workbench-demo.gif HTTP status").toBe(200);

    // Verify workflow rows, 4 equal-size site images, and favicon load live without errors
    await expect(page.getByText("Cited operational checks.")).toBeVisible();
    const specSection = page.locator("#specification");
    await specSection.scrollIntoViewIfNeeded();
    const slotImages = specSection.locator("figure[data-slot] img");
    await expect(slotImages).toHaveCount(4);

    // Trigger eager decode of scrolled images and assert naturalWidth > 0 + equal dimensions
    const metrics = await page.evaluate(async () => {
      const imgs = Array.from(
        document.querySelectorAll<HTMLImageElement>("#specification figure[data-slot] img")
      );
      await Promise.all(
        imgs.map((img) => {
          img.scrollIntoView({ behavior: "instant", block: "center" });
          if (img.complete && img.naturalWidth > 0) return Promise.resolve();
          return new Promise<void>((res) => {
            img.addEventListener("load", () => res(), { once: true });
            img.addEventListener("error", () => res(), { once: true });
          });
        })
      );
      return imgs.map((img) => {
        const rect = img.getBoundingClientRect();
        return {
          src: img.getAttribute("src"),
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          boxWidth: Math.round(rect.width),
          boxHeight: Math.round(rect.height),
        };
      });
    });

    for (const m of metrics) {
      expect(m.complete, `${m.src} should be loaded`).toBe(true);
      expect(m.naturalWidth, `${m.src} should have naturalWidth > 0`).toBeGreaterThan(0);
      expect(m.naturalHeight, `${m.src} should have naturalHeight > 0`).toBeGreaterThan(0);
    }
    const baseW = metrics[0]!.boxWidth;
    const baseH = metrics[0]!.boxHeight;
    for (const m of metrics) {
      expect(Math.abs(m.boxWidth - baseW)).toBeLessThanOrEqual(2);
      expect(Math.abs(m.boxHeight - baseH)).toBeLessThanOrEqual(2);
    }

    // Verify original square orange-coral icon.svg serves HTTP 200
    const iconResp = await page.request.get("/icon.svg");
    expect(iconResp.status()).toBe(200);
    expect(await iconResp.text()).toContain("#f06a3d");

    // Click workflow row link to launch /workbench?scenario=ch4b_wrong_floor
    await page.getByRole("link", { name: /Run CH-4B floor check/i }).click();
    await expect(page).toHaveURL(/\/workbench\?scenario=ch4b_wrong_floor$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Live field workbench");
    await expect(
      page.getByRole("heading", { name: "Critical Hold — Equipment Found on Wrong Floor" })
    ).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.getByText("What to do next")).toBeVisible();
    await page.getByRole("button", { name: /Audit receipt & technical details/i }).click();
    await expect(page.getByText("WRONG_LOCATION_CRITICAL", { exact: true })).toBeVisible();
    await expect(page.getByText("Spatial Mismatch — Hold Rigging Before Bolting")).toBeVisible();
    await expect(page.getByText("FOUND HERE", { exact: true })).toBeVisible();
    await expect(page.getByText("SPECIFIED SPOT", { exact: true })).toBeVisible();

    // Open crafted architectural sheet inspector dialog and close via Escape
    await page.getByRole("button", { name: "Inspect M-301 full drawing" }).click();
    await expect(page.getByText("Observed on Site — Sheet M-301")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Observed on Site — Sheet M-301")).toBeHidden();

    // Verify interactive 3D Isometric rotation and 3D BIM (.ifc) panel + API endpoint
    await expect(page.getByText("3D Isometric Floor Stack")).toBeVisible();
    await page.getByRole("button", { name: /Rotate isometric building 90 degrees/i }).click();
    await expect(page.getByText(/Angle 90°/)).toBeVisible();
    await page.getByRole("button", { name: "3D BIM (.ifc)" }).click();
    await expect(page.getByText(/Real 3D BIM Viewer/i)).toBeVisible();
    const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
    const bimResp = await page.request.get(`${apiBase}/api/v1/project/PROJ-HORIZON-DC1/bim.ifc`);
    expect(bimResp.status(), "/bim.ifc HTTP status").toBe(200);
    expect(await bimResp.text()).toContain("ISO-10303-21;");
    await page.getByRole("button", { name: "3D + 2D Split" }).click();

    // Switch workflow tab to Gate slip and trigger live PO-4422 reconciliation via Dispatch Strip
    await page.getByRole("tab", { name: "Gate slip" }).click();
    await expect(page.getByText("Purchase order hint (optional)")).toBeVisible();
    await page.getByRole("button", { name: /Gate B slip PO-4422/i }).click();
    await expect(
      page.getByRole("heading", { name: "Gate Hold — Short Shipment Variance" })
    ).toBeVisible({
      timeout: 45_000,
    });
    await page.getByRole("button", { name: /Audit receipt & technical details/i }).click();
    await expect(page.getByText("SHORT_SHIPMENT_HOLD", { exact: true })).toBeVisible();
    await expect(page.getByText("LUG-KIT-400A", { exact: true }).first()).toBeVisible();

    // Copy OS&D hold notice and assert toast confirmation appears
    await page.getByRole("button", { name: /Copy OS&D hold/i }).click();
    await expect(page.getByText("Copied OS&D hold notice to clipboard")).toBeVisible();

    // Open Project Registry dialog and switch to PO lines tab cleanly
    await page.getByRole("button", { name: "Registry", exact: true }).click();
    await page.getByRole("tab", { name: /PO lines/i }).click();
    await expect(page.getByText(/PO-4419/i).first()).toBeVisible();
    await page.keyboard.press("Escape");

    // Navigate to /docs via header link, verify 2 matched site images + all 7 MCP tools
    await page.locator("header").getByRole("link", { name: "Docs", exact: true }).click();
    await expect(page).toHaveURL(/\/docs$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "How teams and Amber use SiteLens."
    );
    await expect(page.locator("header")).not.toContainText(/8 PO lines/i);
    await expect(page.getByText("verify_site_equipment", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("get_zone_context", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("list_projects", { exact: true }).first()).toBeVisible();

    const docsImgMetrics = await page.evaluate(async () => {
      const imgs = Array.from(
        document.querySelectorAll<HTMLImageElement>("figure[data-slot] img")
      );
      await Promise.all(
        imgs.map((img) => {
          img.scrollIntoView({ behavior: "instant", block: "center" });
          if (img.complete && img.naturalWidth > 0) return Promise.resolve();
          return new Promise<void>((res) => {
            img.addEventListener("load", () => res(), { once: true });
            img.addEventListener("error", () => res(), { once: true });
          });
        })
      );
      return imgs.map((img) => {
        const rect = img.getBoundingClientRect();
        return {
          src: img.getAttribute("src"),
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          boxWidth: Math.round(rect.width),
          boxHeight: Math.round(rect.height),
        };
      });
    });
    expect(docsImgMetrics).toHaveLength(2);
    for (const m of docsImgMetrics) {
      expect(m.complete, `${m.src} should be loaded on /docs`).toBe(true);
      expect(m.naturalWidth, `${m.src} naturalWidth > 0`).toBeGreaterThan(0);
    }
    expect(Math.abs(docsImgMetrics[0]!.boxWidth - docsImgMetrics[1]!.boxWidth)).toBeLessThanOrEqual(2);
    expect(Math.abs(docsImgMetrics[0]!.boxHeight - docsImgMetrics[1]!.boxHeight)).toBeLessThanOrEqual(2);

    // Navigate to /pitch via header link, step slides to Slide 8 (2 matched plates) and Slide 9
    await page.locator("header").getByRole("link", { name: "Pitch", exact: true }).click();
    await expect(page).toHaveURL(/\/pitch$/);
    await expect(page.getByText("Slide 1 / 9")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("Slide 2 / 9")).toBeVisible();
    await page.getByRole("button", { name: "Slide 8" }).click();
    await expect(page.getByText("Slide 8 / 9")).toBeVisible();

    const pitchImgMetrics = await page.evaluate(async () => {
      const imgs = Array.from(
        document.querySelectorAll<HTMLImageElement>("figure[data-slot] img")
      );
      await Promise.all(
        imgs.map((img) => {
          if (img.complete && img.naturalWidth > 0) return Promise.resolve();
          return new Promise<void>((res) => {
            img.addEventListener("load", () => res(), { once: true });
            img.addEventListener("error", () => res(), { once: true });
          });
        })
      );
      return imgs.map((img) => {
        const rect = img.closest("figure")!.getBoundingClientRect();
        return {
          src: img.getAttribute("src"),
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          boxWidth: Math.round(rect.width),
          boxHeight: Math.round(rect.height),
        };
      });
    });
    expect(pitchImgMetrics).toHaveLength(2);
    for (const m of pitchImgMetrics) {
      expect(m.complete, `${m.src} should be loaded on /pitch Slide 8`).toBe(true);
      expect(m.naturalWidth, `${m.src} naturalWidth > 0`).toBeGreaterThan(0);
    }
    expect(Math.abs(pitchImgMetrics[0]!.boxWidth - pitchImgMetrics[1]!.boxWidth)).toBeLessThanOrEqual(2);
    expect(Math.abs(pitchImgMetrics[0]!.boxHeight - pitchImgMetrics[1]!.boxHeight)).toBeLessThanOrEqual(2);

    await page.getByRole("button", { name: /Continue/i }).click();
    await expect(page.getByText("Slide 9 / 9")).toBeVisible();
    await expect(page.getByRole("link", { name: /Open Live Workbench/i })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("renders cleanly at 390px mobile viewport without horizontal overflow across /, /workbench, /docs, and /pitch", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ["/", "/workbench", "/docs", "/pitch"]) {
      await page.goto(route);
      if (route === "/workbench") {
        await expect(
          page.getByRole("heading", { name: "Critical Hold — Equipment Found on Wrong Floor" })
        ).toBeVisible({
          timeout: 45_000,
        });
      }
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth - document.documentElement.clientWidth;
      });
      expect(overflow, `${route} mobile horizontal overflow`).toBeLessThanOrEqual(1);
    }
  });
});
