const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const logs = [];
  page.on('console', msg => logs.push({ type: msg.type(), text: msg.text() }));
  page.on('pageerror', err => logs.push({ type: 'pageerror', text: err.message }));
  await page.goto('http://localhost:8082', { waitUntil: 'networkidle', timeout: 60000 });
  console.log('URL', page.url());
  console.log('TITLE', await page.title());
  console.log('BODY', (await page.locator('body').innerText({ timeout: 10000 })).slice(0, 1000));
  console.log('LOGS', JSON.stringify(logs.slice(-20), null, 2));
  await page.screenshot({ path: 'web-home-chrome.png', fullPage: true });
  await browser.close();
})();
