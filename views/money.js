import { state, add, put, patch, remove, newDocId } from "../store.js";
import { esc, todayStr, monthKey, monthLabel, shiftMonth, fmtEur, fmtDate, relDay, newId, daysBetween } from "../util.js";
import { moneySummary, monthlyOf, FREQUENCIES, FIXED_CATS, activeJobs } from "../logic.js";
import { logSpend, editJob } from "../editors.js";
import { openSheet } from "../sheet.js";
import { nameOf } from "../store.js";

let month = monthKey(todayStr());
let showAllFixed = false;

const freqShort = { monthly: "/month", quarterly: "/quarter", yearly: "/year" };

function bar(spent, budget) {
  const pct = budget > 0 ? Math.min(100, Math.round(100 * spent / budget)) : (spent > 0 ? 100 : 0);
  const over = budget > 0 ? spent > budget : spent > 0;
  return '<div class="bar"><div class="bar-fill' + (over ? " over" : "") + '" style="width:' + pct + '%"></div></div>';
}

function summaryHtml(m) {
  const incomes = state.money.incomes || [];
  if (!incomes.length) {
    return '<section class="card">' +
      '<div class="card-title">Your joint account</div>' +
      '<p class="muted">Start with what goes in each month: what you each pay into the joint account. Then fill in the fixed costs below, and the app works out your speelruimte.</p>' +
      '<button type="button" class="btn btn-primary" data-act="income-add">+ Add what goes in</button></section>';
  }
  const fixedPct = m.totalIn > 0 ? Math.min(100, Math.round(100 * m.fixed / m.totalIn)) : 0;
  return '<section class="card">' +
    '<div class="card-title">Every month</div>' +
    '<div class="sum-line"><span>In</span><b>' + esc(fmtEur(m.totalIn)) + "</b></div>" +
    '<ul class="rows plain compact">' + incomes.map((i) =>
      '<li class="row"><button type="button" class="row-main inline" data-act="income-edit" data-id="' + esc(i.id) + '"><span class="row-title">' + esc(i.name) + '</span><span class="amount">' + esc(fmtEur(i.amount)) + "</span></button></li>").join("") +
    '<li class="row"><button type="button" class="text-btn" data-act="income-add">+ Add income</button></li></ul>' +
    '<div class="sum-line"><span>Fixed costs</span><b>− ' + esc(fmtEur(m.fixed)) + "</b></div>" +
    (m.setAside > 0 ? '<div class="sum-note">including ' + esc(fmtEur(m.setAside)) + " to put aside for bills that come quarterly or yearly</div>" : "") +
    '<div class="split-bar"><div class="split-fixed" style="width:' + fixedPct + '%"></div></div>' +
    '<div class="sum-line total"><span>Speelruimte</span><b class="' + (m.room < 0 ? "neg" : "") + '">' + esc(fmtEur(m.room)) + "</b></div>" +
    (m.estimates ? '<div class="sum-note">' + m.estimates + " fixed cost" + (m.estimates === 1 ? " is" : "s are") + " still an estimate.</div>" : "") +
    "</section>";
}

