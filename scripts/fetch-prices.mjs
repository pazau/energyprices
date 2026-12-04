// Fetches today's and tomorrow's DK2 day-ahead prices from Nord Pool and writes data/prices.json.
// Runs in GitHub Actions (Node 18+, no dependencies). The file is only rewritten when prices change,
// so the workflow only commits a couple of times a day.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.NORDPOOL_BASE || "https://dataportal-api.nordpoolgroup.com/api/DayAheadPrices";
const AREA = "DK2";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "prices.json");

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Today's date in Danish time, plus the next day (YYYY-MM-DD).
const todayStr = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(new Date());
const [y, m, d] = todayStr.split("-").map(Number);
const tomorrowStr = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);

// Returns parsed JSON, or null if the day is not published yet (HTTP 204).
async function getDay(date) {
  const url = `${BASE}?date=${date}&market=DayAhead&deliveryArea=${AREA}&currency=DKK`;
  let lastErr;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "dk2-prices-github-action" } });
      if (r.status === 204) return null;
      if (r.status === 429 || r.status >= 500) throw new Error("HTTP " + r.status);
      if (!r.ok) throw new Error("HTTP " + r.status + " for " + url);
      const text = await r.text();
      return text ? JSON.parse(text) : null;
    } catch (e) {
      lastErr = e;
      if (/HTTP 4\d\d for/.test(e.message) && !/HTTP 429/.test(e.message)) break; // real client error: don't retry
      await sleep(attempt * 5000);
    }
  }
  throw new Error(`Could not fetch ${date}: ${lastErr.message}`);
}

const rows = [];
for (const date of [todayStr, tomorrowStr]) {
  const j = await getDay(date);
  if (!j || !Array.isArray(j.multiAreaEntries)) {
    if (date === todayStr) throw new Error("No data returned for today (" + date + ")");
    console.log("Not published yet:", date);
    continue;
  }
  for (const e of j.multiAreaEntries) {
    const p = e.entryPerArea && e.entryPerArea[AREA];
    if (typeof p === "number") rows.push({ start: e.deliveryStart, end: e.deliveryEnd, dkk: p });
  }
}
if (!rows.length) throw new Error("Response contained no " + AREA + " prices");
rows.sort((a, b) => new Date(a.start) - new Date(b.start));

let previous = [];
try { previous = JSON.parse(readFileSync(OUT, "utf8")).rows || []; } catch {}
if (JSON.stringify(previous) === JSON.stringify(rows)) {
  console.log("Prices unchanged – nothing to write.");
} else {
  mkdirSync(dirname(OUT), { recursive: true });
  const out = { fetchedAt: new Date().toISOString(), area: AREA, currency: "DKK", unit: "DKK/MWh", rows };
  writeFileSync(OUT, JSON.stringify(out) + "\n");
  console.log(`Wrote ${rows.length} rows (${todayStr}${rows.some(r => r.start >= tomorrowStr) ? " + " + tomorrowStr : ""}).`);
}
