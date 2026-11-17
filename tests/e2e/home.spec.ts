import { expect, test } from "@playwright/test";

test("serves the Hindi placeholder page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("heading", { name: "जनसंपर्क" })).toBeVisible();
});
