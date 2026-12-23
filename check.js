const { chromium } = require('playwright');

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const SESSION_RAW = process.env.ANTCLOUD_SESSION;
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
  const planNames = ['Premium (Plan 1)', 'Ultimate (Plan 2)'];

  try {
    await page.getByText(categoryName, { exact: false }).first().click({ timeout: 8000 });
    await page.waitForTimeout(1500);
  } catch {
    console.log(`[${categoryName}] Tab not found.`);
    return;
  }

  const bodyText = await page.locator('body').innerText();
  if (/not available|slots are full|sold out|no slots/i.test(bodyText)) {
    console.log(`[${categoryName}] Full (status bar says Not Available / Full).`);
    return;
  }

  const buttons = page.locator('button:has-text("GO PREMIUM"), button:has-text("PROCEED TO CHECKOUT")');
  const count = await buttons.count();

  if (count === 0) {
  const allBtns = await page.locator('button').allInnerTexts();
  console.log(`[${categoryName}] Buttons found:`, allBtns.map(t => t.trim()).filter(Boolean));
  return;
  }
  

  for (let i = 0; i < Math.min(2, count); i++) {
    const key = `${categoryName} - ${planNames[i]}`;
    try {
      const btn = buttons.nth(i);
      if (await btn.isDisabled()) {
        console.log(`[${key}] Full (button disabled).`);
        continue;
      }

      await btn.click({ timeout: 6000 });
      await page.waitForTimeout(1500);

      const currentUrl = page.url();
      const afterText = await page.locator('body').innerText();
      const isFull = /slots are full|not available|sold out|no slots/i.test(afterText);

      if (!currentUrl.includes('/pricing') || !isFull) {
        console.log(`AVAILABLE: ${key}`);
        await sendTelegram(`🚨 ANTCLOUD SLOT AVAILABLE!\n\nPlan: ${key}\nLink: ${URL}`);
        if (!currentUrl.includes('/pricing')) {
          await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await page.waitForTimeout(2500);
          await page.getByText(categoryName, { exact: false }).first().click();
          await page.waitForTimeout(1500);
        }
      } else {
        console.log(`[${key}] Full.`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(400);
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

  if (SESSION_RAW) {
    try {
      const session = JSON.parse(SESSION_RAW);

      if (session.cookies) {
        const cookieList = session.cookies.split('; ').filter(Boolean).map(pair => {
          const idx = pair.indexOf('=');
          return {
            name: pair.slice(0, idx),
            value: pair.slice(idx + 1),
            url: 'https://antcloud.co'
          };
        });
        if (cookieList.length > 0) await context.addCookies(cookieList);
      }

      if (session.storage) {
        await context.addInitScript((storageData) => {
          for (const [k, v] of Object.entries(storageData)) {
            window.localStorage.setItem(k, v);
          }
        }, session.storage);
      }
    } catch (err) {
      console.log('Session parse error:', err.message);
    }
  }

  const page = await context.newPage();

  try {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3500);

    const loggedIn = await page.locator('button:has-text("Dashboard"), a:has-text("Dashboard")').count() > 0;
    console.log('Logged in status:', loggedIn);

    await checkCategory(page, 'Intro Plans');
    await checkCategory(page, 'Advanced Plans');
    await checkCategory(page, 'Night Plans');
  } catch (err) {
    console.log(`Error: ${err.message.split('\n')[0]}`);
  }

  await browser.close();
})();
