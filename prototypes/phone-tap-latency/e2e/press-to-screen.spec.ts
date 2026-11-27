import { devices, expect, type Page, test } from "@playwright/test";

const phones = ["iPhone 15", "Pixel 7", "Galaxy S9+"].map((name) => {
  const { defaultBrowserType: _engine, ...descriptor } = devices[name] ?? {};
  return { name, descriptor };
});

test("a tap on each phone reaches the console in under 100 ms", async ({ browser }) => {
  const consolePage = await (await browser.newContext()).newPage();
  await consolePage.goto("/");
  const codeEl = consolePage.locator("#room-code");
  await expect(codeEl).toHaveText(/^[A-Z]{4}$/);
  const code = (await codeEl.textContent()) ?? "";

  const controllers: Page[] = [];
  for (const [index, phone] of phones.entries()) {
    const page = await (await browser.newContext(phone.descriptor)).newPage();
    await page.goto(`/controller?code=${code}`);
    await page.getByLabel("Your name").fill(`P${index + 1}`);
    await page.getByRole("button", { name: "Join" }).tap();
    await expect(page.locator("#status")).toHaveText(`Room ${code}`);
    await expect(page.locator("#join-form")).toBeHidden();
    controllers.push(page);
  }
  await expect(consolePage.locator(".player")).toHaveCount(phones.length);

  for (const page of controllers) {
    await page.getByRole("button", { name: "Button A" }).tap();
    await expect(page.locator("#lat-count")).toHaveText("1");
    const last = Number.parseFloat((await page.locator("#lat-last").textContent()) ?? "");
    expect(last).toBeLessThan(100);
    await expect(page.locator("#keepalive")).toHaveText("on");
    await expect(page.locator("#lat-network")).toHaveText(/ms$/);
  }
  await expect(consolePage.locator(".player .presses")).toHaveText(["1", "1", "1"]);
});
