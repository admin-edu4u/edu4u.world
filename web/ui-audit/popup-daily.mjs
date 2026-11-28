import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const load = createRequire(import.meta.url);
const { chromium } = load(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.UI_BASE_URL || 'http://localhost:3001';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const route of ['/explore/course', '/university/apu', '/visit-campus', '/']) {
    const context = await browser.newContext({ timezoneId: 'Asia/Kuala_Lumpur' });
    const page = await context.newPage();
    await page.goto(base + route);
    await page.locator('.home-popup-close').waitFor();
    assert.equal(await page.locator('.home-popup-overlay').count(), 1);
    await page.locator('.home-popup-close').click();
    await page.locator('.home-popup-overlay').waitFor({ state: 'hidden' });
    await page.reload();
    await page.locator('.edu-site').waitFor();
    assert.equal(await page.locator('.home-popup-overlay').count(), 0);
    const tab = await context.newPage();
    await tab.goto(`${base}/explore/scholarship`);
    await tab.locator('.edu-site').waitFor();
    assert.equal(await tab.locator('.home-popup-overlay').count(), 0);
    await context.close();
    console.log('PASS first entry, dismissal, reload and new tab:', route);
  }
  const context = await browser.newContext({ timezoneId: 'Asia/Kuala_Lumpur' });
  const page = await context.newPage();
  await page.clock.install({ time: new Date('2026-11-20T15:55:00Z') });
  await page.goto(`${base}/explore/university`);
  await page.locator('.home-popup-close').waitFor();
  const other = await context.newPage();
  await other.clock.install({ time: new Date('2026-11-20T15:55:00Z') });
  await other.goto(`${base}/visit-campus`);
  await other.locator('.home-popup-close').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.home-popup-overlay').waitFor({ state: 'hidden' });
  await other.locator('.home-popup-overlay').waitFor({ state: 'hidden' });
  // Dismissal is stored in the site-wide cookie as a fallback too.
  assert.ok((await context.cookies()).some(cookie => cookie.name === 'edu4u_promotion_dismissed_day'));
  await page.clock.setSystemTime(new Date('2026-11-20T16:05:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.locator('.home-popup-close').waitFor();
  await page.locator('.home-popup-close').click();
  await page.locator('.home-popup-overlay').waitFor({ state: 'hidden' });
  await context.close();
  console.log('PASS Escape, cross-tab dismissal, and next-day reset at Malaysia midnight');
  const fallbackContext = await browser.newContext();
  await fallbackContext.addInitScript(() => {
    const read = Storage.prototype.getItem;
    const write = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key) {
      if (key === 'edu4u_promotion_dismissed_day') throw new DOMException('Blocked', 'SecurityError');
      return read.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (key === 'edu4u_promotion_dismissed_day') throw new DOMException('Blocked', 'SecurityError');
      return write.call(this, key, value);
    };
  });
  const fallbackPage = await fallbackContext.newPage();
  await fallbackPage.goto(`${base}/explore/course`);
  await fallbackPage.locator('.home-popup-close').click();
  await fallbackPage.locator('.home-popup-overlay').waitFor({ state: 'hidden' });
  await fallbackPage.reload();
  await fallbackPage.locator('.edu-site').waitFor();
  assert.equal(await fallbackPage.locator('.home-popup-overlay').count(), 0);
  await fallbackContext.close();
  console.log('PASS persistent cookie fallback when localStorage is blocked');
} finally {
  await browser.close();
}
