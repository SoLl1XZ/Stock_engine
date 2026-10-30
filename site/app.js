"use strict";

// The page: search box, hash routing (#/AAPL) and the sections of the company page.
// lib.js is loaded first and provides the pure helpers (formatMoney, rebase, ...) plus
// the constants isNumber and DASH as globals.

// ---------------------------------------------------------------- constants

const SECTOR_NAMES = {
  XLB: "Materials", XLC: "Communication Services", XLE: "Energy", XLF: "Financials",
  XLI: "Industrials", XLK: "Technology", XLP: "Consumer Staples", XLRE: "Real Estate",
  XLU: "Utilities", XLV: "Health Care", XLY: "Consumer Discretionary",
};

const ITEM_LABELS = {
  revenue: "Revenue", gross_profit: "Gross profit", operating_income: "Operating income",
  net_income: "Net income", eps_diluted: "Diluted EPS", shares_diluted: "Diluted shares",
  dividends_per_share: "Dividends per share",
  total_assets: "Total assets", total_liabilities: "Total liabilities",
  stockholders_equity: "Stockholders' equity", cash: "Cash", long_term_debt: "Long-term debt",
  shares_outstanding: "Shares outstanding",
  operating_cash_flow: "Operating cash flow", capex: "Capital expenditure", free_cash_flow: "Free cash flow",
  book_value_per_share: "Book value per share", total_return: "Total return",
};

const STATEMENT_GROUPS = [
  { title: "Income", items: ["revenue", "gross_profit", "operating_income", "net_income", "eps_diluted", "shares_diluted", "dividends_per_share"] },
  { title: "Balance sheet", items: ["total_assets", "total_liabilities", "stockholders_equity", "cash", "long_term_debt", "shares_outstanding"] },
  { title: "Cash flow", items: ["operating_cash_flow", "capex", "free_cash_flow"] },
];

const CAGR_ITEMS = ["revenue", "eps_diluted", "free_cash_flow", "dividends_per_share", "book_value_per_share", "total_return"];
const CAGR_YEARS = ["1", "3", "5", "10"];

// ---------------------------------------------------------------- state

const view = document.getElementById("view");
const searchForm = document.getElementById("search");
const searchInput = document.getElementById("q");
const resultsList = document.getElementById("results");
const headerSearchSlot = document.getElementById("header-search-slot");

let searchIndex = [];   // [{t, n, cik, ex}], loaded once
let benchmarks = null;  // {"SPY": {dates, adj_close}, ...}
let meta = null;
let routeToken = 0;     // lets a slow response from an old route be ignored
const charts = { price: null, history: null }; // Chart.js instances, destroyed before each redraw

// ---------------------------------------------------------------- small helpers

