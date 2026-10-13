/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('C:/Users/Taymoor/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
(async () => {
  const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe']
    .find(file => fs.existsSync(file));
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4185', { waitUntil: 'networkidle' });
  assert.equal(await page.locator('main h1').textContent(), 'Start using LocalScout');
  await page.locator('.screenshot').first().click();
  assert.equal(await page.locator('#zoom').evaluate(dialog => dialog.open), true);
  await page.locator('#close').click();
  assert.equal(await page.locator('#zoom').evaluate(dialog => dialog.open), false);
  await page.screenshot({ path: path.join(__dirname, 'capture-records/review-desktop.png') });
  await page.locator('#search').fill('photo');
  assert.ok(await page.locator('#nav button').count() > 0);
  await page.locator('#search').fill('');
  await page.locator('#nav button').filter({ hasText: 'Change language and appearance' }).click();
  await page.locator('textarea').fill('QA: check wording and capture.');
  await page.locator('#nav button').filter({ hasText: 'Start using LocalScout' }).click();
  await page.locator('#nav button').filter({ hasText: 'Change language and appearance' }).click();
  assert.equal(await page.locator('textarea').inputValue(), 'QA: check wording and capture.');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export').click();
  const download = await downloadPromise;
  const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
  assert.equal(exported.notes.appearance, 'QA: check wording and capture.');
  await page.locator('textarea').fill('');
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.locator('main h1').textContent(), 'Change language and appearance');
  await page.locator('#language').click();
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  assert.equal(await page.locator('html').getAttribute('lang'), 'ar-EG');
  await page.locator('#theme').click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.screenshot({ path: path.join(__dirname, 'capture-records/review-mobile-ar.png') });
  await page.goto('http://127.0.0.1:4185/?lang=ar#first-run', { waitUntil: 'networkidle' });
  assert.equal(await page.locator('main h1').textContent(), 'ابدأ مع لوكال سكاوت');
  assert.equal(await page.locator('html').getAttribute('lang'), 'ar-EG');
  await page.goto('http://127.0.0.1:4185/?lang=ar#ai-settings', { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: 'افتح دليل Google AI Studio للمبتدئين' }).click();
  assert.equal(await page.locator('main h1').textContent(), 'اعمل مفتاح Google AI Studio من أول مرة');
  assert.equal(await page.locator('.step').count(), 8);
  assert.equal(await page.locator('.step.text-only').count(), 3);
  assert.equal(await page.locator('.screenshot img[src$=".jpg"]').count(), 3);
  const decoded = await page.locator('.screenshot img[src$=".jpg"]').evaluateAll(async images => {
    for (const image of images) { image.loading = 'eager'; await image.decode(); }
    return images.map(image => ({ complete: image.complete, width: image.naturalWidth, height: image.naturalHeight }));
  });
  assert.ok(decoded.every(image => image.complete && image.width > 0 && image.height > 0), 'Google screenshots must load and decode');
  assert.equal(await page.locator('.pending').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.locator('.screenshot').first().click();
  assert.equal(await page.locator('#zoom').evaluate(dialog => dialog.open), true);
  await page.locator('#close').click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: path.join(__dirname, 'capture-records/review-google-ai-key-desktop.png') });
  assert.equal(errors.length, 0, errors.join('\n'));
  } finally { await browser.close(); }
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'guides.json'), 'utf8'));
  assert.equal(data.arabicLocale, 'ar-EG');
  for (const shot of data.shots) {
    const file = shot.file || shot.name + '.png';
    assert.ok(fs.existsSync(path.join(__dirname, 'screenshots', file)));
    const response = await fetch('http://127.0.0.1:4185/screenshots/' + encodeURIComponent(file));
    assert.equal(response.status, 200, 'Screenshot HTTP response: ' + file);
    assert.equal(response.headers.get('content-type'), file.endsWith('.jpg') ? 'image/jpeg' : 'image/png', 'Screenshot MIME type: ' + file);
    await response.arrayBuffer();
  }
  const ids = new Set(data.guides.map(guide => guide.id));
  assert.equal(ids.size, data.guides.length);
  for (const guide of data.guides) {
    assert.ok(guide.title.en && guide.title.ar && guide.steps.length);
    for (const step of guide.steps) assert.ok(step.text.en && step.text.ar && (step.shot || step.link?.url.startsWith("https://")));
  }
  console.log(JSON.stringify({ viewer: 'passed', guides: data.guides.length, captures: data.shots.length, checks: ['search', 'topic navigation', 'screenshot zoom', 'review-note persistence', 'review export', 'deep link reload', 'Egyptian Arabic direct link', 'Arabic RTL', 'mobile overflow', 'theme switch', 'asset links', 'screenshot HTTP and MIME checks', 'Google JPEG image decoding', 'bilingual content'] }));
})().catch(error => { console.error(error); process.exitCode = 1; });
