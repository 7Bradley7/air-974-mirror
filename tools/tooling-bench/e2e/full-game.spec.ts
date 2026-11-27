import { test, expect, devices, type Page } from '@playwright/test';

// One console (desktop) + three phones (emulated) in a single test, each in its own browser context.
const phones = [
  { name: 'Alice', device: devices['iPhone 15'] },
  { name: 'Bob', device: devices['Pixel 7'] },
  { name: 'Chloe', device: devices['Galaxy S9+'] },
];

test('a console and three phones play a round', async ({ browser }) => {
  const consoleCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const screen = await consoleCtx.newPage();
  await screen.goto('/console');
  const code = screen.getByTestId('code');
  await expect(code).toHaveText(/^[A-Z0-9]{4,6}$/);
  const roomCode = (await code.textContent())!;

  const controllers: Page[] = [];
  for (const { name, device } of phones) {
    const ctx = await browser.newContext({ ...device });
    const phone = await ctx.newPage();
    await phone.goto('/controller');
    await phone.getByLabel('Code').fill(roomCode);
    await phone.getByLabel('Name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).tap();
    await expect(phone.getByTestId('status')).toHaveText('Connected');
    controllers.push(phone);
  }
  await expect(screen.getByTestId('count')).toHaveText('3');

  for (const [i, phone] of controllers.entries()) {
    await phone.getByTestId('btn-a').tap();
    await expect(screen.getByTestId('log')).toContainText(`${phones[i].name} pressed A`);
    await expect(phone.getByTestId('status')).toHaveText('Vibrated');
  }
});