// h("p", "muted", "text") -> <p class="muted">text</p>. Text goes in via textContent, never as HTML.
function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function fetchJson(url) {
  try {
    const response = await fetch(url);
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function destroyChart(name) {
  if (charts[name]) charts[name].destroy();
  charts[name] = null;
}

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function signed(text) {
  return /^[\d]/.test(text) ? `+${text}` : text; // "12.3%" -> "+12.3%"; "-1.0%" and "n/m" stay
}

// Per-share values are dollars with cents; share counts are plain numbers with B/M.
function formatItem(item, value) {
  if (!isNumber(value)) return DASH;
  if (item === "eps_diluted" || item === "dividends_per_share" || item === "book_value_per_share") {
    return `${value < 0 ? "-" : ""}$${Math.abs(value).toFixed(2)}`;
  }
  if (item === "shares_diluted" || item === "shares_outstanding") {
    const abs = Math.abs(value);
    const text = abs >= 1e9 ? `${(abs / 1e9).toFixed(2)}B` : abs >= 1e6 ? `${(abs / 1e6).toFixed(2)}M` : abs.toLocaleString("en-US");
    return `${value < 0 ? "-" : ""}${text} shares`;
  }
  return formatMoney(value);
}

function noData(container) {
  container.replaceChildren(h("p", "no-data", "No data"));
}

// A section is its own try/catch, so one bad section can never blank the page.
function addSection(title, render) {
  const card = h("section", "card");
  if (title) card.append(h("h2", "", title)); // the company header card has its own <h1>
  const body = h("div");
  card.append(body);
  view.append(card);
  try {
    render(body);
  } catch (error) {
    console.error(`Section "${title || "header"}" failed:`, error);
    noData(body);
  }
}

// Columnar table {end: [...], label: [...], revenue: [...]} -> {revenue: ..., ...} for column i.
function columnAt(table, i) {
  if (!table || i < 0 || i >= table.end.length) return null;
  const column = {};
  for (const key of Object.keys(table)) {
    if (key !== "end" && key !== "label") column[key] = table[key][i];
  }
  return column;
}

// ---------------------------------------------------------------- search

let activeIndex = -1;
let shownResults = [];

function closeResults() {
  resultsList.hidden = true;
  resultsList.replaceChildren();
  searchInput.setAttribute("aria-expanded", "false");
  searchInput.removeAttribute("aria-activedescendant");
  activeIndex = -1;
  shownResults = [];
}

function highlightResult(index) {
  activeIndex = index;
  [...resultsList.children].forEach((option, i) => {
    option.setAttribute("aria-selected", String(i === index));
    if (i === index) {
      searchInput.setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({ block: "nearest" });
    }
  });
}

function showResults() {
  const query = searchInput.value;
  if (!query.trim()) return closeResults();
  shownResults = searchTickers(searchIndex, query, 8);
  resultsList.replaceChildren();
  if (shownResults.length === 0) {
    const empty = h("li", "search-empty", "No matches");
    empty.setAttribute("role", "presentation");
    resultsList.append(empty);
  }
  shownResults.forEach((entry, i) => {
    const option = h("li", "search-result");
    option.id = `result-${i}`;
    option.setAttribute("role", "option");
    option.append(h("span", "search-result-ticker", entry.t), h("span", "search-result-name", entry.n), h("span", "search-result-exchange", entry.ex || ""));
    option.addEventListener("mousedown", event => { event.preventDefault(); chooseResult(i); }); // mousedown: before the input loses focus
    resultsList.append(option);
  });
  resultsList.hidden = false;
  searchInput.setAttribute("aria-expanded", "true");
  highlightResult(shownResults.length ? 0 : -1);
}

function chooseResult(index) {
  const entry = shownResults[index];
  if (!entry) return;
  searchInput.value = "";
  closeResults();
  searchInput.blur();
  location.hash = `#/${entry.t}`;
}

function onSearchKeydown(event) {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (shownResults.length === 0) return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    highlightResult((activeIndex + step + shownResults.length) % shownResults.length);
  } else if (event.key === "Enter") {
    event.preventDefault();
    chooseResult(activeIndex);
  } else if (event.key === "Escape") {
    closeResults();
  }
}

function setupSearch() {
  searchInput.addEventListener("input", showResults);
  searchInput.addEventListener("keydown", onSearchKeydown);
  searchInput.addEventListener("blur", closeResults);
  document.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  });
}

// Home and not-found show a big search box in the page; company pages keep it in the header.
function placeSearch(inPage) {
  const slot = inPage ? view.querySelector(".search-slot") : headerSearchSlot;
  slot.append(searchForm);
}

// ---------------------------------------------------------------- views without a company

function showHero(title, message) {
  view.replaceChildren();
  const hero = h("section", "hero");
  hero.append(h("h1", "", title), h("p", "", message), h("div", "search-slot"));
  view.append(hero);
  placeSearch(true);
  return hero;
}

function showHome() {
  document.title = "Stock Engine";
  const hero = showHero("Look up any US-listed stock", "Search by ticker or company name for price history, key figures, financial statements and growth rates, built from SEC filings.");
  const examples = h("p", "examples", "Try:");
  for (const ticker of ["AAPL", "MSFT", "JPM", "BRK-B"]) {
    const link = h("a", "", ticker);
    link.href = `#/${ticker}`;
    examples.append(link);
  }
  hero.append(examples);
}

function showNotFound(ticker, hasEntry) {
  document.title = `${ticker} · Stock Engine`;
  showHero(hasEntry ? `No data yet for ${ticker}` : "Ticker not found",
    hasEntry ? "This company is listed, but its page has not been built yet. Try another search."
             : `We could not find "${ticker}". Check the spelling or search by company name.`);
}

// ---------------------------------------------------------------- company page sections

