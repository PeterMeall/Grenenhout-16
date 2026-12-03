import { state, add, patch, remove, me, nameOf } from "../store.js";
import { esc, todayStr, daysBetween, everyLabel, relDay, fmtDate, isDateStr, monthKey, shiftMonth, monthLabel } from "../util.js";
import { activeJobs, JOB_CATS, BIN_COLOURS, upcomingBins, whoLabel } from "../logic.js";
import { editJob } from "../editors.js";
import { openSheet } from "../sheet.js";
import { jobRow } from "./today.js";

let sub = "jobs";
let catFilter = "all";

export function setSub(s) { if (s) sub = s; }

export function binDot(colour) {
  return '<span class="bin-dot bin-' + esc(colour || "grey") + '"></span>';
}

function segHtml() {
  const items = [["jobs", "Jobs"], ["bins", "Bins"], ["meters", "Meters"]];
  return '<div class="seg">' + items.map((i) =>
    '<button type="button" class="seg-btn' + (sub === i[0] ? " active" : "") + '" data-act="home-sub" data-sub="' + i[0] + '">' + i[1] + "</button>").join("") + "</div>";
}

// ---------- jobs ----------

function jobsHtml() {
  const today = todayStr();
  const all = activeJobs().filter((j) => catFilter === "all" || j.category === catFilter);
  const groups = [
    ["Overdue", all.filter((j) => daysBetween(today, j.nextDue) < 0)],
    ["This week", all.filter((j) => { const d = daysBetween(today, j.nextDue); return d >= 0 && d <= 6; })],
    ["Next few weeks", all.filter((j) => { const d = daysBetween(today, j.nextDue); return d > 6 && d <= 31; })],
    ["Later", all.filter((j) => daysBetween(today, j.nextDue) > 31)]
  ];
  const filters = [{ value: "all", label: "All" }].concat(JOB_CATS);
  const done = state.jobs.filter((j) => j.done);
  return '<div class="chips filter-chips">' + filters.map((f) =>
    '<button type="button" class="chip chip-btn' + (catFilter === f.value ? " on" : "") + '" data-act="job-filter" data-cat="' + f.value + '">' + esc(f.label) + "</button>").join("") + "</div>" +
    groups.filter((g) => g[1].length).map((g) =>
      '<section class="card"><div class="card-title small-title">' + g[0] + '</div><ul class="rows">' +
      g[1].map((j) => jobRow(j, { showEvery: true, everyText: everyLabel(j.every, j.unit) })).join("") + "</ul></section>").join("") +
    (all.length ? "" : '<div class="card"><div class="empty">No jobs here yet.</div></div>') +
    '<button type="button" class="btn btn-primary wide" data-act="job-add">+ Add a job</button>' +
    (done.length ? '<section class="card"><div class="card-title small-title">Finished one-offs</div><ul class="rows plain">' +
      done.slice(0, 10).map((j) => '<li class="row"><button type="button" class="row-main" data-act="job-edit" data-id="' + j.id + '"><span class="row-title done-text">' + esc(j.title) + '</span><span class="row-sub">' +
        (j.lastDone ? "Done " + esc(fmtDate(j.lastDone)) + (j.lastBy ? " by " + esc(nameOf(j.lastBy)) : "") : "") + "</span></button></li>").join("") +
      "</ul></section>" : "");
}

// ---------- bins ----------

function binsHtml() {
  const list = upcomingBins();
  return '<section class="card">' +
    (list.length
      ? '<ul class="rows">' + list.map((b) => {
        const d = daysBetween(todayStr(), b.date);
        return '<li class="row"><button type="button" class="row-main bin-row" data-act="bin-edit" data-id="' + b.bin.id + '">' +
          binDot(b.bin.colour) + '<span class="row-title">' + esc(b.bin.name) + '</span>' +
          '<span class="row-sub">' + (d <= 1 ? "<b>" + esc(relDay(b.date)) + "</b>" : esc(relDay(b.date))) + " · " + esc(everyLabel(b.bin.everyWeeks, "week")) + "</span></button></li>";
      }).join("") + "</ul>"
      : '<div class="empty">Add each bin once: pick a day it\'s collected and how often. The next date and a reminder the evening before show on the Today screen.</div>') +
    "</section>" +
    '<button type="button" class="btn btn-primary wide" data-act="bin-add">+ Add a bin</button>' +
    '<p class="muted small center">Tip: the collection calendar for your address is on your waste collector\'s website or app.</p>';
}

