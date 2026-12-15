// Money Copilot: data model, persistence and every money calculation.
// Pure logic with no DOM access, so it can be unit-tested in Node (see tests/).
// All money is stored as whole cents (integers) to avoid floating-point drift.

export const STORAGE_KEY = "clubMoneyCopilot.v2";
export const LEGACY_KEY = "clubMoneyCopilot.v1";
export const SCHEMA = 2;

export const CATEGORIES = [
  "Food & drinks",
  "Supplies",
  "Printing & promotion",
  "Decorations",
  "Speaker & gifts",
  "Venue & equipment",
  "Transportation",
  "Other",
];

export const EVENT_TYPES = {
  meeting: "Meeting",
  workshop: "Workshop or class",
  panel: "Speaker panel or conference",
  social: "Party or celebration",
  study: "Study or work session",
  fundraiser: "Fundraiser",
  trip: "Trip or outing",
  wedding: "Wedding or big celebration",
  holiday: "Holiday or family gathering",
  other: "Other",
};

/** Who the budget is for. Only changes wording; the math is the same for everyone. */
export const GROUP_TYPES = {
  club: "Club or student organization",
  team: "Sports team",
  nonprofit: "Nonprofit, church or community group",
  business: "Small business or office",
  family: "Family or household",
  personal: "Just me",
  other: "Something else",
};

/* ---------- money helpers ---------- */

/** Parse user input like "$1,234.5" into integer cents. Returns NaN when invalid. */
export function toCents(input) {
  if (typeof input === "number") return Number.isFinite(input) ? Math.round(input * 100) : NaN;
  const s = String(input ?? "").trim().replace(/[$,\s]/g, "");
  if (!/^-?\d*(\.\d{0,2})?$/.test(s) || s === "" || s === "-" || s === ".") return NaN;
  const neg = s.startsWith("-");
  const [whole, frac = ""] = s.replace("-", "").split(".");
  const cents = Number(whole || "0") * 100 + Number((frac + "00").slice(0, 2));
  return neg ? -cents : cents;
}

export function formatMoney(cents, { sign = false } = {}) {
  const n = Math.round(Number(cents) || 0);
  const abs = Math.abs(n);
  const str = "$" + Math.floor(abs / 100).toLocaleString("en-US") + "." + String(abs % 100).padStart(2, "0");
  if (n < 0) return "-" + str;
  return sign && n > 0 ? "+" + str : str;
}

/** Cents to a plain "12.50" string for inputs and CSV. */
export const centsToInput = (c) => (c === null || c === undefined || c === "" ? "" : (Math.round(c) / 100).toFixed(2));

export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (f(x) || 0), 0);

/* ---------- dates & ids ---------- */

export function todayISO(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export const isISODate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !isNaN(new Date(d + "T12:00:00"));
export function daysBetween(a, b) {
  return Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
}
export function formatDate(d, opts = { month: "short", day: "numeric", year: "numeric" }) {
  if (!isISODate(d)) return "No date";
  return new Date(d + "T12:00:00").toLocaleDateString("en-US", opts);
}
export const uid = (p = "") => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

/* ---------- state shape ---------- */

export function blankState() {
  return {
    schema: SCHEMA,
    mode: "empty", // "empty" | "example" | "own"
    settings: { clubName: "", groupType: "club", term: "", fundsCents: null, defaultEventCents: null },
    events: [],
    expenses: [],
    meta: { createdAt: null, lastBackupAt: null, lastSavedAt: null },
  };
}

function cleanText(v, max = 120) {
  return String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
}
function cleanCents(v, { allowNull = false } = {}) {
  if (v === null || v === undefined || v === "") return allowNull ? null : 0;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 1e11) : allowNull ? null : 0;
}