function renderHeader(body, d) {
  const title = h("div", "company-title");
  title.append(h("h1", "", d.name), h("span", "company-ticker", d.ticker));
  const subtitle = [d.exchange, d.sic_description].filter(Boolean).join(" · ");
  body.append(title, h("p", "company-meta", subtitle));

  const price = d.price;
  if (!price) return body.append(h("p", "no-data", "No price data"));
  const row = h("div", "price-row");
  row.append(h("span", "price-last", isNumber(price.last) ? `$${price.last.toFixed(2)}` : DASH));
  const change = h("span", "price-change", signed(formatPct(price.change_pct)));
  change.title = "Change since the previous close";
  row.append(change, h("span", "price-extra", `Market cap ${formatMoney(price.market_cap)}`), h("span", "price-extra muted", price.date ? `as of ${price.date}` : ""));
  body.append(row);
}

// Slice to the range, then line up a benchmark on the stock's dates (only dates the stock has).
function alignedValues(dates, benchmark) {
  const byDate = new Map(benchmark.dates.map((date, i) => [date, benchmark.adj_close[i]]));
  return dates.map(date => byDate.get(date) ?? null);
}

function drawPriceChart(canvas, d, state) {
  destroyChart("price");
  const today = d.chart.dates[d.chart.dates.length - 1]; // last data point, not the clock, so the range matches the data
  const { dates, values } = sliceRange(d.chart.dates, d.chart.adj_close, state.range, today);
  const colors = [cssVar("--series-1"), cssVar("--series-2"), cssVar("--series-3")];
  const lines = [{ label: d.ticker, values: rebase(values) }];
  for (const symbol of state.checked) {
    const name = symbol === "SPY" ? "S&P 500 (SPY)" : `${SECTOR_NAMES[symbol] || "Sector"} (${symbol})`;
    lines.push({ label: name, values: rebase(alignedValues(dates, benchmarks[symbol])) });
  }
  const text = cssVar("--text-secondary");
  charts.price = new Chart(canvas, {
    type: "line",
    data: {
      labels: dates,
      datasets: lines.map((line, i) => ({
        label: line.label, data: line.values, borderColor: colors[i], backgroundColor: colors[i],
        borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, spanGaps: true,
      })),
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { type: "time", ticks: { color: text, maxTicksLimit: 8 }, grid: { display: false } },
        y: { title: { display: true, text: "Total return, rebased to 100", color: text }, ticks: { color: text }, grid: { color: cssVar("--gridline") } },
      },
      plugins: {
        legend: { labels: { color: text } },
        tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${isNumber(ctx.parsed.y) ? ctx.parsed.y.toFixed(1) : DASH}` } },
      },
    },
  });
}

function renderPriceChart(body, d) {
  if (!d.chart || !d.chart.dates.length) return noData(body);
  const state = { range: "1Y", checked: new Set() };
  const canvas = h("canvas");
  const redraw = () => drawPriceChart(canvas, d, state);

  const toolbar = h("div", "toolbar");
  const rangePicker = h("div", "segmented");
  rangePicker.setAttribute("role", "group");
  rangePicker.setAttribute("aria-label", "Time range");
  for (const range of RANGES) {
    const button = h("button", "", range);
    button.type = "button";
    button.setAttribute("aria-pressed", String(range === state.range));
    button.addEventListener("click", () => {
      state.range = range;
      [...rangePicker.children].forEach(b => b.setAttribute("aria-pressed", String(b === button)));
      redraw();
    });
    rangePicker.append(button);
  }
  toolbar.append(rangePicker);

  const checks = h("div", "checks");
  const options = [["SPY", "S&P 500 (SPY)"]];
  if (d.sector_etf) options.push([d.sector_etf, `${SECTOR_NAMES[d.sector_etf] || "Sector"} (${d.sector_etf})`]);
  for (const [symbol, label] of options) {
    if (!benchmarks || !benchmarks[symbol]) continue; // no benchmark file -> no checkbox
    const box = h("input");
    box.type = "checkbox";
    box.addEventListener("change", () => {
      if (box.checked) state.checked.add(symbol); else state.checked.delete(symbol);
      redraw();
    });
    const wrapper = h("label");
    wrapper.append(box, h("span", "", label));
    checks.append(wrapper);
  }
  toolbar.append(checks);

  const box = h("div", "chart-box");
  box.append(canvas);
  body.append(toolbar, box);
  redraw();
}

// --- key figures: latest quarter, TTM and latest fiscal year, each next to the year before

// The same period a year before column i, or null; indexOf(null) is -1, which columnAt maps to null.
function priorColumn(table, i) {
  return i < 0 ? null : columnAt(table, table.label.indexOf(priorLabel(table.label[i])));
}

function buildKeyColumns(statements) {
  const q = statements.quarterly;
  const annual = statements.annual;
  const lastQ = q ? q.end.length - 1 : -1;
  const lastFY = annual ? annual.end.length - 1 : -1;
  return [
    { title: "Latest quarter", sub: lastQ >= 0 ? q.label[lastQ] : "", cur: columnAt(q, lastQ), prev: priorColumn(q, lastQ) },
    { title: "TTM", sub: statements.latest_quarter_end ? `to ${statements.latest_quarter_end}` : "", cur: statements.ttm, prev: statements.ttm_prior },
    { title: "Latest fiscal year", sub: lastFY >= 0 ? annual.label[lastFY] : "", cur: columnAt(annual, lastFY), prev: priorColumn(annual, lastFY) },
  ];
}

const KEY_ROWS = [
  { label: "Revenue", item: "revenue", growth: true },
  { label: "Gross margin", value: c => margin(c.gross_profit, c.revenue), format: formatPct },
  { label: "Operating margin", value: c => margin(c.operating_income, c.revenue), format: formatPct },
  { label: "Net margin", value: c => margin(c.net_income, c.revenue), format: formatPct },
  { label: "Diluted EPS", item: "eps_diluted", growth: true },
  { label: "Free cash flow", item: "free_cash_flow", growth: true },
];

function renderKeyFigures(body, d) {
  if (!d.statements) return noData(body);
  const columns = buildKeyColumns(d.statements);
  const table = h("table");
  const head = h("tr");
  head.append(h("th", "", ""));
  for (const column of columns) {
    const th = h("th", "", column.title);
    th.scope = "col";
    th.append(h("span", "sub", column.sub));
    head.append(th);
  }
  table.createTHead().append(head);
  const tbody = table.createTBody();
  for (const row of KEY_ROWS) {
    const tr = h("tr");
    const label = h("th", "", row.label);
    label.scope = "row";
    tr.append(label);
    for (const column of columns) {
      const cur = column.cur || {};
      const prev = column.prev || {};
      const td = h("td", "", row.value ? row.format(row.value(cur)) : formatItem(row.item, cur[row.item]));
      if (row.growth) {
        const growth = yoy(cur[row.item], prev[row.item]);
        td.append(h("span", "sub", isNumber(growth) ? `${signed(formatPct(growth))} YoY` : "YoY —"));
      }
      tr.append(td);
    }
    tbody.append(tr);
  }
  const wrap = h("div", "table-wrap");
  wrap.append(table);
  body.append(wrap, h("p", "note", "TTM = trailing twelve months. YoY compares with the same period a year earlier; it is shown as a dash when the earlier value is zero or negative."));
}

// --- financial history: revenue / net income chart plus one table per statement

function drawHistoryChart(canvas, table) {
  destroyChart("history");
  const text = cssVar("--text-secondary");
  const dataset = (item, label, color) => ({ label, data: table[item], backgroundColor: color });
  charts.history = new Chart(canvas, {
    type: "bar",
    data: { labels: table.label, datasets: [dataset("revenue", "Revenue", cssVar("--series-1")), dataset("net_income", "Net income", cssVar("--series-2"))] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      scales: {
        x: { ticks: { color: text }, grid: { display: false } },
        y: { ticks: { color: text, callback: v => formatMoney(v) }, grid: { color: cssVar("--gridline") } },
      },
      plugins: {
        legend: { labels: { color: text } },
        tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${formatMoney(ctx.parsed.y)}` } },
      },
    },
  });
}

