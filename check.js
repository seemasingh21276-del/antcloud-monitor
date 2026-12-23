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

 async function checkPlansOnCurrentTab(page, label) {
  const plans = ['PREMIUM', 'ULTIMATE'];

  for (const plan of plans) {
    const key = `${label} - ${plan}`;
    try {
      const btn = page.getByText(new RegExp(`GO ${plan}|PROCEED TO CHECKOUT`, 'i')).first();

      if (await btn.count() === 0) {
        console.log(`[${key}] Button not found.`);
        continue;
      }

      await btn.scrollIntoViewIfNeeded();
      await btn.click({ timeout: 6000 });
      await page.waitForTimeout(1000);

      // If clicking GO PREMIUM/ULTIMATE revealed PROCEED TO CHECKOUT, click it too
      const checkoutBtn = page.getByText(/PROCEED TO CHECKOUT/i).first();
      if (await checkoutBtn.count() > 0) {
        await checkoutBtn.click({ timeout: 6000 });
        await page.waitForTimeout(1500);
      }

      const currentUrl = page.url();
      const afterText = await page.locator('body').innerText();
      const isFull = /slots are full|not available|sold out|no slots/i.test(afterText);

      if (!currentUrl.includes('/pricing') || /pay now|razorpay/i.test(afterText)) {
        console.log(`AVAILABLE: ${key}`);
        await sendTelegram(`🚨 ANTCLOUD SLOT AVAILABLE!\n\nPlan: ${key}\nLink: ${URL}`);
        if (!currentUrl.includes('/pricing')) {
          await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await page.waitForTimeout(3000);
        }
      } else if (isFull) {
        console.log(`[${key}] Full.`);
        const gotIt = page.getByText('GOT IT', { exact: false }).first();
        if (await gotIt.count() > 0) await gotIt.click();
        else await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
      } else {
        console.log(`[${key}] Clicked, no checkout/full popup. URL: ${currentUrl}`);
      }
    } catch (err) {
      console.log(`[${key}] Error: ${err.message.split('\n')[0]}`);
    }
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

  page.on('response', async (res) => {
  const type = res.request().resourceType();
  const u = res.url();
  if ((type === 'fetch' || type === 'xhr') && !/google|analytics|clarity|facebook|hotjar/i.test(u)) {
    const body = await res.text().catch(() => '');
    console.log('API:', u, '=>', body.slice(0, 200));
  }
});
;


  try {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3500);

    const loggedIn = await page.locator('button:has-text("Dashboard"), a:has-text("Dashboard")').count() > 0;
    console.log('Logged in status:', loggedIn);

    // 1. Intro Plans
    await page.getByText('Intro Plans', { exact: false }).first().click({ timeout: 8000 });
    await page.waitForTimeout(1500);
    await checkPlansOnCurrentTab(page, 'Intro Plans');

    // 2. Advanced Plans
    await page.getByText('Advanced Plans', { exact: false }).first().click({ timeout: 8000 });
    await page.waitForTimeout(1500);
    await checkPlansOnCurrentTab(page, 'Advanced Plans');

    // 3. Night Plans (wait 4.5s for the animation to finish)
    await page.getByText('Night Plans', { exact: false }).first().click({ timeout: 8000 });
    await page.waitForTimeout(4500);
    await checkPlansOnCurrentTab(page, 'Night Plans');
  } catch (err) {
    console.log(`Error: ${err.message.split('\n')[0]}`);
  }

  await browser.close();
})();
