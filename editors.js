// Add/edit sheets that more than one tab can open.

import { state, add, patch, remove, me, memberIds, nameOf } from "./store.js";
import { openSheet } from "./sheet.js";
import { todayStr, addDays, isDateStr, everyLabel, fmtDate, esc } from "./util.js";
import { JOB_CATS, completeJob, snoozeJob } from "./logic.js";

function whoOptions() {
  return [{ value: "anyone", label: "Either of us" }, { value: "alternate", label: "Take turns" }]
    .concat(memberIds().map((id) => ({ value: id, label: nameOf(id) })));
}

export function editJob(job, defaults = {}) {
  const isNew = !job;
  job = job || {};
  const history = (job.history || []).slice(0, 5);
  const historyHtml = history.length
    ? '<div class="history"><div class="history-title">Last done</div>' + history.map((h) =>
      "<div>" + esc(fmtDate(h.date)) + (h.by ? " by " + esc(nameOf(h.by)) : "") + "</div>").join("") + "</div>"
    : "";
  openSheet({
    title: isNew ? "New job" : "Edit job",
    fields: [
      { name: "title", label: "What needs doing?", value: job.title || "", required: true, placeholder: "e.g. Descale the kettle" },
      { name: "category", label: "Type", type: "select", value: job.category || defaults.category || "chore", options: JOB_CATS },
      { name: "interval", label: "How often", type: "interval", value: { every: job.every || 1, unit: job.unit || defaults.unit || "week" } },
      { name: "nextDue", label: isNew ? "First due" : "Next due", type: "date", value: job.nextDue || todayStr(), required: true },
      { name: "who", label: "Who", type: "select", value: job.who || "anyone", options: whoOptions() },
      { name: "fromDue", type: "checkbox", value: !!job.fromDue, label: "Keep to a fixed date (for deadlines), rather than counting from when it was done" },
      { name: "notes", label: "Notes", type: "textarea", rows: 3, value: job.notes || "", placeholder: "Filter size, who to call, where the manual is…" }
    ].concat(historyHtml ? [{ type: "html", html: historyHtml }] : []),
    buttons: isNew ? [] : [
      { label: "✓ Mark done", onClick: () => completeJob(job) },
      { label: "Snooze a week", onClick: () => snoozeJob(job, 7) }
    ],
    onSave: (v) => {
      if (!isDateStr(v.nextDue)) return false;
      const data = {
        title: v.title, category: v.category, every: v.interval.every, unit: v.interval.unit,
        nextDue: v.nextDue, who: v.who, fromDue: v.fromDue, notes: v.notes
      };
      if (isNew) add("jobs", Object.assign(data, { history: [], createdAt: Date.now(), createdBy: me() }));
      else patch("jobs", job.id, Object.assign(data, { done: false }));
    },
    onDelete: isNew ? null : () => remove("jobs", job.id),
    deleteLabel: "Delete job"
  });
}

export function logSpend(spend, defaults = {}) {
  const isNew = !spend;
  spend = spend || {};
  const cats = state.spendCats.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  if (!cats.length) {
    openSheet({ title: "No categories yet", intro: "<p>Add a spending category in the Money tab first.</p>" });
    return;
  }
  openSheet({
    title: isNew ? "Log spending" : "Edit spending",
    fields: [
      { name: "amount", label: "Amount", type: "amount", value: spend.amount != null ? spend.amount : "", required: true, placeholder: "0,00" },
      { name: "catId", label: "Category", type: "select", value: spend.catId || defaults.catId || cats[0].id, options: cats.map((c) => ({ value: c.id, label: c.name })) },
      { name: "desc", label: "What for (optional)", value: spend.desc || "", placeholder: "e.g. Albert Heijn" },
      { name: "date", label: "Date", type: "date", value: spend.date || todayStr(), required: true }
    ],
    onSave: (v) => {
      if (v.amount == null || !isDateStr(v.date)) return false;
      const data = { amount: v.amount, catId: v.catId, desc: v.desc, date: v.date };
      if (isNew) add("spends", Object.assign(data, { by: me(), at: Date.now() }));
      else patch("spends", spend.id, data);
    },
    onDelete: isNew ? null : () => remove("spends", spend.id)
  });
}

export function editEvent(ev) {
  const isNew = !ev;
  ev = ev || {};
  openSheet({
    title: isNew ? "Add something coming up" : "Edit",
    fields: [
      { name: "title", label: "What", value: ev.title || "", required: true, placeholder: "e.g. Housewarming, parents visiting" },
      { name: "date", label: "Date", type: "date", value: ev.date || addDays(todayStr(), 7), required: true },
      { name: "note", label: "Note", type: "textarea", rows: 2, value: ev.note || "" }
    ],
    onSave: (v) => {
      if (!isDateStr(v.date)) return false;
      const data = { title: v.title, date: v.date, note: v.note };
      if (isNew) add("events", Object.assign(data, { by: me() }));
      else patch("events", ev.id, data);
    },
    onDelete: isNew ? null : () => remove("events", ev.id)
  });
}

export { everyLabel };