// Newest period first, so the latest numbers are visible without scrolling on a phone.
function buildStatementTable(table, group) {
  const periods = table.end.map((_, i) => i).reverse();
  const el = h("table");
  const head = h("tr");
  head.append(h("th", "", ""));
  for (const i of periods) {
    const th = h("th", "", table.label[i]);
    th.scope = "col";
    th.title = `Period ending ${table.end[i]}`;
    head.append(th);
  }
  el.createTHead().append(head);
  const tbody = el.createTBody();
  for (const item of group.items) {
    const tr = h("tr");
    const label = h("th", "", ITEM_LABELS[item]);
    label.scope = "row";
    tr.append(label);
    for (const i of periods) tr.append(h("td", "", formatItem(item, table[item] ? table[item][i] : null)));
    tbody.append(tr);
  }
  const wrap = h("div", "table-wrap");
  wrap.append(el);
  return wrap;
}

function renderHistory(body, d) {
  if (!d.statements || !d.statements.annual) return noData(body);
  const state = { period: "annual" };
  const toolbar = h("div", "toolbar");
  const picker = h("div", "segmented");
  picker.setAttribute("role", "group");
  picker.setAttribute("aria-label", "Period");
  const content = h("div");
  body.append(toolbar, content);

  function paint() {
    const table = d.statements[state.period];
    if (!table || table.end.length === 0) {
      destroyChart("history");
      return noData(content);
    }
    const canvas = h("canvas");
    const box = h("div", "chart-box short");
    box.append(canvas);
    content.replaceChildren(box);
    for (const group of STATEMENT_GROUPS) {
      content.append(h("h3", "", group.title), buildStatementTable(table, group));
    }
    drawHistoryChart(canvas, table);
  }

  for (const [period, label] of [["annual", "Annual"], ["quarterly", "Quarterly"]]) {
    const button = h("button", "", label);
    button.type = "button";
    button.setAttribute("aria-pressed", String(period === state.period));
    button.addEventListener("click", () => {
      state.period = period;
      [...picker.children].forEach(b => b.setAttribute("aria-pressed", String(b === button)));
      paint();
    });
    picker.append(button);
  }
  toolbar.append(picker);
  paint();
}

