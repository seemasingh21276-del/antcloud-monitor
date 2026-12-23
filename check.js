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
      await page.waitForTimeout(2000);

      // 1. Find the card's GO PREMIUM / GO ULTIMATE button (or PROCEED TO CHECKOUT if already centered)
      const goBtn = page.getByText(new RegExp(`^GO ${plan}$`, 'i')).first();
      if (await goBtn.count() > 0) {
        await goBtn.scrollIntoViewIfNeeded();
        await goBtn.click({ timeout: 8000 });
        await page.waitForTimeout(3000); // Wait for card to slide/center into PROCEED TO CHECKOUT
      } else {
        // Fallback: click the plan title to center/select the card
        const cardTitle = page.getByText(new RegExp(`^${plan}$`, 'i')).first();
        if (await cardTitle.count() === 0) {
          console.log(`[${key}] Plan card not found.`);
          continue;
        }
        await cardTitle.scrollIntoViewIfNeeded();
        await cardTitle.click({ timeout: 8000 });
        await page.waitForTimeout(3000);
      }

      // 2. Now click PROCEED TO CHECKOUT on the centered card
      const checkoutBtn = page.getByText(/PROCEED TO CHECKOUT/i).first();
      if (await checkoutBtn.count() > 0) {
        await checkoutBtn.scrollIntoViewIfNeeded();
        await checkoutBtn.click({ timeout: 8000 });
        await page.waitForTimeout(3000);
      } else {
        console.log(`[${key}] PROCEED TO CHECKOUT not found after selecting.`);
        await page.waitForTimeout(2000);
        continue;
      }

      // 3. Check if checkout opened or slots are full
      const currentUrl = page.url();
      const afterText = await page.locator('body').innerText();
      const isFull = /slots are full|not available|sold out|no slots/i.test(afterText);

      if (!currentUrl.includes('/pricing') || /pay now|razorpay/i.test(afterText)) {
        console.log(`AVAILABLE: ${key}`);
        await sendTelegram(`🚨 ANTCLOUD SLOT AVAILABLE!\n\nPlan: ${key}\nLink: ${URL}`);
        if (!currentUrl.includes('/pricing')) {
          await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await page.waitForTimeout(6000);
        }
      } else if (isFull) {
        console.log(`[${key}] Full.`);
        const gotIt = page.getByText('GOT IT', { exact: false }).first();
        if (await gotIt.count() > 0) await gotIt.click();
        else await page.keyboard.press('Escape');
      } else {
        console.log(`[${key}] Clicked checkout, no popup/redirect. URL: ${currentUrl}`);
      }

      await page.waitForTimeout(2000); // Cooldown before next plan (~10s per plan total)
    } catch (err) {
      console.log(`[${key}] Error: ${err.message.split('\n')[0]}`);
      await page.waitForTimeout(2000);
    }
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

  try {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(8000); // Extra wait for Cloudflare + page hydration

    const loggedIn = await page.locator('button:has-text("Dashboard"), a:has-text("Dashboard")').count() > 0;
    console.log('Logged in status:', loggedIn);

    // 1. Intro Plans
    await page.getByText('Intro Plans', { exact: false }).first().click({ timeout: 10000 });
    await page.waitForTimeout(4000);
    await checkPlansOnCurrentTab(page, 'Intro Plans');

    // 2. Advanced Plans
    await page.getByText('Advanced Plans', { exact: false }).first().click({ timeout: 10000 });
    await page.waitForTimeout(4000);
    await checkPlansOnCurrentTab(page, 'Advanced Plans');

    // 3. Night Plans (wait 6s for the full-screen animation to finish)
    await page.getByText('Night Plans', { exact: false }).first().click({ timeout: 10000 });
    await page.waitForTimeout(6000);
    await checkPlansOnCurrentTab(page, 'Night Plans');
  } catch (err) {
    console.log(`Error: ${err.message.split('\n')[0]}`);
  }

  await browser.close();
})();
