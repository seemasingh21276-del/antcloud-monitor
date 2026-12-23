const { chromium } = require('patchright');

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const SESSION_RAW = process.env.ANTCLOUD_SESSION;
const URL = 'https://antcloud.co/pricing';

const RUN_DURATION_MS = 65 * 60 * 1000; // 65 mins = 5-min overlap, zero gap
const ALERT_COOLDOWN_MS = 5 * 60 * 1000; // Wait 5 mins before re-alerting
const lastAlert = {};

async function sendTelegram(message) {
  const api = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
  await fetch(api, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: CHAT_ID, text: message })
  });
}

async function checkIntroPlan(page, plan, shouldReload) {
  const key = `Intro Plans - ${plan}`;
  try {
    if (shouldReload) {
      await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    }
    await page.waitForTimeout(10000); // 10-second wait per plan

    const introTab = page.getByText('Intro Plans', { exact: false }).locator('visible=true').first();
    if (await introTab.count() > 0) {
      await introTab.scrollIntoViewIfNeeded();
      await introTab.click({ timeout: 10000 });
      await page.waitForTimeout(3000);
    }

    const goBtn = page.getByText(new RegExp(`^GO ${plan}$`, 'i')).locator('visible=true').first();
    if (await goBtn.count() > 0) {
      await goBtn.scrollIntoViewIfNeeded();
      await goBtn.click({ timeout: 8000 });
      await page.waitForTimeout(3000);
    } else {
      const cardTitle = page.getByText(new RegExp(`^${plan}$`, 'i')).locator('visible=true').first();
      if (await cardTitle.count() === 0) {
        console.log(`[${key}] Plan card not found.`);
        return;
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
      const now = Date.now();
      if (!lastAlert[key] || now - lastAlert[key] > ALERT_COOLDOWN_MS) {
        await sendTelegram(`🚨 ANTCLOUD SLOT AVAILABLE!\n\nPlan: ${key}\nLink: ${currentUrl || URL}`);
        lastAlert[key] = now;
      }
      await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    } else if (isFull) {
      console.log(`[${key}] Full.`);
      const gotIt = page.getByText('GOT IT', { exact: false }).locator('visible=true').first();
      if (await gotIt.count() > 0) await gotIt.click();
      else await page.keyboard.press('Escape');
    } else {
      console.log(`[${key}] Status unclear. URL: ${currentUrl}`);
    }
  } catch (err) {
    console.log(`[${key}] Error: ${err.message.split('\n')[0]}`);
  }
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
  const endTime = Date.now() + RUN_DURATION_MS;
  let cycle = 1;

  while (Date.now() < endTime) {
    console.log(`--- Cycle ${cycle} (${new Date().toISOString()}) ---`);
    await checkIntroPlan(page, 'PREMIUM', true);
    if (Date.now() >= endTime) break;
    await checkIntroPlan(page, 'ULTIMATE', false);
    cycle++;
  }

  console.log('65-minute run complete. Handing off to next scheduled run.');
  await browser.close();
})();
