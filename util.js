// Small helpers shared by every view: escaping, ids, dates and money.

export function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

// Escape, then turn bare URLs into links (used for house manual notes).
export function linkify(s) {
  return esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
    .replace(/\n/g, "<br>");
}

export function newId(prefix = "") {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// ---------- dates (always local YYYY-MM-DD strings) ----------

const z = (n) => String(n).padStart(2, "0");

export function todayStr(d = new Date()) {
  return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate());
}

export function parseDate(s) {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function isDateStr(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
}

export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return todayStr(d);
}

function addMonthsClamped(s, n) {
  const d = parseDate(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return todayStr(d);
}

export function addInterval(s, n, unit) {
  n = Math.max(1, Number(n) || 1);
  if (unit === "day") return addDays(s, n);
  if (unit === "week") return addDays(s, 7 * n);
  if (unit === "month") return addMonthsClamped(s, n);
  if (unit === "year") return addMonthsClamped(s, 12 * n);
  return s;
}

// Whole days from a to b (positive when b is later).
export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}

export function fmtDate(s, withWeekday = true) {
  const d = parseDate(s);
  const opts = { day: "numeric", month: "short" };
  if (withWeekday) opts.weekday = "short";
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString("en-GB", opts);
}

// "today", "tomorrow", "Thursday", "3 days late", "12 Jan"
export function relDay(s) {
  const n = daysBetween(todayStr(), s);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (n < 0) return (-n) + " days late";
  if (n < 7) return parseDate(s).toLocaleDateString("en-GB", { weekday: "long" });
  return fmtDate(s, false);
}

export function monthKey(s) {
  return String(s).slice(0, 7);
}

export function monthLabel(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

export function shiftMonth(key, n) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return d.getFullYear() + "-" + z(d.getMonth() + 1);
}

export const UNITS = [
  { value: "day", label: "days" },
  { value: "week", label: "weeks" },
  { value: "month", label: "months" },
  { value: "year", label: "years" },
  { value: "once", label: "one-off" }
];

export function everyLabel(n, unit) {
  n = Number(n) || 1;
  if (unit === "once") return "one-off";
  const names = { day: ["daily", "days"], week: ["weekly", "weeks"], month: ["monthly", "months"], year: ["yearly", "years"] };
  const pair = names[unit] || names.week;
  return n === 1 ? pair[0] : "every " + n + " " + pair[1];
}

// ---------- money ----------

const eur0 = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0, minimumFractionDigits: 0 });
const eur2 = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 2, minimumFractionDigits: 2 });

export function fmtEur(n, decimals) {
  n = Number(n) || 0;
  if (decimals === undefined) decimals = Math.round(n) === n ? 0 : 2;
  return (decimals ? eur2 : eur0).format(n);
}

// Accepts "1234.5", "1.234,50", "12,5", "€ 40" and returns a number (or null).
export function parseAmount(v, money = true) {
  if (typeof v === "number") return isFinite(v) ? v : null;
  let s = String(v || "").replace(/[€\s]/g, "");
  if (!s) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma > -1) {
    s = s.replace(/,(?=.*,)/g, "").replace(",", ".");
  } else if (money && lastDot > -1 && /^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) {
    // Dutch thousands: "2.250" means two thousand two hundred and fifty.
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  const f = money ? 100 : 1000;
  return isFinite(n) ? Math.round(n * f) / f : null;
}

export function initial(name) {
  return String(name || "?").trim().charAt(0).toUpperCase() || "?";
}