/** Validate and normalize any state-like object (used for loads, imports and migrations). */
export function normalize(raw) {
  const s = blankState();
  if (!raw || typeof raw !== "object") return s;
  s.mode = ["empty", "example", "own"].includes(raw.mode) ? raw.mode : "own";
  const st = raw.settings || {};
  s.settings = {
    clubName: cleanText(st.clubName, 80),
    groupType: GROUP_TYPES[st.groupType] ? st.groupType : "club",
    term: cleanText(st.term, 40),
    fundsCents: cleanCents(st.fundsCents, { allowNull: true }),
    defaultEventCents: cleanCents(st.defaultEventCents, { allowNull: true }),
  };
  const ids = new Set();
  s.events = (Array.isArray(raw.events) ? raw.events : []).map((e) => {
    let id = cleanText(e.id, 40) || uid("ev_");
    while (ids.has(id)) id = uid("ev_");
    ids.add(id);
    const plan = {};
    if (e.plan && typeof e.plan === "object") for (const c of CATEGORIES) if (e.plan[c] > 0) plan[c] = cleanCents(e.plan[c]);
    return {
      id,
      name: cleanText(e.name, 80) || "Untitled event",
      date: isISODate(e.date) ? e.date : "",
      budgetCents: cleanCents(e.budgetCents),
      attendees: Math.max(0, Math.min(100000, Math.round(Number(e.attendees) || 0))),
      type: EVENT_TYPES[e.type] ? e.type : "other",
      plan: Object.keys(plan).length ? plan : null,
      notes: cleanText(e.notes, 400),
    };
  });
  const evIds = new Set(s.events.map((e) => e.id));
  s.expenses = (Array.isArray(raw.expenses) ? raw.expenses : []).map((x) => {
    let id = cleanText(x.id, 40) || uid("ex_");
    while (ids.has(id)) id = uid("ex_");
    ids.add(id);
    return {
      id,
      date: isISODate(x.date) ? x.date : "",
      vendor: cleanText(x.vendor, 80),
      amountCents: cleanCents(x.amountCents),
      category: CATEGORIES.includes(x.category) ? x.category : "Other",
      eventId: evIds.has(x.eventId) ? x.eventId : "",
      note: cleanText(x.note, 200),
      status: x.status === "pending" ? "pending" : "paid",
      source: x.source === "receipt" ? "receipt" : "manual",
      createdAt: Number(x.createdAt) || 0,
    };
  });
  const m = raw.meta || {};
  s.meta = { createdAt: m.createdAt || null, lastBackupAt: m.lastBackupAt || null, lastSavedAt: m.lastSavedAt || null };
  if (s.mode !== "example" && !s.events.length && !s.expenses.length && !s.settings.clubName && s.settings.fundsCents === null) s.mode = "empty";
  return s;
}

/** Convert the original (v1) format, which stored dollars as floats. */
export function migrateV1(old) {
  if (!old || typeof old !== "object") return blankState();
  const v1cat = { "Printing & marketing": "Printing & promotion" };
  const st = old.settings || {};
  return normalize({
    mode: old.example ? "example" : "own",
    settings: {
      clubName: st.clubName,
      term: st.semester,
      fundsCents: +st.totalBudget > 0 ? Math.round(+st.totalBudget * 100) : null,
      defaultEventCents: +st.perEvent > 0 ? Math.round(+st.perEvent * 100) : null,
    },
    events: (old.events || []).map((e) => {
      let plan = null;
      if (e.plan) {
        plan = {};
        for (const [k, v] of Object.entries(e.plan)) {
          if (k === "Other") continue; // v1 used "Other" as an unspent cushion, not a spending category
          plan[v1cat[k] || k] = Math.round((+v || 0) * 100);
        }
      }
      return { id: e.id, name: e.name, date: e.date, budgetCents: Math.round((+e.budget || 0) * 100), attendees: e.people, type: e.type === "study" || e.type === "panel" || e.type === "social" || e.type === "workshop" ? e.type : "other", plan };
    }),
    expenses: (old.expenses || []).map((x) => ({
      id: x.id, date: x.date, vendor: x.vendor, amountCents: Math.round((+x.amount || 0) * 100),
      category: v1cat[x.category] || x.category, eventId: x.eventId, note: x.note, status: "paid", source: x.ai ? "receipt" : "manual",
    })),
  });
}

/* ---------- persistence (storage is injected so tests can use a fake) ---------- */

export function loadState(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) return { state: normalize(JSON.parse(raw)), source: "v2" };
    const old = storage.getItem(LEGACY_KEY);
    if (old) return { state: migrateV1(JSON.parse(old)), source: "v1" };
  } catch (e) {
    return { state: blankState(), source: "error", error: e };
  }
  return { state: blankState(), source: "none" };
}

