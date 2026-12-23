const { chromium } = require('playwright');

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const URL = 'https://antcloud.co/pricing';

async function sendTelegram(message) {
  const api = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
  await fetch(api, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: CHAT_ID, text: message })
  });
}

async function checkCategory(page, categoryName, alertedSet) {
  const planNames = ['Premium (Plan 1)', 'Ultimate (Plan 2)'];

  try {
    const tab = page.getByText(categoryName, { exact: false }).first();
    await tab.click({ timeout: 8000 });
    await page.waitForTimeout(1500);
  } catch (err) {
    const title = await page.title();
    console.log(`[${categoryName}] Blocked or tab not found. Title: "${title}"`);
    return;
  }

  // Find all buttons or links that look like plan purchase buttons
  const buttons = page.locator('button, a').filter({ hasText: /go premium|get started|buy|subscribe|checkout|choose|select/i });
  const count = await buttons.count();

  if (count === 0) {
    // Print all visible button texts so we can see the exact label AntCloud uses
    const allBtns = await page.locator('button').allInnerTexts();
    console.log(`[${categoryName}] 0 matching buttons. All buttons on page:`, allBtns.map(t => t.trim()).filter(Boolean));
    return;
  }

  for (let i = 0; i < Math.min(2, count); i++) {
    const key = `${categoryName} - ${planNames[i]}`;
    if (alertedSet.has(key)) continue;

    try {
      const btn = buttons.nth(i);
      const btnText = (await btn.innerText()).trim();

      if (await btn.isDisabled()) {
        console.log(`[${key}] Full (disabled: "${btnText}").`);
        continue;
      }

      await btn.click({ timeout: 8000 });
      await page.waitForTimeout(2000);

      const currentUrl = page.url();
      const bodyText = await page.locator('body').innerText();
      const isFull = /slots are full|sold out|no slots/i.test(bodyText);

      if (!currentUrl.includes('/pricing') || !isFull) {
        console.log(`AVAILABLE: ${key} (clicked "${btnText}")`);
        await sendTelegram(`🚨 ANTCLOUD SLOT AVAILABLE!\n\nPlan: ${key}\nLink: ${URL}`);
        alertedSet.add(key);
      } else {
        console.log(`[${key}] Full (clicked "${btnText}").`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
      }
    } catch (err) {
      console.log(`[${key}] Error: ${err.message.split('\n')[0]}`);
    }
  }
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-blink-features=AutomationControlled']
  });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });
  const page = await context.newPage();
  const alertedSet = new Set();

  try {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(4000);

    await checkCategory(page, 'Intro Plans', alertedSet);
    await checkCategory(page, 'Advanced Plans', alertedSet);
    await checkCategory(page, 'Night Plans', alertedSet);
  } catch (err) {
    console.log(`Load error: ${err.message.split('\n')[0]}`);
  }

  await browser.close();
})();
