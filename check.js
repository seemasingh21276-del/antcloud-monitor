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
    const preview = (await page.locator('body').innerText()).slice(0, 150).replace(/\s+/g, ' ');
    console.log(`[${categoryName}] Tab not found. Title: "${title}" | Page: "${preview}"`);
    return;
  }

  for (let i = 0; i < 2; i++) {
    const key = `${categoryName} - ${planNames[i]}`;
    if (alertedSet.has(key)) continue;

    try {
      const buttons = page.locator('button:has-text("GO PREMIUM"), button:has-text("PROCEED TO CHECKOUT"), button:has-text("BUY NOW")');
      const count = await buttons.count();
      if (count <= i) {
        console.log(`[${key}] Button not found (found ${count}).`);
        continue;
      }

      const btn = buttons.nth(i);
      if (await btn.isDisabled()) {
        console.log(`[${key}] Full (disabled).`);
        continue;
      }

      await btn.click({ timeout: 8000 });
      await page.waitForTimeout(2000);

      const currentUrl = page.url();
      const bodyText = await page.locator('body').innerText();
      const isFull = /slots are full|sold out|no slots/i.test(bodyText);

      if (!currentUrl.includes('/pricing') || !isFull) {
        console.log(`AVAILABLE: ${key}`);
        await sendTelegram(`🚨 ANTCLOUD SLOT AVAILABLE!\n\nPlan: ${key}\nLink: ${URL}`);
        alertedSet.add(key);
      } else {
        console.log(`[${key}] Full.`);
        // Close popup if one opened
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
      }
    } catch (err) {
      console.log(`[${key}] Error: ${err.message.split('\n')[0]}`);
    }
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });
  const page = await context.newPage();
  const alertedSet = new Set();

  for (let round = 1; round <= 3; round++) {
    console.log(`--- Check Round ${round} ---`);
    try {
      await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(3500);

      await checkCategory(page, 'Intro Plans', alertedSet);
      await checkCategory(page, 'Advanced Plans', alertedSet);
      await checkCategory(page, 'Night Plans', alertedSet);
    } catch (err) {
      console.log(`Round ${round} load error: ${err.message.split('\n')[0]}`);
    }

    if (round < 3) {
      await new Promise(r => setTimeout(r, 30000));
    }
  }

  await browser.close();
})();