export function saveState(storage, state) {
  state.meta.lastSavedAt = new Date().toISOString();
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e };
  }
}

/* ---------- backup ---------- */

export function exportBackup(state) {
  return JSON.stringify({ app: "Money Copilot", schema: SCHEMA, exportedAt: new Date().toISOString(), data: state }, null, 2);
}

/** Returns {ok, state, summary} or {ok:false, error}. Accepts v2 backups and raw v1 data. */
export function parseBackup(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { return { ok: false, error: "This file isn't a valid backup (it isn't readable JSON)." }; }
  let state;
  if (obj && (obj.app === "Money Copilot" || obj.app === "Club Money Copilot") && obj.data) state = normalize({ ...obj.data, mode: obj.data.mode === "example" ? "example" : "own" });
  else if (obj && obj.settings && Array.isArray(obj.events) && Array.isArray(obj.expenses) && obj.expenses.every((x) => "amount" in x || !("amountCents" in x))) state = migrateV1(obj);
  else return { ok: false, error: "This file doesn't look like a Money Copilot backup." };
  return { ok: true, state, summary: { clubName: state.settings.clubName || "Unnamed budget", events: state.events.length, expenses: state.expenses.length } };
}

/* ---------- core calculations ---------- */

const eventExpenses = (state, eventId) => state.expenses.filter((x) => x.eventId === eventId);

export function eventSummary(state, ev, today = todayISO()) {
  const xs = eventExpenses(state, ev.id);
  const spent = sum(xs.filter((x) => x.status === "paid"), (x) => x.amountCents);
  const pending = sum(xs.filter((x) => x.status === "pending"), (x) => x.amountCents);
  const committed = spent + pending;
  const budget = ev.budgetCents;
  const remaining = budget - committed;
  const pct = budget > 0 ? committed / budget : committed > 0 ? Infinity : 0;
  let status = "ok";
  if (committed > budget) status = "over";
  else if (budget > 0 && pct >= 0.9) status = "tight";
  else if (budget === 0 && committed === 0) status = "unbudgeted";
  const upcoming = !ev.date || ev.date >= today;
  return { ev, spent, pending, committed, budget, remaining, pct, status, upcoming, count: xs.length, daysAway: ev.date ? daysBetween(today, ev.date) : null };
}

/** Planned vs committed per category for one event. buffer = budget not assigned to any category. */
export function planBreakdown(state, ev) {
  const xs = eventExpenses(state, ev.id);
  const rows = CATEGORIES.map((c) => {
    const planned = ev.plan ? ev.plan[c] || 0 : 0;
    const spent = sum(xs.filter((x) => x.category === c && x.status === "paid"), (x) => x.amountCents);
    const pending = sum(xs.filter((x) => x.category === c && x.status === "pending"), (x) => x.amountCents);
    return { category: c, planned, spent, pending, remaining: planned - spent - pending, over: ev.plan ? spent + pending > planned && spent + pending > 0 : false };
  });
  const plannedTotal = sum(rows, (r) => r.planned);
  return { rows, plannedTotal, buffer: ev.budgetCents - plannedTotal, hasPlan: !!ev.plan };
}

/**
 * Club-level numbers.
 * funds: money the club has for the term. If the user never entered it, we fall back to the sum of event budgets
 * and flag fundsSource = "events" so the UI can say so instead of pretending.
 */
