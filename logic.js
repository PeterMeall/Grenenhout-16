// Shared rules for jobs, bins and money, used by several tabs.

import { state, patch, me, memberIds, nameOf } from "./store.js";
import { todayStr, addInterval, addDays, daysBetween, monthKey } from "./util.js";

// ---------- jobs ----------

export function activeJobs() {
  return state.jobs.filter((j) => !j.done && j.nextDue)
    .sort((a, b) => (a.nextDue < b.nextDue ? -1 : a.nextDue > b.nextDue ? 1 : String(a.title).localeCompare(String(b.title))));
}

export function whoseTurn(job) {
  if (job.who === "alternate") {
    const ids = memberIds();
    return job.turn && ids.includes(job.turn) ? job.turn : ids[0] || null;
  }
  if (job.who && job.who !== "anyone") return job.who;
  return null;
}

export function whoLabel(job) {
  const uid = whoseTurn(job);
  if (!uid) return "";
  return job.who === "alternate" ? nameOf(uid) + "'s turn" : nameOf(uid);
}

export function completeJob(job) {
  const today = todayStr();
  const history = [{ date: today, by: me() }].concat(job.history || []).slice(0, 12);
  const fields = { lastDone: today, lastBy: me(), history };
  if (job.unit === "once") {
    fields.done = true;
  } else {
    let next = addInterval(job.fromDue ? job.nextDue : today, job.every, job.unit);
    let guard = 0;
    while (daysBetween(today, next) <= 0 && guard++ < 500) next = addInterval(next, job.every, job.unit);
    fields.nextDue = next;
  }
  if (job.who === "alternate") {
    const current = whoseTurn(job);
    const others = memberIds().filter((id) => id !== current);
    if (others.length) fields.turn = others[0];
  }
  patch("jobs", job.id, fields);
}

export function snoozeJob(job, days = 7) {
  const base = daysBetween(todayStr(), job.nextDue) < 0 ? todayStr() : job.nextDue;
  patch("jobs", job.id, { nextDue: addDays(base, days) });
}

export const JOB_CATS = [
  { value: "chore", label: "Chore" },
  { value: "maintenance", label: "Maintenance" },
  { value: "admin", label: "Tax and admin" }
];

// ---------- bins ----------

export const BIN_COLOURS = [
  { value: "green", label: "Green (GFT)" },
  { value: "grey", label: "Grey (rest)" },
  { value: "blue", label: "Blue (paper)" },
  { value: "orange", label: "Orange (plastic, PMD)" },
  { value: "yellow", label: "Yellow" },
  { value: "brown", label: "Brown" }
];

export function nextBinDate(bin, from = todayStr()) {
  if (!bin.startDate) return null;
  const step = 7 * Math.max(1, Number(bin.everyWeeks) || 1);
  const diff = daysBetween(bin.startDate, from);
  if (diff <= 0) return bin.startDate;
  const k = Math.ceil(diff / step);
  return addDays(bin.startDate, k * step);
}

export function upcomingBins() {
  return state.bins.map((b) => ({ bin: b, date: nextBinDate(b) }))
    .filter((x) => x.date)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// ---------- money ----------

const PER_MONTH = { monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };

export function monthlyOf(fc) {
  return (Number(fc.amount) || 0) * (PER_MONTH[fc.frequency] || 1);
}

export function moneySummary(month = monthKey(todayStr())) {
  const incomes = (state.money.incomes || []);
  const totalIn = incomes.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const fixed = state.fixedCosts.reduce((s, f) => s + monthlyOf(f), 0);
  const setAside = state.fixedCosts.filter((f) => f.frequency !== "monthly").reduce((s, f) => s + monthlyOf(f), 0);
  const room = totalIn - fixed;
  const cats = state.spendCats.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  const spends = state.spends.filter((s) => monthKey(s.date || "") === month);
  const spentByCat = {};
  spends.forEach((s) => { spentByCat[s.catId] = (spentByCat[s.catId] || 0) + (Number(s.amount) || 0); });
  const budgeted = cats.reduce((s, c) => s + (Number(c.monthlyBudget) || 0), 0);
  const spent = spends.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const estimates = state.fixedCosts.filter((f) => f.estimate).length;
  return { totalIn, fixed, setAside, room, cats, spends, spentByCat, budgeted, spent, unallocated: room - budgeted, estimates };
}

export const FREQUENCIES = [
  { value: "monthly", label: "Every month" },
  { value: "quarterly", label: "Every quarter" },
  { value: "yearly", label: "Once a year" }
];

export const FIXED_CATS = ["Housing", "Utilities", "Insurance", "Tax", "Subscriptions", "Transport", "Other"];
