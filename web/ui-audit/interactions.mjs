// Read-only browser checks for university, filter, course and campus-visit repairs.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const load = createRequire(import.meta.url);
const { chromium } = load(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.UI_BASE_URL || 'http://localhost:3001';
// Keep campaign overlays out of tests for unrelated page interactions.
const dismissPromotions = () => localStorage.setItem('edu4u_promotion_dismissed_day', new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date()));
const widths = [320, 375, 390, 430, 768, 1024, 1440, 1920];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.context().addInitScript(dismissPromotions);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/university/apu`);
  const gallery = page.locator('.university-gallery');
  const thumbs = gallery.locator('.university-gallery-thumb');
  await thumbs.first().waitFor();
  assert.ok(await thumbs.count() > 2);
  await thumbs.nth(2).click();
  await page.waitForFunction(() => document.querySelector('.university-gallery-thumb:nth-child(3)').getAttribute('aria-pressed') === 'true');
  await gallery.locator('.university-gallery-slide').nth(2).click();
  assert.equal(await gallery.locator('dialog').evaluate(dialog => dialog.open), true);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.university-gallery-thumb:nth-child(4)').getAttribute('aria-pressed') === 'true');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.university-gallery-dialog').open);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1000 });
    await thumbs.last().click();
    await gallery.locator('.university-gallery-stage .university-gallery-next').click();
    await page.waitForFunction(() => document.querySelector('.university-gallery-thumb').getAttribute('aria-pressed') === 'true');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  const course = page.locator('a[href^="/course-details/"]').first();
  const title = await course.locator('.uni-name-1').innerText();
  await course.click();
  await page.waitForURL('**/course-details/**');
  assert.equal(await page.locator('main h1').innerText(), title);
  assert.equal(await page.locator('dialog[open]').count(), 0);

  for (const type of ['university', 'course', 'scholarship']) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`${base}/explore/${type}`);
    for (const body of await page.locator('.explore-filter-outer .accordion-body').all()) {
      const labels = (await body.locator('label').allTextContents()).map(label => label.trim().normalize('NFKC').replace(/\s+/g, ' ').toLowerCase());
      assert.equal(new Set(labels).size, labels.length, `${type}: duplicate filter label`);
    }
    await page.setViewportSize({ width: 390, height: 1000 });
    await page.locator('.explore-mobile-pill').first().click();
    if (type !== 'scholarship') {
      const response = page.waitForResponse(result => result.url().includes('/api/explore/') && result.url().includes('study_field'));
      await page.locator('.explore-mobile-panel').getByLabel('Built Environment', { exact: true }).check();
      const url = new URL((await response).url());
      assert.ok(url.searchParams.getAll('study_field[]').length >= 2);
      assert.equal(await page.locator('.explore-pill-count').innerText(), '1');
      await page.locator('.explore-pill-reset').click();
    }
  }
  for (const route of ['course-details/273', 'visit-campus']) {
    await page.goto(`${base}/${route}`);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.evaluate(() => scrollTo(0, 300));
      await page.waitForFunction(() => scrollY > 0);
      assert.equal(await page.evaluate(() => document.body.scrollTop), 0);
    }
    if (route === 'course-details/273') {
      assert.match(await page.locator('.course-facts').innerText(), /1\.5/);
      assert.match(await page.locator('.course-facts').innerText(), /March/);
      assert.match(await page.locator('.course-level').innerText(), /Certificate/);
    } else {
      await page.getByLabel('Full Name', { exact: true }).fill('UI Test');
      await page.getByRole('button', { name: 'More visitors', exact: true }).click();
      assert.equal(await page.locator('[name=pax]').inputValue(), '2');
      await page.locator('#visit_campus_form button[type=submit]').click();
      assert.ok(await page.locator('#visit_campus_form input:invalid').count());
    }
  }
  const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await touchContext.addInitScript(dismissPromotions);
  const touchPage = await touchContext.newPage();
  await touchPage.goto(`${base}/university/apu`);
  await touchPage.locator('.university-gallery-track').waitFor();
  const cdp = await touchContext.newCDPSession(touchPage);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 330, y: 200 }] });
  for (let x = 310; x >= 70; x -= 30) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: 200 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touchPage.waitForFunction(() => document.querySelector('.university-gallery-thumb:nth-child(2)').getAttribute('aria-pressed') === 'true');
  await touchContext.close();
  assert.deepEqual(errors, []);
  console.log('PASS gallery, native touch swipe, full-page course navigation, unique/grouped filters, course metadata, Visit Campus controls and document scrolling across eight widths.');
} finally {
  await browser.close();
}
