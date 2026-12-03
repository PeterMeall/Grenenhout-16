import { state, me, nameOf } from "../store.js";
import { esc, todayStr, daysBetween, relDay, fmtDate, fmtEur, monthKey, monthLabel } from "../util.js";
import { activeJobs, whoLabel, completeJob, upcomingBins, moneySummary } from "../logic.js";
import { editJob, editEvent } from "../editors.js";
import { HERO_PHOTO } from "../assets-data.js";
import { KEYS_DATE_DEFAULT } from "../migrate.js";
import { binDot } from "./home.js";

function greeting() {
  const h = new Date().getHours();
  const part = h < 6 ? "Night" : h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening";
  const name = state.members[me()] && state.members[me()].name;
  return part + (name ? ", " + esc(name) : "");
}

export function jobRow(job, opts = {}) {
  const late = daysBetween(todayStr(), job.nextDue) < 0;
  const due = relDay(job.nextDue);
  const who = whoLabel(job);
  return '<li class="row job-row' + (late ? " late" : "") + '">' +
    '<button type="button" class="tick" data-act="job-done" data-id="' + job.id + '" aria-label="Mark ' + esc(job.title) + ' as done"></button>' +
    '<button type="button" class="row-main" data-act="job-edit" data-id="' + job.id + '">' +
    '<span class="row-title">' + esc(job.title) + "</span>" +
    '<span class="row-sub">' + (late ? '<b class="late-text">' + esc(due) + "</b>" : "Due " + esc(due)) +
    (who ? ' · <span class="who">' + esc(who) + "</span>" : "") +
    (opts.showEvery ? " · " + esc(opts.everyText || "") : "") + "</span>" +
    "</button></li>";
}

