/* Run against a local dev or production server. No data is submitted. */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const load = createRequire(import.meta.url);
const { chromium } = load(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.UI_BASE_URL || 'http://localhost:3000';
const output = process.env.UI_AUDIT_OUTPUT || '/tmp/edu4u-ui-audit';
// Keep campaign overlays out of tests for unrelated page interactions.
const dismissPromotions = () => localStorage.setItem('edu4u_promotion_dismissed_day', new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date()));
const widths = [320, 375, 390, 430, 768, 1024, 1440, 1920];

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    await page.context().addInitScript(dismissPromotions);
    const capture = async (file) => {
      await page.evaluate(async () => {
        await Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 3000))]);
        await Promise.all([...document.images].filter(image => {
          const rect = image.getBoundingClientRect();
          return rect.top < innerHeight && rect.bottom > 0 && rect.width > 0;
        }).map(image => Promise.race([image.decode().catch(() => {}), new Promise(resolve => setTimeout(resolve, 5000))])));
      });
      await page.screenshot({ path: file });
    };
    const results = [];
    const details = [];
    for (const type of ['university', 'course', 'scholarship']) {
      await page.goto(`${base}/explore/${type}`);
      const list = page.locator('[id$="_list"]');
      await list.locator('a').first().waitFor();
      details.push(await list.locator('a').first().getAttribute('href'));
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        const result = await page.evaluate(() => {
          const list = document.querySelector('[id$="_list"]');
          return {
            overflow: document.documentElement.scrollWidth > innerWidth,
            clippedTitles: [...list.querySelectorAll('.uni-name')].filter(e => e.scrollHeight > e.clientHeight + 1).length,
            nestedButtons: list.querySelectorAll('a button').length,
            logoFits: [...list.querySelectorAll('img')].every(e => getComputedStyle(e).objectFit === 'contain'),
          };
        });
        assert.deepEqual(result, { overflow: false, clippedTitles: 0, nestedButtons: 0, logoFits: true });
        results.push({ route: `/explore/${type}`, width, ...result });
        if ([375, 768, 1440].includes(width)) await capture(path.join(output, `${type}-${width}.png`));
      }
      await page.setViewportSize({ width: 390, height: 900 });
      const sort = page.locator('.explore-sort');
      await sort.locator('button').first().click();
      const sortResponse = page.waitForResponse(r => r.url().includes('/api/explore/') && r.url().includes('sort=2'));
      await sort.getByRole('option').nth(1).click();
      await sortResponse;
      assert.equal(await sort.locator('input[type=hidden]').inputValue(), '2');
      const input = page.locator('.explore-search-uni');
      const response = page.waitForResponse(r => r.url().includes('/api/explore/') && r.url().includes('zzzz'));
      await input.fill('zzzz-no-results-ui-audit');
      await response;
      await page.waitForFunction(() => !document.querySelector('[id$="_list"] a'));
      assert.equal(await list.locator('[role=status]').count(), 1);
      await input.fill('');
      await list.locator('a').first().waitFor();
      await page.locator('.explore-mobile-pill').first().click();
      await page.locator('.explore-mobile-panel input').first().check();
      await page.waitForFunction(() => document.querySelector('.explore-pill-count')?.textContent === '1');
      await page.locator('.explore-pill-reset').click();
      await page.waitForFunction(() => !document.querySelector('.explore-pill-count'));
    }
    const course = details.find(route => route.startsWith('/course-details/'));
    const application = course.replace('/course-details/', '/course-application/');
    for (const route of [...details, application]) {
      await page.goto(base + route);
      await page.locator('h1').waitFor();
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        assert.equal(await page.locator('h1').count(), 1);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        assert.equal(overflow, false);
        results.push({ route, width, overflow });
        if ([375, 768, 1440].includes(width)) await capture(path.join(output, `detail-${route.split('/')[1]}-${width}.png`));
      }
    }
    await page.setViewportSize({ width: 390, height: 900 });
    await page.getByLabel('Full Name', { exact: true }).fill('UI Test');
    await page.locator('[for=application-salutation]').click();
    await page.getByRole('option', { name: 'Mr', exact: true }).click();
    assert.equal(await page.locator('input[name=salutation]').inputValue(), 'Mr');
    await page.locator('#is_same_addr').check();
    assert.equal(await page.locator('[name=m_addr]').count(), 0);
    await page.locator('#is_same_addr').uncheck();
    assert.equal(await page.locator('[name=m_addr]').count(), 1);
    await page.locator('#course_application_form button[type=submit]').click();
    assert.ok(await page.locator('#course_application_form input:invalid').count());
    await page.goto(base);
    const popup = page.locator('.home-popup-close');
    if (await popup.isVisible()) await popup.click();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const result = await page.evaluate(() => {
        const viewport = document.querySelector('.hero-banner__viewport').getBoundingClientRect();
        const content = document.querySelector('.hero-banner__content').getBoundingClientRect();
        return { overflow: document.documentElement.scrollWidth > innerWidth, bannerCopyFits: content.top >= viewport.top - 1 && content.bottom <= viewport.bottom + 1 };
      });
      assert.equal(result.overflow, false);
      assert.equal(result.bannerCopyFits, true);
      results.push({ route: '/', width, ...result });
      if ([375, 768, 1440].includes(width)) await capture(path.join(output, `home-${width}.png`));
    }
    const cta = page.locator('.pathway-cta button');
    await cta.scrollIntoViewIfNeeded();
    await cta.focus();
    await page.keyboard.press('Enter');
    await page.locator('#pathway_modal.show').waitFor();
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
    console.log(`${results.length} responsive checks passed; search/filter/reset, application controls, and keyboard CTA passed.`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
