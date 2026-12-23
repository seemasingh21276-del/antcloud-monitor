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

async function checkCategory(page, categoryName, setupAction, alertedSet) {
  const planNames = ['Premium (Plan 1)', 'Ultimate (Plan 2)'];

  for (let i = 0; i < 2; i++) {
    const key = `${categoryName} - ${planNames[i]}`;
    if (alertedSet.has(key)) continue;

    try {
      await page.goto(URL, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(2000);

      await setupAction(page);
      await page.waitForTimeout(1500);

      const buttons = page.locator('button:has-text("GO PREMIUM"), button:has-text("SIGN IN"), button:has-text("PROCEED TO CHECKOUT")');
      const count = await buttons.count();
      if (count <= i) {
        console.log(`[${key}] Button not found.`);
        continue;
      }

      await buttons.nth(i).click();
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
      }
    } catch (err) {
      console.log(`[${key}] Error: ${err.message}`);
    }
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const alertedSet = new Set();

  for (let round = 1; round <= 4; round++) {
    console.log(`--- Check Round ${round} ---`);

    await checkCategory(page, 'Intro Plans', async (p) => {
      await p.getByText('Intro Plans', { exact: false }).first().click();
    }, alertedSet);

    await checkCategory(page, 'Advanced Plans', async (p) => {
      await p.getByText('Advanced Plans', { exact: false }).first().click();
    }, alertedSet);

    await checkCategory(page, 'Night Plans', async (p) => {
      await p.getByText('Night Plans', { exact: false }).first().click();
    }, alertedSet);

    if (round < 4) {
      await new Promise(r => setTimeout(r, 45000));
    }
  }

  await browser.close();
})();
