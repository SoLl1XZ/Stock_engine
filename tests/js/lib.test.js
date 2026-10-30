// Tests for site/lib.js. Run with: node --test tests/js/*.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const lib = require("../../site/lib.js");

const INDEX = [
  { t: "AAPL", n: "Apple Inc.", cik: 320193, ex: "Nasdaq" },
  { t: "APP", n: "AppLovin Corp", cik: 1751008, ex: "Nasdaq" },
  { t: "BRK-B", n: "Berkshire Hathaway Inc.", cik: 1067983, ex: "NYSE" },
  { t: "GOOG", n: "Alphabet Inc.", cik: 1652044, ex: "Nasdaq" },
  { t: "GOOGL", n: "Alphabet Inc.", cik: 1652044, ex: "Nasdaq" },
  { t: "MAPL", n: "Maple Leaf", cik: 1, ex: "NYSE" },
];
const tickers = results => results.map(r => r.t);

test("normalizeQuery: trim, upper-case, '.' and '/' become '-'", () => {
  assert.equal(lib.normalizeQuery("  brk.b "), "BRK-B");
  assert.equal(lib.normalizeQuery("brk/b"), "BRK-B");
  assert.equal(lib.normalizeQuery("aapl"), "AAPL");
});

test("searchTickers: exact ticker ranks before a name match", () => {
  const found = tickers(lib.searchTickers(INDEX, "app"));
  assert.equal(found[0], "APP");
  assert.ok(found.includes("AAPL"));
  assert.ok(found.indexOf("APP") < found.indexOf("AAPL"));
});

test("searchTickers: name word prefix finds Apple first", () => {
  assert.equal(lib.searchTickers(INDEX, "apple")[0].t, "AAPL");
});

test("searchTickers: ties sort by ticker length, then alphabetically", () => {
  assert.deepEqual(tickers(lib.searchTickers(INDEX, "alpha")), ["GOOG", "GOOGL"]);
});

test("searchTickers: ticker-prefix tier beats word tier; substring tier is last", () => {
  const index = [
    { t: "XAP", n: "Pineapple Co", cik: 1, ex: "NYSE" }, // 'ap' inside a word only
    { t: "ZZZ", n: "Apex Corp", cik: 2, ex: "NYSE" }, // word starts with 'ap'
    { t: "APLL", n: "Other", cik: 3, ex: "NYSE" }, // ticker starts with 'ap'
    { t: "AP", n: "Third", cik: 4, ex: "NYSE" }, // exact ticker
  ];
  assert.deepEqual(tickers(lib.searchTickers(index, "ap")), ["AP", "APLL", "ZZZ", "XAP"]);
});

test("searchTickers: brk.b normalizes to the ticker BRK-B", () => {
  assert.equal(lib.searchTickers(INDEX, "brk.b")[0].t, "BRK-B");
});

test("searchTickers: empty or blank query gives []; limit caps the result", () => {
  assert.deepEqual(lib.searchTickers(INDEX, ""), []);
  assert.deepEqual(lib.searchTickers(INDEX, "   "), []);
  assert.equal(lib.searchTickers(INDEX, "a", 2).length, 2);
});

test("parseRoute: home, ticker, and unknown paths", () => {
  for (const hash of ["", "#", "#/"]) assert.deepEqual(lib.parseRoute(hash), { view: "home" }, hash);
  assert.deepEqual(lib.parseRoute("#/brk.b"), { view: "ticker", ticker: "BRK-B" });
  assert.deepEqual(lib.parseRoute("#/aapl"), { view: "ticker", ticker: "AAPL" });
  assert.deepEqual(lib.parseRoute("#/a/b"), { view: "home" });
});

test("formatMoney: T/B/M suffixes, sign before $, null gives a dash", () => {
  assert.equal(lib.formatMoney(1.234e9), "$1.23B");
  assert.equal(lib.formatMoney(-1.2e9), "-$1.20B");
  assert.equal(lib.formatMoney(5.6e6), "$5.60M");
  assert.equal(lib.formatMoney(5.02e12), "$5.02T");
  assert.equal(lib.formatMoney(950), "$950");
  assert.equal(lib.formatMoney(null), "—");
  assert.equal(lib.formatMoney(NaN), "—");
  assert.equal(lib.formatMoney("5"), "—");
});

