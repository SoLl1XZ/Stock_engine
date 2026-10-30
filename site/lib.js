"use strict";

// Pure helpers without the DOM: search ranking, routing, number formatting and chart
// slicing. The page loads this file before app.js; Node loads it for the tests in
// tests/js (see the export at the end).

// "  brk.b " -> "BRK-B": SEC and Yahoo write share classes with a dash.
function normalizeQuery(q) {
  return q.trim().toUpperCase().replace(/[./]/g, "-");
}

// Ranked: 1) exact ticker, 2) ticker starts with the query, 3) a name word starts with it,
// 4) the query is somewhere in the name. Ties: shortest ticker, then alphabetical.
function searchTickers(index, query, limit = 8) {
  const nameQuery = query.trim().toLowerCase();
  if (!nameQuery) return [];
  const tickerQuery = normalizeQuery(query);
  const hits = [];
  for (const entry of index) {
    const name = entry.n.toLowerCase();
    let tier;
    if (entry.t === tickerQuery) tier = 0;
    else if (entry.t.startsWith(tickerQuery)) tier = 1;
    else if (name.split(/[^a-z0-9]+/).some(word => word.startsWith(nameQuery))) tier = 2;
    else if (name.includes(nameQuery)) tier = 3;
    else continue;
    hits.push({ entry, tier });
  }
  hits.sort((a, b) =>
    a.tier - b.tier || a.entry.t.length - b.entry.t.length || (a.entry.t < b.entry.t ? -1 : a.entry.t > b.entry.t ? 1 : 0));
  return hits.slice(0, limit).map(hit => hit.entry);
}

// "#/brk.b" -> {view: "ticker", ticker: "BRK-B"}; anything unknown is the home page.
function parseRoute(hash) {
  const path = hash.replace(/^#\/?/, "");
  if (!path || path.includes("/")) return { view: "home" }; // check before normalizing: '/' becomes '-'
  const ticker = normalizeQuery(path);
  return /^[A-Z0-9-]+$/.test(ticker) ? { view: "ticker", ticker } : { view: "home" };
}

const DASH = "—";
const isNumber = v => typeof v === "number" && Number.isFinite(v);

// 1.234e9 -> "$1.23B"; the sign goes before the "$". Market caps reach trillions, so T exists.
function formatMoney(v) {
  if (!isNumber(v)) return DASH;
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  for (const [size, suffix] of [[1e12, "T"], [1e9, "B"], [1e6, "M"]]) {
    if (abs >= size) return `${sign}$${(abs / size).toFixed(2)}${suffix}`;
  }
  return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
}

// 0.1234 -> "12.3%"; the pipeline's "n/m" (not meaningful) passes through.
function formatPct(v) {
  if (typeof v === "string") return v;
  if (!isNumber(v)) return DASH;
  const text = (v * 100).toFixed(1);
  return `${text === "-0.0" ? "0.0" : text}%`;
}

// A ratio over a non-positive base means nothing, so it is null rather than a wild number.
function margin(numer, denom) {
  return isNumber(numer) && isNumber(denom) && denom > 0 ? numer / denom : null;
}

function yoy(cur, prev) {
  return isNumber(cur) && isNumber(prev) && prev > 0 ? cur / prev - 1 : null;
}

const RANGES = ["1M", "6M", "YTD", "1Y", "3Y", "5Y", "10Y"];
const RANGE_MONTHS = { "1M": 1, "6M": 6, "1Y": 12, "3Y": 36, "5Y": 60, "10Y": 120 };

// ISO date `months` calendar months before `today`, clamped to the month's last day.
function monthsBefore(today, months) {
  const [year, month, day] = today.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const iso = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(day, lastDay)));
  return iso.toISOString().slice(0, 10);
}

// Points with date >= the cutoff. ISO dates compare correctly as strings. Unknown range = all.
function sliceRange(dates, values, range, today) {
  let cutoff;
  if (range === "YTD") cutoff = `${today.slice(0, 4)}-01-01`;
  else if (range in RANGE_MONTHS) cutoff = monthsBefore(today, RANGE_MONTHS[range]);
  else return { dates, values };
  const start = dates.findIndex(date => date >= cutoff);
  return start === -1 ? { dates: [], values: [] } : { dates: dates.slice(start), values: values.slice(start) };
}

// First non-null value becomes 100, so stocks of different price levels share one axis.
function rebase(values) {
  const base = values.find(isNumber);
  return values.map(v => (isNumber(v) && base ? (v / base) * 100 : null));
}

// "Q2 FY2025" -> "Q2 FY2024", "FY2025" -> "FY2024". Matching by label, not by position, keeps YoY right
// when a period is missing (KR's 16-week Q1 is never a 3-month fact).
function priorLabel(label) {
  const match = /^(Q[1-4] )?FY(\d{4})$/.exec(label);
  return match ? `${match[1] || ""}FY${Number(match[2]) - 1}` : null;
}

if (typeof module === "object" && module.exports) {
  module.exports = {
    normalizeQuery, searchTickers, parseRoute, formatMoney, formatPct, margin, yoy,
    RANGES, sliceRange, rebase, priorLabel,
  };
}