function monthHtml(m) {
  const isNow = month === monthKey(todayStr());
  const catRows = m.cats.map((c) => {
    const spent = m.spentByCat[c.id] || 0;
    const budget = Number(c.monthlyBudget) || 0;
    const left = budget - spent;
    return '<li class="row cat-row"><button type="button" class="row-main" data-act="spend-add" data-cat="' + c.id + '">' +
      '<span class="cat-top"><span class="row-title">' + esc(c.name) + '</span><span class="amount">' + esc(fmtEur(spent, 0)) +
      (budget ? '<span class="muted"> / ' + esc(fmtEur(budget, 0)) + "</span>" : "") + "</span></span>" +
      bar(spent, budget) +
      (budget ? '<span class="row-sub">' + (left >= 0 ? esc(fmtEur(left, 0)) + " left" : '<b class="late-text">' + esc(fmtEur(-left, 0)) + " over</b>") + "</span>" : "") +
      '</button><button type="button" class="icon-btn" data-act="cat-edit" data-id="' + c.id + '" aria-label="Edit ' + esc(c.name) + '">✎</button></li>';
  }).join("");
  let allocNote = "";
  if (m.totalIn > 0 && m.budgeted > 0) {
    allocNote = m.unallocated >= 0
      ? '<div class="sum-note">' + esc(fmtEur(m.unallocated, 0)) + " of your speelruimte isn't in a category. That's your buffer, or savings.</div>"
      : '<div class="sum-note warn">Your category budgets add up to ' + esc(fmtEur(-m.unallocated, 0)) + " more than your speelruimte.</div>";
  } else if (!m.budgeted && m.cats.length) {
    allocNote = '<div class="sum-note">Tap ✎ on a category to give it a monthly budget.</div>';
  }
  const spends = m.spends.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.at || 0) - (a.at || 0)));
  const catName = {};
  m.cats.forEach((c) => { catName[c.id] = c.name; });
  return '<section class="card">' +
    '<div class="month-nav"><button type="button" class="icon-btn" data-act="month-prev" aria-label="Previous month">‹</button>' +
    '<div class="card-title">' + esc(monthLabel(month)) + '</div>' +
    '<button type="button" class="icon-btn" data-act="month-next" aria-label="Next month"' + (isNow ? " disabled" : "") + ">›</button></div>" +
    (m.budgeted ? '<div class="big-num' + (m.budgeted - m.spent < 0 ? " neg" : "") + '">' + esc(fmtEur(m.budgeted - m.spent, 0)) + "<span> " + (m.budgeted - m.spent < 0 ? "over" : "left") + " of " + esc(fmtEur(m.budgeted, 0)) + "</span></div>" + bar(m.spent, m.budgeted)
      : '<div class="big-num">' + esc(fmtEur(m.spent, 0)) + "<span> spent</span></div>") +
    '<ul class="rows cats">' + catRows + "</ul>" +
    allocNote +
    '<div class="btn-row"><button type="button" class="btn btn-primary" data-act="spend-add">+ Log spending</button>' +
    '<button type="button" class="btn btn-soft" data-act="cat-add">+ Category</button></div>' +
    "</section>" +
    (spends.length ? '<section class="card"><div class="card-title small-title">Spending in ' + esc(monthLabel(month).split(" ")[0]) + '</div><ul class="rows plain">' +
      spends.map((s) => '<li class="row"><button type="button" class="row-main inline" data-act="spend-edit" data-id="' + s.id + '">' +
        '<span><span class="row-title">' + esc(s.desc || catName[s.catId] || "Spending") + '</span><span class="row-sub">' + esc(fmtDate(s.date)) + " · " + esc(catName[s.catId] || "No category") + (s.by ? " · " + esc(nameOf(s.by)) : "") + "</span></span>" +
        '<span class="amount">' + esc(fmtEur(s.amount, 2)) + "</span></button></li>").join("") + "</ul></section>" : "");
}

function fixedHtml() {
  const costs = state.fixedCosts.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  const groups = {};
  costs.forEach((c) => { (groups[c.category || "Other"] = groups[c.category || "Other"] || []).push(c); });
  const order = FIXED_CATS.filter((c) => groups[c]).concat(Object.keys(groups).filter((c) => FIXED_CATS.indexOf(c) === -1));
  const body = order.map((cat) => {
    const total = groups[cat].reduce((s, c) => s + monthlyOf(c), 0);
    return '<div class="group-head"><span>' + esc(cat) + '</span><span class="amount">' + esc(fmtEur(total, 0)) + "/month</span></div>" +
      '<ul class="rows plain compact">' + groups[cat].map((c) =>
        '<li class="row"><button type="button" class="row-main inline" data-act="fixed-edit" data-id="' + c.id + '">' +
        '<span><span class="row-title">' + esc(c.name) + (c.estimate ? ' <span class="tag">estimate</span>' : "") + "</span>" +
        (c.note ? '<span class="row-sub">' + esc(c.note) + "</span>" : "") + "</span>" +
        '<span class="amount">' + (Number(c.amount) ? esc(fmtEur(c.amount)) + '<span class="muted small">' + esc(freqShort[c.frequency] || "") + "</span>" : '<span class="muted">add amount</span>') + "</span>" +
        "</button></li>").join("") + "</ul>";
  }).join("");
  return '<section class="card">' +
    '<div class="card-head"><div class="card-title">Fixed costs</div><button type="button" class="text-btn" data-act="fixed-add">+ Add</button></div>' +
    '<p class="muted small">Mark a cost as an estimate until the real bill or contract comes in.</p>' +
    (costs.length ? body : '<div class="empty">No fixed costs yet.</div>') +
    "</section>";
}

function adminHtml() {
  const admin = activeJobs().filter((j) => j.category === "admin");
  return '<section class="card">' +
    '<div class="card-head"><div class="card-title">Tax and admin</div><button type="button" class="text-btn" data-act="admin-add">+ Add</button></div>' +
    (admin.length ? '<ul class="rows plain">' + admin.map((j) => {
      const late = daysBetween(todayStr(), j.nextDue) < 0;
      return '<li class="row"><button type="button" class="row-main" data-act="job-edit" data-id="' + j.id + '"><span class="row-title">' + esc(j.title) + '</span><span class="row-sub">' +
        (late ? '<b class="late-text">' + esc(relDay(j.nextDue)) + "</b>" : esc(fmtDate(j.nextDue))) + "</span></button></li>";
    }).join("") + "</ul>" : '<div class="empty">Nothing yet.</div>') +
    '<p class="muted small">These also appear in Home → Jobs and on the Today screen when they\'re due.</p></section>';
}