// --- CAGR (compound annual growth rate)

function renderCagr(body, d) {
  if (!d.cagr) return noData(body);
  const table = h("table");
  const head = h("tr");
  head.append(h("th", "", ""));
  for (const years of CAGR_YEARS) {
    const th = h("th", "", `${years}Y`);
    th.scope = "col";
    head.append(th);
  }
  table.createTHead().append(head);
  const tbody = table.createTBody();
  for (const item of CAGR_ITEMS) {
    const tr = h("tr");
    const label = h("th", "", ITEM_LABELS[item]);
    label.scope = "row";
    tr.append(label);
    for (const years of CAGR_YEARS) tr.append(h("td", "", formatPct((d.cagr[item] || {})[years])));
    tbody.append(tr);
  }
  const wrap = h("div", "table-wrap");
  wrap.append(table);
  body.append(wrap, h("p", "note", "CAGR = compound annual growth rate. \"n/m\" = not meaningful (start or end value is zero or negative). Total return is annualised and includes dividends."));
}

// ---------------------------------------------------------------- routing

async function fetchTicker(ticker) {
  const response = await fetch(`data/t/${ticker}.json`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function showTicker(ticker, token) {
  view.replaceChildren(h("p", "muted", `Loading ${ticker}…`));
  placeSearch(false);
  let data;
  try {
    data = await fetchTicker(ticker);
  } catch (error) {
    if (token !== routeToken) return;
    console.error(error);
    return showHero("Could not load data", `Something went wrong while loading ${ticker}. Please try again.`);
  }
  if (token !== routeToken) return; // the user already navigated elsewhere
  if (!data) return showNotFound(ticker, searchIndex.some(entry => entry.t === ticker));

  document.title = `${data.ticker} · ${data.name} · Stock Engine`;
  view.replaceChildren();
  addSection("", body => renderHeader(body, data));
  addSection("Price", body => renderPriceChart(body, data));
  addSection("Key figures", body => renderKeyFigures(body, data));
  addSection("Financial history", body => renderHistory(body, data));
  addSection("Growth (CAGR)", body => renderCagr(body, data));
}

function route() {
  const token = ++routeToken;
  destroyChart("price");
  destroyChart("history");
  closeResults();
  window.scrollTo(0, 0);
  const parsed = parseRoute(location.hash);
  if (parsed.view === "home") return showHome();
  showTicker(parsed.ticker, token);
}

async function init() {
  setupSearch();
  const [index, bench, metaJson] = await Promise.all([
    fetchJson("data/search.json"), fetchJson("data/benchmarks.json"), fetchJson("data/meta.json"),
  ]);
  searchIndex = index || [];
  benchmarks = bench;
  meta = metaJson;
  document.getElementById("updated").textContent = meta && meta.updated ? meta.updated : DASH;
  window.addEventListener("hashchange", route);
  // Colours are read from CSS variables when a chart is drawn, so redraw on a theme switch.
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", route);
  route();
}

init();