export function clubSummary(state, today = todayISO()) {
  const events = [...state.events].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  const evs = events.map((e) => eventSummary(state, e, today));
  const allocated = sum(state.events, (e) => e.budgetCents);
  const paid = state.expenses.filter((x) => x.status === "paid");
  const pendingXs = state.expenses.filter((x) => x.status === "pending");
  const spent = sum(paid, (x) => x.amountCents);
  const pending = sum(pendingXs, (x) => x.amountCents);
  const hasFunds = state.settings.fundsCents !== null;
  const funds = hasFunds ? state.settings.fundsCents : allocated;
  const general = state.expenses.filter((x) => !x.eventId);
  const generalCommitted = sum(general, (x) => x.amountCents);
  // Money no event has claimed. Event overspending is not taken from here automatically.
  const unallocated = funds - allocated;
  const available = funds - spent - pending; // what the club truly has left after everything recorded
  // Money still promised to events but not yet spent (never negative per event).
  const reservedForEvents = sum(evs, (s) => Math.max(0, s.remaining));
  const free = available - reservedForEvents; // left after keeping every event's remaining budget aside
  const byCategory = CATEGORIES.map((c) => ({ category: c, cents: sum(paid.filter((x) => x.category === c), (x) => x.amountCents) }))
    .filter((r) => r.cents > 0).sort((a, b) => b.cents - a.cents);
  return {
    funds, fundsSource: hasFunds ? "entered" : "events", allocated, unallocated, spent, pending, available, reservedForEvents, free,
    generalCommitted, events: evs, byCategory,
    pctUsed: funds > 0 ? (spent + pending) / funds : 0,
    upcoming: evs.filter((s) => s.upcoming && s.ev.date),
  };
}

/**
 * Can we afford it? Checks against the event's remaining budget (after paid AND pending purchases),
 * the category plan when one exists, and the club's overall money.
 */
export function checkAffordability(state, { eventId, qty, unitCents, category }, today = todayISO()) {
  qty = Math.floor(Number(qty));
  if (!(qty > 0) || !(unitCents >= 0) || !Number.isFinite(unitCents)) return { ok: false, error: "Enter a quantity of at least 1 and a price." };
  const cost = qty * unitCents;
  const club = clubSummary(state, today);
  let pool, poolName;
  if (eventId) {
    const ev = state.events.find((e) => e.id === eventId);
    if (!ev) return { ok: false, error: "Pick an event." };
    const s = eventSummary(state, ev, today);
    pool = s.remaining; poolName = ev.name;
  } else {
    // General purchases come out of money no event has claimed.
    pool = club.unallocated - club.generalCommitted; poolName = "general money (not assigned to an event)";
  }
  const fits = cost <= pool;
  const after = pool - cost;
  const share = pool > 0 ? cost / pool : null;
  const maxQty = unitCents > 0 ? Math.max(0, Math.floor(Math.max(pool, 0) / unitCents)) : null;
  let cat = null;
  if (eventId && category) {
    const ev = state.events.find((e) => e.id === eventId);
    if (ev.plan) {
      const row = planBreakdown(state, ev).rows.find((r) => r.category === category);
      cat = { category, planned: row.planned, remaining: row.remaining, after: row.remaining - cost, fits: cost <= row.remaining };
    }
  }
  const clubAfter = club.available - cost;
  return { ok: true, cost, pool, poolName, fits, after, share, maxQty, cat, clubAfter, clubFits: clubAfter >= 0 };
}

/* ---------- planner suggestions ---------- */

// Starting-point assumptions, not financial facts. Per-person food costs are rough US campus-catering ranges.
const PLAN_PROFILES = {
  meeting:    { food: 5,  w: { Supplies: 2, "Printing & promotion": 2, Decorations: 0, "Speaker & gifts": 0, "Venue & equipment": 1 } },
  workshop:   { food: 7,  w: { Supplies: 3, "Printing & promotion": 2, Decorations: 1, "Speaker & gifts": 1, "Venue & equipment": 1 } },
  panel:      { food: 9,  w: { Supplies: 1, "Printing & promotion": 2, Decorations: 1, "Speaker & gifts": 3, "Venue & equipment": 1 } },
  social:     { food: 10, w: { Supplies: 1, "Printing & promotion": 1, Decorations: 3, "Speaker & gifts": 0, "Venue & equipment": 1 } },
  study:      { food: 6,  w: { Supplies: 2, "Printing & promotion": 1, Decorations: 0, "Speaker & gifts": 0, "Venue & equipment": 1 } },
  fundraiser: { food: 4,  w: { Supplies: 3, "Printing & promotion": 3, Decorations: 2, "Speaker & gifts": 0, "Venue & equipment": 1 } },
  trip:       { food: 15, w: { Supplies: 1, "Printing & promotion": 0, Decorations: 0, "Speaker & gifts": 0, "Venue & equipment": 2, Transportation: 4 } },
  wedding:    { food: 25, w: { Supplies: 1, "Printing & promotion": 1, Decorations: 3, "Speaker & gifts": 1, "Venue & equipment": 4 } },
  holiday:    { food: 12, w: { Supplies: 1, "Printing & promotion": 0, Decorations: 2, "Speaker & gifts": 2, "Venue & equipment": 0 } },
  other:      { food: 7,  w: { Supplies: 2, "Printing & promotion": 2, Decorations: 1, "Speaker & gifts": 1, "Venue & equipment": 1 } },
};
export const BUFFER_SHARE = 0.1;

