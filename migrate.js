// One-off upgrade from the moving-house version of the app.
//
// Runs once, on whichever phone opens the new version first (a transaction
// on meta/app makes sure it can't run twice). It turns the old shopping
// lists into the new format, adds a Groceries list and fills the new
// sections with starter content.
//
// This file is in a public repo, so it deliberately holds no amounts,
// names or other personal details: everything starts at €0 and gets filled
// in inside the app, where only the two of you can see it.

import * as fb from "./fb.js";
import { db } from "./store.js";
import { todayStr, addDays, newId } from "./util.js";

export const KEYS_DATE_DEFAULT = "2026-12-01";

// [title, category, every, unit, first due in N days, who, countFromDue]
const JOBS = [
  ["Test the smoke alarms", "maintenance", 1, "month", 10, "anyone", false],
  ["Clean the dishwasher filter", "maintenance", 1, "month", 14, "anyone", false],
  ["Hot wash and clean the washing machine drawer", "maintenance", 1, "month", 21, "anyone", false],
  ["Clean the fridge", "chore", 1, "month", 18, "alternate", false],
  ["Clean or replace the ventilation filters", "maintenance", 6, "month", 30, "anyone", false],
  ["Book the heat pump service", "maintenance", 1, "year", 60, "anyone", false],
  ["Trim the hedges and boundary planting", "maintenance", 6, "month", 120, "anyone", false],
  ["Clear the gutters and roof drains", "maintenance", 1, "year", 300, "anyone", false],
  ["Check the solar panels are producing", "maintenance", 3, "month", 45, "anyone", false],
  ["Clean the bathroom", "chore", 1, "week", 3, "alternate", false],
  ["Hoover and mop downstairs", "chore", 1, "week", 4, "alternate", false],
  ["Change the bed sheets", "chore", 2, "week", 6, "alternate", false],
  ["Request a voorlopige aanslag for the mortgage interest", "admin", 1, "year", 30, "anyone", true],
  ["Download the mortgage annual statement (jaaroverzicht)", "admin", 1, "year", 74, "anyone", true],
  ["Check the WOZ value and municipal tax bill", "admin", 1, "year", 87, "anyone", true],
  ["File the income tax return (deadline 1 May)", "admin", 1, "year", 119, "anyone", true],
  ["Review home and contents insurance", "admin", 1, "year", 330, "anyone", true],
  ["Review the energy contract", "admin", 1, "year", 330, "anyone", true]
];

// [name, category, frequency]
const FIXED_COSTS = [
  ["Mortgage", "Housing", "monthly"],
  ["Parking court contribution", "Housing", "yearly"],
  ["Energy", "Utilities", "monthly"],
  ["Water", "Utilities", "monthly"],
  ["Internet and TV", "Utilities", "monthly"],
  ["Home and contents insurance", "Insurance", "monthly"],
  ["Life insurance", "Insurance", "monthly"],
  ["Legal expenses insurance", "Insurance", "monthly"],
  ["Municipal taxes (gemeentelijke belastingen)", "Tax", "yearly"],
  ["Water board tax (waterschapsbelasting)", "Tax", "yearly"],
  ["Streaming and subscriptions", "Subscriptions", "monthly"]
];

const SPEND_CATS = ["Groceries", "Eating out", "Household and DIY", "House and garden projects", "Days out and holidays", "Other"];

// [category, title]
const MANUAL = [
  ["Where is…", "Main water stopcock"],
  ["Where is…", "Fuse box (meterkast)"],
  ["Where is…", "Electricity and water meters"],
  ["Where is…", "Heat pump and its manual"],
  ["Home info", "Wi-Fi for guests"],
  ["Home info", "Parking spot and shared parking court"],
  ["Contacts", "Neighbours"],
  ["Contacts", "Heat pump installer or service company"],
  ["Contacts", "Builder or developer (warranty)"],
  ["Contacts", "Power or water outage numbers"],
  ["Appliances", "Manuals and warranties"],
  ["Paint and materials", "Paint colours per room"]
];

export async function runMigration() {
  const metaRef = fb.doc(db, "meta", "app");
  let claimed = false;
  try {
    claimed = await fb.runTransaction(db, async (t) => {
      const snap = await t.get(metaRef);
      if (snap.exists() && (snap.data().version || 0) >= 2) return false;
      t.set(metaRef, { version: 2, migratedAt: Date.now() }, { merge: true });
      return true;
    });
  } catch (err) {
    // Offline or not allowed yet: try again next time the app opens.
    console.warn("migration not run", err);
    return false;
  }
  if (!claimed) return false;

  const today = todayStr();
  const writes = [];
  const set = (col, id, data, merge) =>
    writes.push(fb.setDoc(fb.doc(db, col, id), data, merge ? { merge: true } : undefined));

  // Shopping lists: array of items -> map of entries (so both phones can
  // add and tick at the same time without overwriting each other).
  const lists = await fb.getDocs(fb.collection(db, "lists"));
  let hasGroceries = false;
  let minOrder = 0;
  lists.docs.forEach((d) => {
    const data = d.data();
    if (/grocer|boodschap/i.test(data.name || "")) hasGroceries = true;
    minOrder = Math.min(minOrder, data.order || 0);
    if (Array.isArray(data.items) && !data.entries) {
      const entries = {};
      data.items.forEach((it, i) => {
        entries[it.id || newId("e")] = {
          text: it.text || "", note: it.note || "", checked: !!it.checked, at: i, by: null
        };
      });
      set("lists", d.id, { name: data.name || "List", order: data.order || 0, entries, recent: [] });
    }
  });
  if (!hasGroceries) {
    set("lists", "groceries", { name: "Groceries", order: minOrder - 1, entries: {}, recent: [] });
  }

  JOBS.forEach((j, i) => {
    set("jobs", "seed-job-" + i, {
      title: j[0], category: j[1], every: j[2], unit: j[3],
      nextDue: addDays(today, j[4]), who: j[5], fromDue: j[6],
      notes: "", history: [], createdAt: Date.now()
    });
  });
  FIXED_COSTS.forEach((f, i) => {
    set("fixedCosts", "seed-fixed-" + i, {
      name: f[0], category: f[1], frequency: f[2], amount: 0, estimate: true, note: "", order: i
    });
  });
  SPEND_CATS.forEach((name, i) => {
    set("spendCats", "seed-cat-" + i, { name, monthlyBudget: 0, order: i });
  });
  MANUAL.forEach((m, i) => {
    set("manual", "seed-manual-" + i, { category: m[0], title: m[1], body: "", order: i });
  });
  set("house", "settings", { keysDate: KEYS_DATE_DEFAULT }, true);

  await Promise.all(writes).catch((err) => console.error("migration writes", err));
  return true;
}