export function render() {
  const today = todayStr();
  const keysDate = state.house.keysDate || KEYS_DATE_DEFAULT;
  const dayNum = daysBetween(keysDate, today) + 1;
  const chip = dayNum > 0
    ? '<div class="day-chip"><span class="num">' + dayNum + '</span><span class="lbl">' + (dayNum === 1 ? "first day" : "days") + "<br>in the house</span></div>"
    : "";

  // Bins
  const bins = upcomingBins();
  let binsHtml;
  if (!state.bins.length) {
    binsHtml = '<button type="button" class="card card-link" data-act="go" data-tab="home" data-sub="bins">' +
      '<div class="card-title">Bin days</div><div class="muted">Set up your collection days once and they\'ll show here.</div></button>';
  } else {
    const soon = bins.filter((b) => daysBetween(today, b.date) <= 1);
    const next = bins.slice(0, 3);
    binsHtml = '<button type="button" class="card card-link bins-card' + (soon.length ? " alert" : "") + '" data-act="go" data-tab="home" data-sub="bins">' +
      '<div class="card-title">' + (soon.length
        ? (daysBetween(today, soon[0].date) === 0 ? "Bins go out today" : "Put the bins out tonight")
        : "Next bins") + "</div>" +
      '<div class="bin-list">' + next.map((b) =>
        '<div class="bin-line">' + binDot(b.bin.colour) + "<span>" + esc(b.bin.name) + '</span><span class="muted">' + esc(relDay(b.date)) + "</span></div>").join("") +
      "</div></button>";
  }

  // Jobs due this week
  const jobs = activeJobs();
  const dueSoon = jobs.filter((j) => daysBetween(today, j.nextDue) <= 6);
  const jobsHtml = '<section class="card">' +
    '<div class="card-head"><div class="card-title">This week</div>' +
    '<button type="button" class="text-btn" data-act="go" data-tab="home" data-sub="jobs">All jobs</button></div>' +
    (dueSoon.length
      ? '<ul class="rows">' + dueSoon.map((j) => jobRow(j)).join("") + "</ul>"
      :'<div class="empty">Nothing due this week. Enjoy the house.</div>') +
    "</section>";

  // Shopping
  const lists = state.lists.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  const main = lists[0];
  let shopHtml = "";
  if (main) {
    const open = Object.values(main.entries || {}).filter((e) => !e.checked).sort((a, b) => (a.at || 0) - (b.at || 0));
    shopHtml = '<button type="button" class="card card-link" data-act="go" data-tab="shop">' +
      '<div class="card-head"><div class="card-title">' + esc(main.name) + '</div><span class="count-pill">' + open.length + "</span></div>" +
      (open.length
        ? '<div class="chips">' + open.slice(0, 8).map((e) => '<span class="chip">' + esc(e.text) + "</span>").join("") +
          (open.length > 8 ? '<span class="chip more">+' + (open.length - 8) + "</span>" : "") + "</div>"
        : '<div class="muted">The list is empty.</div>') +
      "</button>";
  }

  // Coming up: events in the next 60 days and jobs due in 1 to 4 weeks
  const upcoming = state.events.filter((e) => e.date && daysBetween(today, e.date) >= 0 && daysBetween(today, e.date) <= 60)
    .map((e) => ({ date: e.date, html: '<button type="button" class="row-main" data-act="event-edit" data-id="' + e.id + '"><span class="row-title">' + esc(e.title) + '</span><span class="row-sub">' + esc(fmtDate(e.date)) + " · " + esc(relDay(e.date)) + "</span></button>" }))
    .concat(jobs.filter((j) => { const d = daysBetween(today, j.nextDue); return d > 6 && d <= 28; })
      .map((j) => ({ date: j.nextDue, html: '<button type="button" class="row-main" data-act="job-edit" data-id="' + j.id + '"><span class="row-title">' + esc(j.title) + '</span><span class="row-sub">' + esc(fmtDate(j.nextDue)) + (j.category === "admin" ? " · tax and admin" : "") + "</span></button>" })))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const upHtml = '<section class="card">' +
    '<div class="card-head"><div class="card-title">Coming up</div>' +
    '<button type="button" class="text-btn" data-act="event-add">+ Add</button></div>' +
    (upcoming.length ? '<ul class="rows plain">' + upcoming.slice(0, 8).map((u) => '<li class="row">' + u.html + "</li>").join("") + "</ul>"
      : '<div class="empty">Nothing in the next few weeks.</div>') +
    "</section>";

  // Money glance
  const m = moneySummary(monthKey(today));
  let moneyHtml;
  if (!m.budgeted) {
    moneyHtml = '<button type="button" class="card card-link" data-act="go" data-tab="money"><div class="card-title">Money</div>' +
      '<div class="muted">Set up your monthly budget to see what\'s left to spend.</div></button>';
  } else {
    const left = m.budgeted - m.spent;
    const pct = Math.min(100, Math.round(100 * m.spent / m.budgeted));
    moneyHtml = '<button type="button" class="card card-link" data-act="go" data-tab="money">' +
      '<div class="card-head"><div class="card-title">' + esc(monthLabel(monthKey(today)).split(" ")[0]) + '</div><span class="muted small">day ' + new Date().getDate() + "</span></div>" +
      '<div class="big-num' + (left < 0 ? " neg" : "") + '">' + esc(fmtEur(left, 0)) + '<span> ' + (left < 0 ? "over budget" : "left to spend") + "</span></div>" +
      '<div class="bar"><div class="bar-fill' + (left < 0 ? " over" : "") + '" style="width:' + pct + '%"></div></div>' +
      '<div class="muted small">' + esc(fmtEur(m.spent, 0)) + " of " + esc(fmtEur(m.budgeted, 0)) + " spent</div></button>";
  }

  return '<div class="hero"><img src="' + HERO_PHOTO + '" alt=""></div>' +
    '<header class="page-head today-head"><div><h1>Grenenhout 16</h1><p class="subtitle">' + greeting() + "</p></div>" + chip +
    '<button type="button" class="icon-btn settings-btn" data-act="settings" aria-label="Settings">⚙︎</button></header>' +
    '<div class="stack">' + binsHtml + jobsHtml + shopHtml + moneyHtml + upHtml + "</div>";
}

export const actions = {
  "job-done": (d) => { const j = state.jobs.find((x) => x.id === d.id); if (j) completeJob(j); },
  "job-edit": (d) => { const j = state.jobs.find((x) => x.id === d.id); if (j) editJob(j); },
  "event-add": () => editEvent(null),
  "event-edit": (d) => { const e = state.events.find((x) => x.id === d.id); if (e) editEvent(e); }
};