/** Suggest a split in whole dollars. Always sums to exactly the budget minus a ~10% buffer. */
export function suggestPlan(budgetCents, attendees, type) {
  const budget = Math.max(0, Math.floor(budgetCents / 100)); // dollars
  if (!budget) return { plan: {}, buffer: 0, foodPerPerson: 0 };
  const p = PLAN_PROFILES[type] || PLAN_PROFILES.other;
  const people = Math.max(0, Math.floor(attendees || 0));
  const buffer = Math.round(budget * BUFFER_SHARE);
  const spendable = budget - buffer;
  let food = people ? Math.min(people * p.food, Math.round(spendable * 0.7)) : Math.round(spendable * 0.45);
  const rest = spendable - food;
  const wsum = sum(Object.values(p.w));
  const plan = { "Food & drinks": food * 100 };
  let used = food;
  const keys = Object.keys(p.w).filter((k) => p.w[k] > 0);
  keys.forEach((k, i) => {
    const amt = i === keys.length - 1 ? spendable - used : Math.floor((rest * p.w[k]) / wsum);
    plan[k] = amt * 100; used += amt;
  });
  for (const k of Object.keys(plan)) if (!plan[k]) delete plan[k];
  return { plan, buffer: buffer * 100, foodPerPerson: people ? Math.round((food / people) * 100) : 0 };
}

/* ---------- duplicates ---------- */