function editBin(bin) {
  const isNew = !bin;
  bin = bin || {};
  openSheet({
    title: isNew ? "Add a bin" : "Edit bin",
    fields: [
      { name: "name", label: "Name", value: bin.name || "", required: true, placeholder: "e.g. GFT, Restafval, Paper" },
      { name: "colour", label: "Colour", type: "select", value: bin.colour || "green", options: BIN_COLOURS },
      { name: "startDate", label: "A day it's collected", type: "date", value: bin.startDate || todayStr(), required: true, hint: "Any past or upcoming collection date works." },
      { name: "everyWeeks", label: "Every how many weeks", type: "number", value: bin.everyWeeks || 2 }
    ],
    onSave: (v) => {
      if (!isDateStr(v.startDate)) return false;
      const data = { name: v.name, colour: v.colour, startDate: v.startDate, everyWeeks: Math.max(1, Math.round(v.everyWeeks || 1)) };
      if (isNew) add("bins", data); else patch("bins", bin.id, data);
    },
    onDelete: isNew ? null : () => remove("bins", bin.id)
  });
}

// ---------- meters ----------

function readings() {
  return state.meters.filter((r) => isDateStr(r.date)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function num(v) { return typeof v === "number" && isFinite(v) ? v : null; }

// Usage between consecutive readings, assigned to the month of the later one.
function monthlyUsage() {
  const rs = readings();
  const months = {};
  for (let i = 1; i < rs.length; i++) {
    const a = rs[i - 1], b = rs[i];
    const k = monthKey(b.date);
    months[k] = months[k] || { elec: 0, water: 0, hasElec: false, hasWater: false };
    if (num(a.elecIn) != null && num(b.elecIn) != null) {
      let net = b.elecIn - a.elecIn;
      if (num(a.elecOut) != null && num(b.elecOut) != null) net -= (b.elecOut - a.elecOut);
      months[k].elec += net; months[k].hasElec = true;
    }
    if (num(a.water) != null && num(b.water) != null) { months[k].water += b.water - a.water; months[k].hasWater = true; }
  }
  return months;
}

function barChart(title, unit, values, labels) {
  const max = Math.max(1, ...values.map((v) => Math.abs(v || 0)));
  const w = 300, h = 110, gap = 4, bw = (w - gap * (values.length - 1)) / values.length;
  const bars = values.map((v, i) => {
    if (v == null) return "";
    const bh = Math.max(2, (Math.abs(v) / max) * (h - 20));
    const x = i * (bw + gap);
    return '<rect x="' + x.toFixed(1) + '" y="' + (h - 16 - bh).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" class="' + (v < 0 ? "bar-neg" : "bar-pos") + '"><title>' + esc(labels[i] + ": " + Math.round(v) + " " + unit) + "</title></rect>";
  }).join("");
  const lbls = labels.map((l, i) => '<text x="' + (i * (bw + gap) + bw / 2).toFixed(1) + '" y="' + (h - 3) + '" text-anchor="middle">' + esc(l) + "</text>").join("");
  return '<div class="chart"><div class="chart-title">' + esc(title) + "</div>" +
    '<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(title) + '">' + bars + lbls + "</svg></div>";
}

function metersHtml() {
  const rs = readings();
  const last = rs[rs.length - 1];
  const prev = rs[rs.length - 2];
  let latest = '<div class="empty">Take a photo-free note of the meters now and then (the first of the month is easy to remember). You\'ll see what you use each month, and spot it if something changes.</div>';
  if (last) {
    const days = prev ? Math.max(1, daysBetween(prev.date, last.date)) : null;
    const perDay = (a, b) => (num(a) != null && num(b) != null && days ? ((b - a) / days) : null);
    const eIn = prev ? perDay(prev.elecIn, last.elecIn) : null;
    const eOut = prev ? perDay(prev.elecOut, last.elecOut) : null;
    const wat = prev ? perDay(prev.water, last.water) : null;
    latest = '<div class="meter-latest"><div class="muted small">Last reading ' + esc(fmtDate(last.date)) + (last.by ? " by " + esc(nameOf(last.by)) : "") + "</div>" +
      '<div class="meter-grid">' +
      '<div><span class="lbl">Electricity used</span><span class="val">' + (num(last.elecIn) != null ? last.elecIn + " kWh" : "–") + "</span>" + (eIn != null ? '<span class="rate">' + eIn.toFixed(1) + " kWh/day</span>" : "") + "</div>" +
      '<div><span class="lbl">Returned (solar)</span><span class="val">' + (num(last.elecOut) != null ? last.elecOut + " kWh" : "–") + "</span>" + (eOut != null ? '<span class="rate">' + eOut.toFixed(1) + " kWh/day</span>" : "") + "</div>" +
      '<div><span class="lbl">Water</span><span class="val">' + (num(last.water) != null ? last.water + " m³" : "–") + "</span>" + (wat != null ? '<span class="rate">' + Math.round(wat * 1000) + " litres/day</span>" : "") + "</div>" +
      "</div></div>";
  }
  const usage = monthlyUsage();
  const nowKey = monthKey(todayStr());
  const keys = [];
  for (let i = 11; i >= 0; i--) keys.push(shiftMonth(nowKey, -i));
  const short = keys.map((k) => monthLabel(k).slice(0, 3));
  const hasAny = keys.some((k) => usage[k]);
  const charts = hasAny
    ? '<section class="card">' +
      barChart("Electricity, net (kWh per month)", "kWh", keys.map((k) => (usage[k] && usage[k].hasElec ? usage[k].elec : null)), short) +
      barChart("Water (m³ per month)", "m³", keys.map((k) => (usage[k] && usage[k].hasWater ? usage[k].water : null)), short) +
      '<div class="muted small">A month below zero means the solar panels gave back more than you used.</div></section>'
    : "";
  return '<section class="card">' + latest + "</section>" +
    '<button type="button" class="btn btn-primary wide" data-act="meter-add">+ Add a reading</button>' +
    charts +
    (rs.length ? '<section class="card"><div class="card-title small-title">All readings</div><ul class="rows plain">' +
      rs.slice().reverse().map((r) => '<li class="row"><button type="button" class="row-main" data-act="meter-edit" data-id="' + r.id + '"><span class="row-title">' + esc(fmtDate(r.date)) + '</span><span class="row-sub">' +
        [num(r.elecIn) != null ? "in " + r.elecIn : "", num(r.elecOut) != null ? "out " + r.elecOut : "", num(r.water) != null ? "water " + r.water : ""].filter(Boolean).map(esc).join(" · ") + "</span></button></li>").join("") +
      "</ul></section>" : "");
}

function editReading(r) {
  const isNew = !r;
  r = r || {};
  const last = readings().slice(-1)[0] || {};
  openSheet({
    title: isNew ? "Meter reading" : "Edit reading",
    intro: isNew && last.date ? '<p class="muted">Last time (' + esc(fmtDate(last.date)) + "): " +
      [num(last.elecIn) != null ? "used " + last.elecIn : "", num(last.elecOut) != null ? "returned " + last.elecOut : "", num(last.water) != null ? "water " + last.water : ""].filter(Boolean).map(esc).join(", ") + "</p>" : "",
    fields: [
      { name: "date", label: "Date", type: "date", value: r.date || todayStr(), required: true },
      { name: "elecIn", label: "Electricity used, total (kWh)", type: "number", value: r.elecIn != null ? r.elecIn : "", hint: "On a smart meter, add up the low and high tariff (1.8.1 + 1.8.2)." },
      { name: "elecOut", label: "Electricity returned, total (kWh)", type: "number", value: r.elecOut != null ? r.elecOut : "", hint: "2.8.1 + 2.8.2 on the meter." },
      { name: "water", label: "Water (m³)", type: "number", value: r.water != null ? r.water : "" }
    ],
    onSave: (v) => {
      if (!isDateStr(v.date)) return false;
      const data = { date: v.date, elecIn: v.elecIn, elecOut: v.elecOut, water: v.water };
      if (isNew) add("meters", Object.assign(data, { by: me() })); else patch("meters", r.id, data);
    },
    onDelete: isNew ? null : () => remove("meters", r.id)
  });
}

export function render() {
  const body = sub === "bins" ? binsHtml() : sub === "meters" ? metersHtml() : jobsHtml();
  return '<header class="page-head"><h1>Home</h1></header>' + segHtml() + '<div class="stack">' + body + "</div>";
}

export const actions = {
  "home-sub": (d) => { sub = d.sub; },
  "job-filter": (d) => { catFilter = d.cat; },
  "job-add": () => editJob(null, { category: catFilter !== "all" ? catFilter : "chore" }),
  "bin-add": () => editBin(null),
  "bin-edit": (d) => { const b = state.bins.find((x) => x.id === d.id); if (b) editBin(b); },
  "meter-add": () => editReading(null),
  "meter-edit": (d) => { const r = state.meters.find((x) => x.id === d.id); if (r) editReading(r); }
};

export { whoLabel };
