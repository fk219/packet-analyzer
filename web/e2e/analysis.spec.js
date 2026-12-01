import { expect, test } from "@playwright/test";

test("uploads a capture, parses it in the worker, and shows the analysis", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { name: /the wire, in plain sight/i })).toBeVisible();

  await page.setInputFiles('input[type="file"]', "../api/test/fixtures/demo.pcap");
  await page.getByTestId("analyze-file").click();
  await expect(page.getByTestId("job-progress")).toBeVisible();
  await expect(page.getByText("demo.pcap").first()).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(/22 packets/i).first()).toBeVisible();
  await expect(page.getByText(/YouTube|Netflix|TikTok/i).first()).toBeVisible();

  await page.getByRole("link", { name: /^History$/ }).click();
  await expect(page.getByRole("heading", { name: /every capture/i })).toBeVisible();
  await expect(page.getByText("demo.pcap").first()).toBeVisible();

  expect(pageErrors).toEqual([]);
});
