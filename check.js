const { chromium } = require('patchright');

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

async function checkPlansOnCurrentTab(page, label, plans) {
  for (const plan of plans) {
    const key = `${label} - ${plan}`;
    try {
      await page.waitForTimeout(2000);

      const goBtn = page.getByText(new RegExp(`^GO ${plan}$`, 'i')).locator('visible=true').first();
      if (await goBtn.count() > 0) {
        await goBtn.scrollIntoViewIfNeeded();
        await goBtn.click({ timeout: 8000 });
        await page.waitForTimeout(3000);
      } else {
        const cardTitle = page.getByText(new RegExp(`^${plan}$`, 'i')).locator('visible=true').first();
        if (await cardTitle.count() === 0) {
          console.log(`[${key}] Plan card not found.`);
          continue;
        }
        await cardTitle.scrollIntoViewIfNeeded();
        await cardTitle.click({ timeout: 8000 });
        await page.waitForTimeout(3000);
      }

      const checkoutBtn = page.getByText(/PROCEED TO CHECKOUT/i).locator('visible=true').first();
      if (await checkoutBtn.count() > 0) {
        await checkoutBtn.scrollIntoViewIfNeeded();
        await checkoutBtn.click({ timeout: 8000 });
        await page.waitForTimeout(3000);
      }

      const currentUrl = page.url();
      const afterText = await page.locator('body').innerText();
      const isFull = /slots are full|not available|sold out|no slots/i.test(afterText);
      const isCheckoutPage = !currentUrl.includes('/pricing') || /confirm|pay now|razorpay|qr code|upi/i.test(afterText);

      if (isCheckoutPage) {
        console.log(`AVAILABLE: ${key}`);
        await sendTelegram(`🚨 ANTCLOUD SLOT AVAILABLE!\n\nPlan: ${key}\nLink: ${currentUrl || URL}`);
        if (!currentUrl.includes('/pricing')) {
          await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await page.waitForTimeout(6000);
        }
      } else if (isFull) {
        console.log(`[${key}] Full.`);
        const gotIt = page.getByText('GOT IT', { exact: false }).locator('visible=true').first();
        if (await gotIt.count() > 0) await gotIt.click();
        else await page.keyboard.press('Escape');
      } else {
        console.log(`[${key}] No popup/redirect. Buttons seen:`, await page.locator('button:visible').allInnerTexts());
      }

      await page.waitForTimeout(2000);
    } catch (err) {
      console.log(`[${key}] Error: ${err.message.split('\n')[0]}`);
      await page.waitForTimeout(2000);
    }
  }
}

async function openTab(page, tabName, waitMs) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1000);
  const tab = page.getByText(tabName, { exact: false }).locator('visible=true').first();
  await tab.scrollIntoViewIfNeeded();
  await tab.click({ timeout: 10000 });
  await page.waitForTimeout(waitMs);
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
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
    await page.waitForTimeout(8000);

    const loggedIn = await page.locator('button:has-text("Dashboard"), a:has-text("Dashboard")').count() > 0;
    console.log('Logged in status:', loggedIn);

    await openTab(page, 'Intro Plans', 4000);
    await checkPlansOnCurrentTab(page, 'Intro Plans', ['PREMIUM', 'ULTIMATE']);

    await openTab(page, 'Advanced Plans', 4000);
    await checkPlansOnCurrentTab(page, 'Advanced Plans', ['PREMIUM']);

    await openTab(page, 'Night Plans', 6000);
    await checkPlansOnCurrentTab(page, 'Night Plans', ['PREMIUM']);
  } catch (err) {
    console.log(`Error: ${err.message.split('\n')[0]}`);
  }

  await browser.close();
})();
