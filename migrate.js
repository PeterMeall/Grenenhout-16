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
  ["Contacts", "Heat pump installer or service company"],
  ["Contacts", "Builder or developer (warranty)"],
  ["Contacts", "Power or water outage numbers"],
  ["Appliances", "Manuals and warranties"],
  ["Paint and materials", "Paint colours per room"]
];

async function migrateToV2() {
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

// Version 3: you'd rather add your own jobs, so the starter jobs are
// removed. Jobs you've added yourselves are left alone.
async function migrateToV3() {
  const metaRef = fb.doc(db, "meta", "app");
  let claimed = false;
  try {
    claimed = await fb.runTransaction(db, async (t) => {
      const snap = await t.get(metaRef);
      if (!snap.exists() || (snap.data().version || 0) !== 2) return false;
      t.set(metaRef, { version: 3, migratedAt: Date.now() }, { merge: true });
      return true;
    });
  } catch (err) {
    console.warn("migration v3 not run", err);
    return false;
  }
  if (!claimed) return false;
  const jobs = await fb.getDocs(fb.collection(db, "jobs"));
  await Promise.all(jobs.docs.filter((d) => d.id.indexOf("seed-job-") === 0)
    .map((d) => fb.deleteDoc(fb.doc(db, "jobs", d.id))))
    .catch((err) => console.error("migration v3 writes", err));
  return true;
}

export async function runMigration() {
  const a = await migrateToV2();
  const b = await migrateToV3();
  return a || b;
}
