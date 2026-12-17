// Opens the public NCM weather-stations page in a headless browser — the same way
// a visitor would — and keeps the station feed that the page itself downloads.
// Usage: node collector/collect.mjs <path/to/data.json>
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
import { merge, markFailure } from './merge.mjs';

const OUT = process.argv[2] || 'data/data.json';
const STATION_ID = Number(process.env.STATION_ID || 586);          // Al Shawamekh
const STATION_NAME = process.env.STATION_NAME || 'Al Shawamekh';
const PAGE = 'https://www.ncm.gov.ae/maps-aws-stations/dry-temperature?lang=en';
const FEED = '/ncm-api/aws/observations/24h';
const TRIES = 3;

async function readPrev() {
  try { return JSON.parse(await fs.readFile(OUT, 'utf8')); } catch { return null; }
}

async function captureOnce() {
  const browser = await chromium.launch({
    headless: process.env.HEADFUL ? false : true,
    // Software WebGL: the NCM map needs it, and cloud runners have no GPU.
    args: ['--disable-blink-features=AutomationControlled', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const ctx = await browser.newContext({
      locale: 'en-US',
      timezoneId: 'Asia/Dubai',
      viewport: { width: 1366, height: 900 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    });
    const page = await ctx.newPage();
    // Skip pictures and video: not needed, keeps the visit light. (Map data is left
    // alone — the page only asks for the station feed once its map has started.)
    await page.route('**/*', r => (['image', 'media'].includes(r.request().resourceType()) ? r.abort() : r.continue()));

    const seen = [];
    page.on('response', r => { if (r.url().includes('/ncm-api/')) seen.push(`${r.status()} ${r.url().split('/ncm-api/')[1].split('?')[0]}`); });
    const feed = page.waitForResponse(
      r => r.url().includes(FEED) && r.status() === 200,
      { timeout: 90_000 },
    );
    await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    const res = await feed.catch(e => { throw new Error(`No station feed within 90 s. NCM calls seen: ${seen.join(', ') || 'none'}`); });
    const json = await res.json();
    if (!Array.isArray(json?.result) || !json.result.length) throw new Error('Feed returned no stations');
    return json;
  } finally {
    await browser.close();
  }
}

const prev = await readPrev();
let lastErr;
for (let i = 1; i <= TRIES; i++) {
  try {
    const payload = await captureOnce();
    const data = merge(prev, payload, { id: STATION_ID, name: STATION_NAME });
    await fs.writeFile(OUT, JSON.stringify(data));
    const last = data.rows.at(-1);
    console.log(`OK: ${data.rows.length} rows (+${data.status.added} new), last ${data.lastObs} = ${last?.[1]} °C, ${data.network.length} stations`);
    process.exit(0);
  } catch (e) {
    lastErr = e;
    console.warn(`Attempt ${i}/${TRIES} failed: ${e.message}`);
    await new Promise(r => setTimeout(r, 5000 * i));
  }
}
// Keep the old data and record the error, so the site can show "feed delayed"
// instead of breaking. Exit 0 so GitHub doesn't email a failure every 15 minutes.
await fs.writeFile(OUT, JSON.stringify(markFailure(prev, lastErr)));
console.error(`FAILED after ${TRIES} tries: ${lastErr?.message}`);
process.exit(0);