export function render() {
  const m = moneySummary(month);
  return '<header class="page-head"><h1>Money</h1></header><div class="stack">' +
    summaryHtml(m) + monthHtml(m) + fixedHtml() + adminHtml() + "</div>";
}

// ---------- editors ----------

function editIncome(inc) {
  const isNew = !inc;
  inc = inc || {};
  const incomes = (state.money.incomes || []).slice();
  openSheet({
    title: isNew ? "Money in" : "Edit",
    intro: isNew ? '<p class="muted">Add one line each for what you pay in, plus anything else that lands in the joint account every month (for example a monthly tax refund from a voorlopige aanslag).</p>' : "",
    fields: [
      { name: "name", label: "Name", value: inc.name || "", required: true, placeholder: "e.g. Peter's contribution" },
      { name: "amount", label: "Amount per month", type: "amount", value: inc.amount != null ? inc.amount : "", required: true }
    ],
    onSave: (v) => {
      if (v.amount == null) return false;
      if (isNew) incomes.push({ id: newId("in"), name: v.name, amount: v.amount });
      else {
        const i = incomes.findIndex((x) => x.id === inc.id);
        if (i > -1) incomes[i] = { id: inc.id, name: v.name, amount: v.amount };
      }
      put("money", "settings", { incomes }, true);
    },
    onDelete: isNew ? null : () => put("money", "settings", { incomes: incomes.filter((x) => x.id !== inc.id) }, true)
  });
}

function editFixed(fc) {
  const isNew = !fc;
  fc = fc || {};
  const cats = FIXED_CATS.slice();
  if (fc.category && cats.indexOf(fc.category) === -1) cats.push(fc.category);
  openSheet({
    title: isNew ? "New fixed cost" : fc.name,
    fields: [
      { name: "name", label: "Name", value: fc.name || "", required: true },
      { name: "amount", label: "Amount", type: "amount", value: fc.amount ? fc.amount : "", placeholder: "0,00" },
      { name: "frequency", label: "How often", type: "select", value: fc.frequency || "monthly", options: FREQUENCIES },
      { name: "category", label: "Group", type: "select", value: fc.category || "Other", options: cats.map((c) => ({ value: c, label: c })) },
      { name: "estimate", type: "checkbox", value: isNew ? true : !!fc.estimate, label: "This is an estimate for now" },
      { name: "note", label: "Note", value: fc.note || "", placeholder: "e.g. paid on the 28th, contract ends March" }
    ],
    onSave: (v) => {
      const data = { name: v.name, amount: v.amount || 0, frequency: v.frequency, category: v.category, estimate: v.estimate, note: v.note };
      if (isNew) {
        const maxOrder = state.fixedCosts.reduce((m, c) => Math.max(m, c.order || 0), 0);
        add("fixedCosts", Object.assign(data, { order: maxOrder + 1 }));
      } else patch("fixedCosts", fc.id, data);
    },
    onDelete: isNew ? null : () => remove("fixedCosts", fc.id)
  });
}

function editCat(cat) {
  const isNew = !cat;
  cat = cat || {};
  openSheet({
    title: isNew ? "New category" : cat.name,
    fields: [
      { name: "name", label: "Name", value: cat.name || "", required: true, placeholder: "e.g. Pets, Gifts" },
      { name: "monthlyBudget", label: "Budget per month", type: "amount", value: cat.monthlyBudget || "", placeholder: "0" }
    ],
    onSave: (v) => {
      const data = { name: v.name, monthlyBudget: v.monthlyBudget || 0 };
      if (isNew) {
        const maxOrder = state.spendCats.reduce((m, c) => Math.max(m, c.order || 0), 0);
        add("spendCats", Object.assign(data, { order: maxOrder + 1 }));
      } else patch("spendCats", cat.id, data);
    },
    onDelete: isNew ? null : () => remove("spendCats", cat.id),
    deleteLabel: "Delete category"
  });
}

export const actions = {
  "month-prev": () => { month = shiftMonth(month, -1); },
  "month-next": () => { if (month < monthKey(todayStr())) month = shiftMonth(month, 1); },
  "income-add": () => editIncome(null),
  "income-edit": (d) => { const i = (state.money.incomes || []).find((x) => x.id === d.id); if (i) editIncome(i); },
  "fixed-add": () => editFixed(null),
  "fixed-edit": (d) => { const f = state.fixedCosts.find((x) => x.id === d.id); if (f) editFixed(f); },
  "cat-add": () => editCat(null),
  "cat-edit": (d) => { const c = state.spendCats.find((x) => x.id === d.id); if (c) editCat(c); },
  "spend-add": (d) => logSpend(null, { catId: d.cat }),
  "spend-edit": (d) => { const s = state.spends.find((x) => x.id === d.id); if (s) logSpend(s); },
  "admin-add": () => editJob(null, { category: "admin", unit: "year" })
};

export { newDocId };
