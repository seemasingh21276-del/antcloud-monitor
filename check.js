const { chromium } = require('playwright');

const URL = 'https://antcloud.co/pricing';

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-blink-features=AutomationControlled']
  });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });
  const page = await context.newPage();

  // Log any JSON API responses AntCloud fetches in the background
  page.on('response', async (res) => {
    const type = res.headers()['content-type'] || '';
    if (type.includes('application/json') && res.url().includes('antcloud')) {
      try {
        const text = await res.text();
        console.log(`API [${res.status()}] ${res.url()} -> ${text.slice(0, 300)}`);
      } catch {}
    }
  });

  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(5000);

  await browser.close();
})();