test("formatPct: one decimal, strings pass through, null gives a dash", () => {
  assert.equal(lib.formatPct(0.1234), "12.3%");
  assert.equal(lib.formatPct(-0.1234), "-12.3%");
  assert.equal(lib.formatPct("n/m"), "n/m");
  assert.equal(lib.formatPct(null), "—");
});

test("margin: null when an input is missing or the denominator is not positive", () => {
  assert.equal(lib.margin(25, 100), 0.25);
  assert.equal(lib.margin(-10, 100), -0.1);
  assert.equal(lib.margin(null, 100), null);
  assert.equal(lib.margin(10, null), null);
  assert.equal(lib.margin(10, 0), null);
  assert.equal(lib.margin(10, -5), null);
});

test("yoy: null when prev is missing or not positive", () => {
  assert.equal(lib.yoy(150, 100), 0.5);
  assert.equal(lib.yoy(null, 100), null);
  assert.equal(lib.yoy(110, null), null);
  assert.equal(lib.yoy(110, 0), null);
  assert.equal(lib.yoy(110, -5), null);
});

test("RANGES lists the buttons in order", () => {
  assert.deepEqual(lib.RANGES, ["1M", "6M", "YTD", "1Y", "3Y", "5Y", "10Y"]);
});

const DATES = ["2015-10-22", "2023-10-21", "2023-10-22", "2025-12-31", "2026-01-01", "2026-06-15", "2026-10-22"];
const VALUES = [1, 2, 3, 4, 5, 6, 7];

test("sliceRange: YTD keeps only dates from Jan 1 of today's year", () => {
  const out = lib.sliceRange(DATES, VALUES, "YTD", "2026-10-22");
  assert.deepEqual(out.dates, ["2026-01-01", "2026-06-15", "2026-10-22"]);
  assert.deepEqual(out.values, [5, 6, 7]);
});

test("sliceRange: calendar offsets include the cutoff day; unknown range returns all", () => {
  assert.deepEqual(lib.sliceRange(DATES, VALUES, "3Y", "2026-10-22").dates.slice(0, 1), ["2023-10-22"]);
  assert.deepEqual(lib.sliceRange(DATES, VALUES, "1M", "2026-10-22").dates, ["2026-10-22"]);
  assert.equal(lib.sliceRange(DATES, VALUES, "6M", "2026-10-22").dates.length, 2);
  assert.equal(lib.sliceRange(DATES, VALUES, "10Y", "2026-10-22").dates.length, 6);
  assert.equal(lib.sliceRange(DATES, VALUES, "ALL", "2026-10-22").dates.length, 7);
});

test("sliceRange: month-end clamps (Mar 31 minus 1 month is Feb 28)", () => {
  const out = lib.sliceRange(["2026-02-27", "2026-02-28", "2026-03-31"], [1, 2, 3], "1M", "2026-03-31");
  assert.deepEqual(out.dates, ["2026-02-28", "2026-03-31"]);
});

test("rebase: first non-null value becomes 100, nulls stay null, empty gives []", () => {
  assert.deepEqual(lib.rebase([50, 100, 25]), [100, 200, 50]);
  assert.deepEqual(lib.rebase([null, 50, null, 75]), [null, 100, null, 150]);
  assert.deepEqual(lib.rebase([]), []);
  assert.deepEqual(lib.rebase([null, null]), [null, null]);
});

test("priorLabel: same quarter or fiscal year one year earlier; unknown labels give null", () => {
  assert.equal(lib.priorLabel("Q2 FY2025"), "Q2 FY2024");
  assert.equal(lib.priorLabel("FY2025"), "FY2024");
  assert.equal(lib.priorLabel(""), null);
  assert.equal(lib.priorLabel("H1 2025"), null);
});

test("priorLabel lookup: a missing quarter (KR's 16-week Q1) is found by label, not by position", () => {
  const labels = ["Q2 FY2023", "Q3 FY2023", "Q4 FY2023", "Q2 FY2024", "Q3 FY2024", "Q4 FY2024", "Q2 FY2025"];
  assert.equal(labels[labels.length - 1 - 4], "Q4 FY2023"); // what the old index arithmetic compared with
  assert.equal(labels.indexOf(lib.priorLabel("Q2 FY2025")), 3);
  assert.equal(labels.indexOf(lib.priorLabel("Q2 FY2023")), -1); // no prior period -> YoY shows a dash
});