export function findDuplicate(state, draft, ignoreId) {
  const v = (draft.vendor || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return state.expenses.find((x) => x.id !== ignoreId && x.amountCents === draft.amountCents && x.date === draft.date &&
    (!v || !x.vendor || x.vendor.toLowerCase().replace(/[^a-z0-9]/g, "") === v)) || null;
}

/* ---------- insights (only from recorded data) ---------- */

export function buildInsights(state, today = todayISO()) {
  const c = clubSummary(state, today);
  const out = [];
  const push = (level, text, ref) => out.push({ level, text, ref });
  if (!state.events.length && !state.expenses.length) return out;
  c.events.filter((s) => s.status === "over").forEach((s) => push("bad", `${s.ev.name} is over budget by ${formatMoney(-s.remaining)}.`, s.ev.id));
  c.events.filter((s) => s.status === "tight" && s.upcoming).forEach((s) => push("warn", `${s.ev.name} has used ${Math.round(s.pct * 100)}% of its budget. ${formatMoney(s.remaining)} left.`, s.ev.id));
  for (const ev of state.events) {
    if (!ev.plan) continue;
    for (const r of planBreakdown(state, ev).rows) if (r.over && r.planned >= 0 && r.spent + r.pending > r.planned)
      push("warn", `${ev.name}: ${r.category.toLowerCase()} is ${formatMoney(r.spent + r.pending - r.planned)} over its plan.`, ev.id);
  }
  if (c.fundsSource === "entered" && c.unallocated < 0) push("bad", `Event budgets add up to ${formatMoney(c.allocated)}, which is ${formatMoney(-c.unallocated)} more than your total money.`);
  if (c.available < 0) push("bad", `Recorded spending is ${formatMoney(-c.available)} more than your total money.`);
  const soon = c.upcoming.filter((s) => s.daysAway !== null && s.daysAway >= 0 && s.daysAway <= 14);
  soon.forEach((s) => push("info", `${s.ev.name} is ${s.daysAway === 0 ? "today" : s.daysAway === 1 ? "tomorrow" : `in ${s.daysAway} days`}. ${formatMoney(Math.max(s.remaining, 0))} of its budget is still available${s.ev.plan ? "" : ", and it has no spending plan yet"}.`, s.ev.id));
  if (c.pending > 0) push("info", `${formatMoney(c.pending)} in pending purchases is already counted against your budgets.`);
  if (c.byCategory.length && c.spent > 0) {
    const top = c.byCategory[0];
    push("info", `${top.category} is your biggest category: ${Math.round((top.cents / c.spent) * 100)}% of spending so far (${formatMoney(top.cents)}).`);
  }
  const past = c.events.filter((s) => !s.upcoming && s.budget > 0 && s.count > 0);
  if (past.length >= 2) {
    const diff = sum(past, (s) => s.remaining);
    push(diff >= 0 ? "good" : "warn", `Your ${past.length} finished events came in ${formatMoney(Math.abs(diff))} ${diff >= 0 ? "under" : "over"} budget combined.`);
  }
  const unassigned = state.expenses.filter((x) => !x.eventId).length;
  if (unassigned && state.events.length) push("info", unassigned === 1 ? "1 expense isn't linked to an event, so it comes out of your general money." : `${unassigned} expenses aren't linked to an event, so they come out of your general money.`);
  const order = { bad: 0, warn: 1, info: 2, good: 3 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/* ---------- reports & exports ---------- */

export function buildReport(state, { includeLedger = false, today = todayISO() } = {}) {
  const c = clubSummary(state, today);
  const st = state.settings;
  const L = [];
  L.push(`${st.clubName || "Budget"} report${st.term ? ` · ${st.term}` : ""}`);
  L.push(`Prepared ${formatDate(today)}`);
  if (state.mode === "example") L.push("(Example data, not real)");
  L.push("", "OVERVIEW");
  L.push(`Total money: ${formatMoney(c.funds)}${c.fundsSource === "events" ? " (total of event budgets; no separate funds amount entered)" : ""}`);
  L.push(`Spent: ${formatMoney(c.spent)}${c.pending ? ` · Pending purchases: ${formatMoney(c.pending)}` : ""}`);
  L.push(`Left after recorded spending: ${formatMoney(c.available)}`);
  L.push(`Assigned to events: ${formatMoney(c.allocated)} · Not assigned: ${formatMoney(c.unallocated)}`);
  L.push("", "EVENTS");
  if (!c.events.length) L.push("- No events yet.");
  for (const s of c.events) {
    const state2 = s.status === "over" ? `over by ${formatMoney(-s.remaining)}` : `${formatMoney(s.remaining)} left`;
    L.push(`- ${s.ev.name}${s.ev.date ? ` (${formatDate(s.ev.date)})` : ""}: ${formatMoney(s.committed)} of ${formatMoney(s.budget)}, ${state2}${s.pending ? ` (includes ${formatMoney(s.pending)} pending)` : ""}`);
    if (s.ev.plan) {
      const over = planBreakdown(state, s.ev).rows.filter((r) => r.over).map((r) => r.category.toLowerCase());
      L.push(`  Plan: ${over.length ? "over in " + over.join(", ") : "every category within plan"}`);
    }
  }
  if (c.generalCommitted) L.push(`- Not tied to an event: ${formatMoney(c.generalCommitted)}`);
  L.push("", "SPENDING BY CATEGORY");
  if (!c.byCategory.length) L.push("- Nothing spent yet.");
  c.byCategory.forEach((r) => L.push(`- ${r.category}: ${formatMoney(r.cents)} (${Math.round((r.cents / c.spent) * 100)}%)`));
  const big = [...state.expenses].filter((x) => x.status === "paid").sort((a, b) => b.amountCents - a.amountCents).slice(0, 3);
  if (big.length) {
    L.push("", "LARGEST PURCHASES");
    big.forEach((x) => L.push(`- ${formatMoney(x.amountCents)} at ${x.vendor || "unknown store"}${x.date ? `, ${formatDate(x.date)}` : ""}${x.note ? ` (${x.note})` : ""}`));
  }
  const ins = buildInsights(state, today).filter((i) => i.level === "bad" || i.level === "warn");
  if (ins.length) { L.push("", "NEEDS ATTENTION"); ins.forEach((i) => L.push(`- ${i.text}`)); }
  if (includeLedger) {
    L.push("", "ALL EXPENSES");
    const names = Object.fromEntries(state.events.map((e) => [e.id, e.name]));
    [...state.expenses].sort((a, b) => (a.date || "").localeCompare(b.date || "")).forEach((x) =>
      L.push(`- ${x.date || "no date"} · ${x.vendor || "unknown"} · ${formatMoney(x.amountCents)} · ${x.category} · ${names[x.eventId] || "General"}${x.status === "pending" ? " · PENDING" : ""}${x.note ? ` · ${x.note}` : ""}`));
  }
  return L.join("\n");
}

/** CSV with spreadsheet-formula injection guarded (cells starting with = + - @ are prefixed). */
export function buildCSV(state) {
  const names = Object.fromEntries(state.events.map((e) => [e.id, e.name]));
  const safe = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [["Date", "Store", "Amount", "Status", "Category", "Event", "Description", "Entered by"]];
  [...state.expenses].sort((a, b) => (a.date || "").localeCompare(b.date || "")).forEach((x) =>
    rows.push([x.date, x.vendor, centsToInput(x.amountCents), x.status === "pending" ? "Pending" : "Paid", x.category, names[x.eventId] || "General (no event)", x.note, x.source === "receipt" ? "Receipt scan" : "Manual"]));
  return rows.map((r, i) => r.map((v, j) => (i > 0 && j === 2 ? v : safe(v))).join(",")).join("\r\n");
}

/* ---------- example data (made up, clearly labeled in the UI) ---------- */

export function exampleState(today = todayISO()) {
  // Dates are placed around "today" so the example always shows past and upcoming events.
  const d = (offset) => { const t = new Date(today + "T12:00:00"); t.setDate(t.getDate() + offset); return todayISO(t); };
  const ev = (id, name, off, budget, attendees, type) => ({ id, name, date: d(off), budgetCents: budget * 100, attendees, type });
  const events = [
    ev("ex_workshop", "Resume & LinkedIn Workshop", -24, 300, 15, "workshop"),
    ev("ex_panel", "Women in Tech Speaker Panel", -6, 300, 25, "panel"),
    ev("ex_coding", "Coding Night: Intro to Python", 9, 300, 20, "study"),
    ev("ex_social", "End-of-Semester Celebration", 33, 300, 30, "social"),
  ];
  for (const e of events) e.plan = suggestPlan(e.budgetCents, e.attendees, e.type).plan;
  const x = (id, off, vendor, amt, category, eventId, note, status = "paid", source = "manual") =>
    ({ id, date: d(off), vendor, amountCents: Math.round(amt * 100), category, eventId, note, status, source });
  const expenses = [
    x("ex1", -30, "Print Shop", 19.5, "Printing & promotion", "ex_workshop", "Flyers and name tags"),
    x("ex2", -26, "Office Supply Store", 14.8, "Supplies", "ex_workshop", "Markers and folders"),
    x("ex3", -24, "Campus Market", 96.35, "Food & drinks", "ex_workshop", "Sandwich platter, snacks and water", "paid", "receipt"),
    x("ex4", -12, "Gift Shop", 33, "Speaker & gifts", "ex_panel", "Thank-you gifts for 3 speakers"),
    x("ex5", -11, "Print Shop", 31, "Printing & promotion", "ex_panel", "Panel flyers and posters"),
    x("ex6", -6, "Pizza Place", 168.4, "Food & drinks", "ex_panel", "8 large pizzas and drinks", "paid", "receipt"),
    x("ex7", -6, "Party Supply Outlet", 10, "Decorations", "ex_panel", "Table covers"),
    x("ex8", -2, "Campus Market", 22.15, "Food & drinks", "ex_coding", "Snacks bought early"),
    x("ex9", 0, "Pizza Place", 90, "Food & drinks", "ex_coding", "Pizza order, paid on pickup", "pending"),
    x("ex10", -1, "Party Supply Outlet", 31.6, "Decorations", "ex_social", "Banners and balloons"),
    x("ex11", -20, "Bookstore", 12.99, "Supplies", "", "Receipt book for the treasurer"),
  ];
  return normalize({
    mode: "example",
    settings: { clubName: "Example: Women in STEM Club", groupType: "club", term: "Spring semester", fundsCents: 130000, defaultEventCents: 30000 },
    events, expenses, meta: { createdAt: new Date().toISOString() },
  });
}
