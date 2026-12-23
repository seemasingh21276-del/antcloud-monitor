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

async function checkCategory(page, categoryName) {
  try {
    const tab = page.getByText(categoryName, { exact: false }).first();
    await tab.click({ timeout: 8000 });
    await page.waitForTimeout(2000);

    const bodyText = await page.locator('body').innerText();
    const unavailableMatch = bodyText.match(/(not available|slots are full|sold out|no slots)[^\n]*/i);

    if (unavailableMatch) {
      console.log(`[${categoryName}] Full -> Found text: "${unavailableMatch[0].trim()}"`);
    } else {
      console.log(`[${categoryName}] POTENTIALLY AVAILABLE (no "Not Available" text found).`);
      await sendTelegram(`🚨 ANTCLOUD SLOT AVAILABLE!\n\nCategory: ${categoryName}\nLink: ${URL}`);
    }
  } catch (err) {
    console.log(`[${categoryName}] Error: ${err.message.split('\n')[0]}`);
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

  try {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(4000);

    await checkCategory(page, 'Intro Plans');
    await checkCategory(page, 'Advanced Plans');
    await checkCategory(page, 'Night Plans');
  } catch (err) {
    console.log(`Load error: ${err.message.split('\n')[0]}`);
  }

  await browser.close();
})();
