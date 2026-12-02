/* Club Money Copilot: a free, private budget tool for student clubs.
   Receipt reading uses Tesseract (an LSTM neural-network text-recognition model) running in the browser.
   All data lives in this browser's localStorage. */
(() => {
"use strict";
const KEY = "clubMoneyCopilot.v1";
const CATS = ["Food & drinks", "Printing & marketing", "Speaker & gifts", "Decorations", "Supplies", "Other"];
const EXAMPLE = {
  example: true,
  settings: { clubName: "Women in STEM Club", semester: "Spring 2027", perEvent: 355, totalBudget: 0 },
  events: [
    { id: "workshop", name: "Resume & LinkedIn Workshop", date: "2027-01-28", budget: 355, people: 15, type: "workshop" },
    { id: "panel", name: "Women in Tech Speaker Panel", date: "2027-02-18", budget: 355, people: 25, type: "panel" },
    { id: "coding", name: "Coding Night: Intro to Python", date: "2027-03-11", budget: 355, people: 20, type: "study" },
    { id: "celebration", name: "End-of-Semester Celebration", date: "2027-04-22", budget: 355, people: 30, type: "social" }
  ],
  expenses: [
    { id: "e1", date: "2027-01-20", vendor: "Print Shop", amount: 24.5, category: "Printing & marketing", eventId: "workshop", note: "Flyers and name tags" },
    { id: "e2", date: "2027-01-27", vendor: "Office Supply Store", amount: 18.2, category: "Supplies", eventId: "workshop", note: "Markers and folders" },
    { id: "e3", date: "2027-01-28", vendor: "Campus Market", amount: 96.35, category: "Food & drinks", eventId: "workshop", note: "Sandwich platter, snacks and water" },
    { id: "e4", date: "2027-02-10", vendor: "Gift Shop", amount: 39, category: "Speaker & gifts", eventId: "panel", note: "Thank-you gifts for 3 speakers" },
    { id: "e5", date: "2027-02-12", vendor: "Print Shop", amount: 31, category: "Printing & marketing", eventId: "panel", note: "Panel flyers and posters" },
    { id: "e6", date: "2027-02-18", vendor: "Pizza Place", amount: 214.6, category: "Food & drinks", eventId: "panel", note: "10 large pizzas and drinks" },
    { id: "e7", date: "2027-02-18", vendor: "Party Supply Outlet", amount: 12.5, category: "Decorations", eventId: "panel", note: "Table covers" },
    { id: "e8", date: "2027-03-02", vendor: "Campus Market", amount: 22.15, category: "Food & drinks", eventId: "coding", note: "Snacks bought early" },
    { id: "e9", date: "2027-03-05", vendor: "Party Supply Outlet", amount: 31.6, category: "Decorations", eventId: "celebration", note: "Banners and balloons" }
  ]
};
const blank = () => ({ example: false, settings: { clubName: "", semester: "", perEvent: 0, totalBudget: 0 }, events: [], expenses: [] });

let S = load();
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) { const d = JSON.parse(raw); if (d && d.settings && Array.isArray(d.events) && Array.isArray(d.expenses)) return d; } } catch (_) {}
  return blank();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) {} render(); }

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const money = n => (n < 0 ? "-" : "") + "$" + Math.abs(Number(n) || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const fdate = d => { const t = new Date(d + "T12:00:00"); return isNaN(t) ? String(d || "") : t.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); };
const todayISO = () => { const t = new Date(); return new Date(t - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const sortedEvents = () => [...S.events].sort((a, b) => String(a.date).localeCompare(String(b.date)));
const spentBy = id => r2(S.expenses.filter(e => e.eventId === id).reduce((a, e) => a + (+e.amount || 0), 0));
const totalSpent = () => r2(S.expenses.reduce((a, e) => a + (+e.amount || 0), 0));
const semTotal = () => (+S.settings.totalBudget || 0) || r2(S.events.reduce((a, e) => a + (+e.budget || 0), 0));
const hasData = () => S.example || S.events.length || S.expenses.length || +S.settings.totalBudget > 0;

/* ---------- render ---------- */
function render() {
  const set = S.settings, total = semTotal(), spent = totalSpent(), evs = sortedEvents();
  $("clubName").textContent = set.clubName ? set.clubName : "Your club's budget";
  $("tagline").textContent = (set.semester ? set.semester + " budget. " : "") + "Snap a receipt, AI reads it, and you see where every event's budget stands.";
  $("remaining").textContent = money(total - spent);
  $("remaining").style.color = total - spent < 0 ? "var(--red)" : "";
  $("remainSub").textContent = money(spent) + " spent of " + money(total);
  $("sampleNote").hidden = !S.example;
  $("emptyBox").hidden = !!hasData();
  $("dash").hidden = !hasData();
  $("bigBox").hidden = !hasData();

  const alloc = evs.reduce((a, e) => a + (+e.budget || 0), 0);
  const free = Math.max(total - alloc, 0);
  const unassigned = r2(S.expenses.filter(e => !evs.some(v => v.id === e.eventId)).reduce((a, e) => a + (+e.amount || 0), 0));
  const base = Math.max(total, alloc, 1);
  let env = evs.map(e => {
    const b = +e.budget || 0, s = spentBy(e.id), p = b ? Math.min(s / b, 1) * 100 : (s ? 100 : 0);
    return `<div class="seg${s > b ? " over" : ""}" style="flex:0 0 ${b / base * 100}%" title="${esc(e.name)}: ${money(s)} of ${money(b)}"><div class="fill" style="width:${p}%"></div><div class="lab">${esc(e.name)}</div></div>`;
  }).join("");
  if (free > 0 || unassigned > 0) env += `<div class="seg free${unassigned > free ? " over" : ""}" style="flex:1 1 ${Math.max(free, 1) / base * 100}%" title="Reserve: ${money(unassigned)} of ${money(free)}"><div class="fill" style="width:${free ? Math.min(unassigned / free, 1) * 100 : 100}%"></div><div class="lab">Reserve</div></div>`;
  $("env").innerHTML = env || `<div class="seg free" style="flex:1"><div class="lab">Add events in Budget setup to slice up your budget</div></div>`;

  const today = todayISO();
  let leg = evs.map(e => {
    const b = +e.budget || 0, s = spentBy(e.id), left = r2(b - s), pct = b ? Math.round(s / b * 100) : 0;
    const st = s > b ? `<span class="s warn">Over by ${money(-left)}</span>`
      : pct >= 90 ? `<span class="s warn">${pct}% used, ${money(left)} left</span>`
      : `<span class="s">${esc(fdate(e.date))} · ${money(left)} left${e.date < today ? " · done" : ""}</span>`;
    return `<div class="ev"><b>${esc(e.name)}</b><span class="v">${money(s)} / ${money(b)}</span>${st}</div>`;
  }).join("");
  if (free > 0 || unassigned > 0) leg += `<div class="ev"><b>Reserve</b><span class="v">${money(unassigned)} / ${money(free)}</span><span class="s${unassigned > free ? " warn" : ""}">${unassigned > free ? "Spending outside events is over the reserve" : "Budget not given to an event"}</span></div>`;
  $("legend").innerHTML = leg;

  const opts = evs.map(e => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join("");
  for (const [id, extra] of [["fEvent", `<option value="">No event (reserve)</option>`], ["aEvent", `<option value="">Reserve (not tied to an event)</option>`], ["pEvent", ""]]) {
    const sel = $(id), cur = sel.value;
    sel.innerHTML = opts + extra;
    if (cur && [...sel.options].some(o => o.value === cur)) sel.value = cur;
    else if (id !== "fEvent") { const next = evs.find(e => e.date >= today); if (next) sel.value = next.id; }
  }

  const rows = [...S.expenses].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  $("ledger").innerHTML = rows.length ? rows.map(e => {
    const ev = evs.find(v => v.id === e.eventId);
    return `<tr><td data-l="Date">${esc(fdate(e.date))}</td><td data-l="Store">${esc(e.vendor)}${e.ai ? ' <span class="tag">read by AI</span>' : ""}${e.note ? `<br><span class="foot">${esc(e.note)}</span>` : ""}</td><td data-l="Event">${esc(ev ? ev.name : "Reserve")}</td><td data-l="Category">${esc(e.category)}</td><td class="n" data-l="Amount">${money(e.amount)}</td><td><button class="x" data-del="${esc(e.id)}" aria-label="Delete expense">Delete</button></td></tr>`;
  }).join("") : `<tr><td colspan="6">No expenses yet. Add your first receipt above.</td></tr>`;

  if (!$("setForm").contains(document.activeElement)) {
    $("sName").value = set.clubName || ""; $("sSem").value = set.semester || ""; $("sPer").value = +set.perEvent || ""; $("sTotal").value = +set.totalBudget || "";
    if (!$("evForm").contains(document.activeElement) && !$("eBudget").value && +set.perEvent) $("eBudget").value = +set.perEvent;
  }
  $("evList").innerHTML = evs.map(e => `<li>${esc(e.name)} · ${esc(fdate(e.date))} · ${money(e.budget)} <button class="x" data-delev="${esc(e.id)}">Remove</button></li>`).join("") || "<li>No events yet.</li>";

  renderPlan();
  renderInsights();
  afford();
  if (!$("report").hidden) $("report").textContent = buildReport();
}

/* ---------- can we afford it ---------- */
function afford() {
  const evId = $("aEvent").value, what = $("aWhat").value, qty = Math.max(0, Math.floor(+$("aQty").value || 0));
  $("aCustomBox").hidden = what !== "custom";
  const price = what === "custom" ? (+$("aPrice").value || 0) : +what;
  const cost = r2(price * qty);
  let budget, spent, name;
  if (evId) { const ev = S.events.find(e => e.id === evId); budget = ev ? +ev.budget : 0; spent = spentBy(evId); name = ev ? ev.name : "this event"; }
  else { const alloc = S.events.reduce((a, e) => a + (+e.budget || 0), 0); budget = Math.max(semTotal() - alloc, 0); spent = r2(S.expenses.filter(e => !S.events.some(v => v.id === e.eventId)).reduce((a, e) => a + (+e.amount || 0), 0)); name = "the reserve"; }
  const left = r2(budget - spent), after = r2(left - cost), overall = r2(semTotal() - totalSpent() - cost);
  const out = $("aOut");
  if (!S.events.length && !semTotal()) { out.textContent = "Set up your budget first, then try a what-if here."; return; }
  if (!qty || !price) { out.textContent = "Enter a quantity and price to check."; return; }
  const maxQty = price > 0 ? Math.max(Math.floor(left / price), 0) : 0;
  out.innerHTML = after >= 0
    ? `<b>Yes.</b> ${qty} × ${money(price)} = ${money(cost)}. ${esc(name)} would have ${money(after)} left.`
    : `<b>Not quite.</b> ${qty} × ${money(price)} = ${money(cost)}, but ${esc(name)} has only ${money(left)} left. You could afford about ${maxQty}${overall >= 0 ? `, or move ${money(-after)} from the reserve or another event (the club would still have ${money(overall)} overall)` : ""}.`;
}


/* ---------- event spending planner ---------- */
const PLAN_LABEL = { "Food & drinks": "Food & drinks", "Printing & marketing": "Printing & flyers", "Speaker & gifts": "Speaker gifts", "Decorations": "Decorations", "Supplies": "Supplies", "Other": "Cushion & savings" };
const PER_HEAD = { workshop: 6.5, panel: 9, social: 10, study: 6 };
function suggestPlan(budget, people, type) {
  budget = Math.max(0, Math.floor(+budget || 0)); people = Math.max(1, Math.floor(+people || 1));
  const cushion = Math.round(budget * 0.1);
  const shares = { "Printing & marketing": 0.08, "Supplies": 0.06, "Decorations": type === "social" ? 0.15 : 0.05, "Speaker & gifts": type === "panel" ? 0.15 : 0 };
  let food = Math.min(Math.round(people * (PER_HEAD[type] || 7)), Math.round(budget * 0.65));
  const plan = { "Food & drinks": food };
  let rest = budget - cushion - food;
  const shareSum = Object.values(shares).reduce((a, b) => a + b, 0);
  for (const [c, sh] of Object.entries(shares)) plan[c] = Math.max(0, Math.round(budget * sh * Math.min(1, rest / Math.max(budget * shareSum, 1))));
  const used = Object.values(plan).reduce((a, b) => a + b, 0);
  plan["Other"] = budget - used;
  return plan;
}
function spentByCat(evId, cat) { return r2(S.expenses.filter(e => e.eventId === evId && e.category === cat).reduce((a, e) => a + (+e.amount || 0), 0)); }
function currentEvent() { return S.events.find(e => e.id === $("pEvent").value); }
let draftPlan = null;
function renderPlan() {
  const ev = currentEvent();
  const dis = !ev;
  ["pPeople", "pType", "suggestBtn", "savePlan"].forEach(id => { $(id).disabled = dis; });
  if (!ev) { $("planBody").innerHTML = `<tr><td colspan="5">Add an event in Budget setup to plan its spending.</td></tr>`; ["pTotPlan", "pTotSpent", "pTotLeft"].forEach(id => { $(id).textContent = ""; }); $("planNote").textContent = ""; return; }
  if (document.activeElement !== $("pPeople") && document.activeElement !== $("pType")) { $("pPeople").value = ev.people || $("pPeople").value || 15; $("pType").value = ev.type || $("pType").value; }
  const plan = draftPlan && draftPlan.id === ev.id ? draftPlan.plan : (ev.plan || null);
  let tp = 0, ts = 0;
  $("planBody").innerHTML = CATS.map(c => {
    const pl = plan ? (+plan[c] || 0) : 0, sp = c === "Other" ? spentByCat(ev.id, "Other") : spentByCat(ev.id, c), left = r2(pl - sp);
    tp += pl; ts += sp;
    const pct = pl ? Math.min(sp / pl, 1) * 100 : (sp ? 100 : 0);
    return `<tr><td>${esc(PLAN_LABEL[c])}</td><td class="n"><input type="number" min="0" step="1" inputmode="decimal" data-cat="${esc(c)}" value="${plan ? pl : ""}" aria-label="Planned for ${esc(PLAN_LABEL[c])}"></td><td class="n">${money(sp)}</td><td class="n"${left < 0 ? ' style="color:var(--red);font-weight:600"' : ""}>${plan ? money(left) : ""}</td><td><div class="pb${sp > pl ? " over" : ""}"><i style="width:${pct}%"></i></div></td></tr>`;
  }).join("");
  $("pTotPlan").textContent = plan ? money(tp) : "";
  $("pTotSpent").textContent = money(ts);
  $("pTotLeft").textContent = plan ? money(tp - ts) : "";
  const b = +ev.budget || 0, people = +$("pPeople").value || 0;
  const notes = [];
  if (!plan) notes.push(`No plan yet for ${ev.name}. Click "Suggest a split" to get one.`);
  else {
    if (Math.abs(tp - b) >= 0.5) notes.push(tp > b ? `This plan is ${money(tp - b)} over the ${money(b)} budget.` : `${money(b - tp)} of the ${money(b)} budget isn't planned yet.`);
    const extra = Math.round((+plan["Other"] || 0) - b * 0.1);
    if (extra > b * 0.05) notes.push(`About ${money(extra)} isn't needed for an event this size, so you could save it for a bigger one.`);
    if (people && plan["Food & drinks"]) notes.push(`That's about ${money(plan["Food & drinks"] / people)} of food per person for ${people} people.`);
    if (draftPlan && draftPlan.id === ev.id) notes.push("Not saved yet.");
  }
  $("planNote").textContent = notes.join(" ");
}
$("pEvent").addEventListener("change", () => { draftPlan = null; renderPlan(); });
$("suggestBtn").onclick = () => {
  const ev = currentEvent(); if (!ev) return;
  draftPlan = { id: ev.id, plan: suggestPlan(ev.budget, $("pPeople").value, $("pType").value) };
  $("planMsg").textContent = `Suggested split for ${money(ev.budget)}. Change any amount, then save.`;
  renderPlan();
};
$("planBody").addEventListener("input", e => {
  const c = e.target.dataset && e.target.dataset.cat; const ev = currentEvent(); if (!c || !ev) return;
  if (!draftPlan || draftPlan.id !== ev.id) draftPlan = { id: ev.id, plan: { ...(ev.plan || {}) } };
  draftPlan.plan[c] = Math.max(0, +e.target.value || 0);
  const keep = e.target.dataset.cat; renderPlan();
  const el = $("planBody").querySelector(`input[data-cat="${CSS.escape(keep)}"]`); if (el) { el.focus(); const v = el.value; el.value = ""; el.value = v; }
});
$("planForm").addEventListener("submit", e => {
  e.preventDefault();
  const ev = currentEvent(); if (!ev) return;
  const plan = draftPlan && draftPlan.id === ev.id ? draftPlan.plan : (ev.plan || suggestPlan(ev.budget, $("pPeople").value, $("pType").value));
  ev.plan = plan; ev.people = Math.max(1, Math.floor(+$("pPeople").value || 1)); ev.type = $("pType").value;
  draftPlan = null; $("planMsg").textContent = `Plan saved for ${ev.name}.`; save();
});

/* ---------- insights + report ---------- */
function analyze() {
  const total = semTotal(), spent = totalSpent(), today = todayISO(), evs = sortedEvents();
  const byCat = {}; S.expenses.forEach(e => { byCat[e.category] = r2((byCat[e.category] || 0) + (+e.amount || 0)); });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const evStats = evs.map(e => ({ ...e, spent: spentBy(e.id), left: r2(+e.budget - spentBy(e.id)), pct: +e.budget ? Math.round(spentBy(e.id) / +e.budget * 100) : 0, past: e.date < today }));
  const biggest = [...S.expenses].sort((a, b) => b.amount - a.amount)[0];
  return { total, spent, left: r2(total - spent), pct: total ? Math.round(spent / total * 100) : 0, cats, evStats, biggest, upcoming: evStats.filter(e => !e.past) };
}
function renderInsights() {
  const a = analyze(), out = [];
  if (!S.expenses.length && !S.events.length) { $("insights").innerHTML = "<li>Add events and expenses to see insights here.</li>"; return; }
  if (a.total) out.push(`You've used <b>${a.pct}%</b> of the semester budget (${money(a.spent)} of ${money(a.total)}).`);
  a.evStats.filter(e => e.spent > e.budget).forEach(e => out.push(`<b>${esc(e.name)}</b> went over budget by ${money(-e.left)}.`));
  a.evStats.filter(e => e.spent <= e.budget && e.pct >= 90).forEach(e => out.push(`<b>${esc(e.name)}</b> is at ${e.pct}% of its budget, with only ${money(e.left)} left.`));
  a.evStats.filter(e => e.plan).forEach(e => CATS.forEach(c => { const pl = +e.plan[c] || 0, sp = spentByCat(e.id, c); if (sp > pl && sp > 0) out.push(`<b>${esc(e.name)}</b>: ${esc(PLAN_LABEL[c].toLowerCase())} is ${money(sp - pl)} over its plan.`); }));
  if (a.cats.length && a.spent) out.push(`Biggest category: <b>${esc(a.cats[0][0])}</b>, ${Math.round(a.cats[0][1] / a.spent * 100)}% of spending (${money(a.cats[0][1])}).`);
  const nx = a.upcoming[0];
  if (nx) out.push(`Next up: <b>${esc(nx.name)}</b> on ${esc(fdate(nx.date))}, with ${money(nx.left)} available.`);
  const alloc = a.evStats.reduce((s, e) => s + (+e.budget || 0), 0);
  if (a.total && alloc > a.total) out.push(`Event budgets add up to ${money(alloc)}, which is ${money(alloc - a.total)} more than the semester budget.`);
  $("insights").innerHTML = out.map(t => `<li>${t}</li>`).join("");
}
function buildReport() {
  const a = analyze(), s = S.settings, L = [];
  L.push(`${s.clubName || "Club"} treasurer report${s.semester ? " · " + s.semester : ""}`);
  L.push(`Prepared ${fdate(todayISO())}`, "");
  L.push("WHERE WE STAND");
  L.push(`We have spent ${money(a.spent)} of our ${money(a.total)} budget (${a.pct}%), leaving ${money(a.left)}.`, "");
  L.push("EVENT BY EVENT");
  a.evStats.forEach(e => {
    const note = e.spent > e.budget ? `over budget by ${money(-e.left)}` : e.pct >= 90 ? `nearly used up, ${money(e.left)} left` : e.past ? `finished ${money(e.left)} under budget` : `${money(e.left)} still available`;
    L.push(`- ${e.name} (${fdate(e.date)}): ${money(e.spent)} of ${money(e.budget)}, ${note}.`);
    if (e.plan) { const over = CATS.filter(c => spentByCat(e.id, c) > (+e.plan[c] || 0)); L.push(over.length ? `  Over plan on: ${over.map(c => PLAN_LABEL[c].toLowerCase()).join(", ")}.` : `  Every category is within its plan.`); }
  });
  if (!a.evStats.length) L.push("- No events set up yet.");
  L.push("", "WHERE THE MONEY WENT");
  a.cats.forEach(([c, v]) => L.push(`- ${c}: ${money(v)} (${a.spent ? Math.round(v / a.spent * 100) : 0}%)`));
  if (a.biggest) L.push(`Largest single purchase: ${money(a.biggest.amount)} at ${a.biggest.vendor}${a.biggest.note ? " (" + a.biggest.note + ")" : ""}.`);
  L.push("", "RECOMMENDATIONS");
  const recs = [];
  const tight = a.evStats.filter(e => !e.past && (e.spent > e.budget || e.pct >= 90));
  tight.forEach(e => recs.push(`Pause new purchases for ${e.name} or move money to it from the reserve.`));
  const roomy = a.upcoming.filter(e => e.pct < 50).sort((x, y) => y.left - x.left)[0];
  if (roomy) recs.push(`${roomy.name} still has ${money(roomy.left)}. Plan its big purchases early so prices don't surprise us.`);
  if (a.cats.length && a.spent && a.cats[0][1] / a.spent > 0.4) recs.push(`${a.cats[0][0]} is over 40% of spending. Compare prices or ask a sponsor to cover part of it.`);
  if (a.left > 0 && !a.upcoming.length) recs.push(`We have ${money(a.left)} left and no upcoming events. Decide whether to plan another event or carry it over.`);
  if (!recs.length) recs.push("Spending is on track. Keep logging every receipt the day it happens.");
  recs.slice(0, 3).forEach(r => L.push(`- ${r}`));
  return L.join("\n");
}

/* ---------- receipt AI ---------- */
let workerP = null;
function getWorker() {
  if (!window.Tesseract) return Promise.reject(new Error("AI engine didn't load"));
  if (!workerP) {
    workerP = Tesseract.createWorker("eng", 1, {
      workerPath: new URL("vendor/worker.min.js", location.href).href,
      corePath: new URL("vendor/core", location.href).href,
      langPath: new URL("vendor/lang", location.href).href,
      gzip: true,
      logger: m => {
        if (typeof m.progress === "number") {
          $("ocrFill").style.width = Math.round(m.progress * 100) + "%";
          if (m.status) $("aiStatus").textContent = m.status === "recognizing text" ? "Reading the receipt..." : "Loading the AI model (first time only)...";
        }
      }
    }).catch(e => { workerP = null; throw e; });
  }
  return workerP;
}
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, "0");
function findDate(text) {
  let m = text.match(/\b(20\d{2})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = text.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; if (+m[1] <= 12 && +m[2] <= 31) return `${y}-${pad(m[1])}-${pad(m[2])}`; }
  m = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(20\d{2})\b/i);
  if (m) return `${m[3]}-${pad(MONTHS[m[1].toLowerCase()])}-${pad(m[2])}`;
  return "";
}
const amountsIn = line => [...line.replace(/(\d)\s*[,.]\s*(\d{2})\b/g, "$1.$2").matchAll(/\$?\s?(\d{1,5}\.\d{2})\b/g)].map(x => +x[1]);
function findTotal(lines) {
  const pick = re => { for (let i = lines.length - 1; i >= 0; i--) { if (re.test(lines[i])) { const a = amountsIn(lines[i]); if (a.length) return a[a.length - 1]; const b = amountsIn(lines[i + 1] || ""); if (b.length) return b[0]; } } return 0; };
  return pick(/\b(grand\s*total|total\s*due|amount\s*due|balance\s*due)\b/i)
    || pick(/^(?!.*sub\s*-?\s*total).*\btotal\b/i)
    || Math.max(0, ...lines.flatMap(amountsIn));
}
const SKIP = /(receipt|sample|order|invoice|tel|phone|www|http|thank|cashier|store\s*#|date|time|visa|mastercard|amex|debit|paid|change)/i;
function findVendor(lines) {
  for (const l of lines.slice(0, 6)) {
    const t = l.replace(/[^A-Za-z0-9&'.\- ]/g, " ").replace(/\s+/g, " ").trim();
    if (t.length >= 3 && /[A-Za-z]{3}/.test(t) && !SKIP.test(t) && !/\d{3,}/.test(t)) return t.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\bCo\b\.?/, "Co.");
  }
  return "";
}
const CAT_WORDS = [
  ["Food & drinks", /pizza|food|snack|chip|cookie|soda|drink|water|coffee|tea|juice|market|grocer|deli|cafe|restaurant|burger|taco|sandwich|donut|bagel|catering/i],
  ["Printing & marketing", /print|copy|copies|flyer|poster|banner\s*print|sticker|ad\b|advert|signage/i],
  ["Speaker & gifts", /gift|flower|card\b|mug|award|trophy|thank/i],
  ["Decorations", /balloon|banner|party|decor|streamer|tablecloth|confetti/i],
  ["Supplies", /office|staple|paper|marker|pen\b|pens\b|tape|folder|notebook|supply|supplies|battery|cable/i]
];
const guessCategory = text => (CAT_WORDS.find(([, re]) => re.test(text)) || ["Other"])[0];
function itemsSummary(lines) {
  const items = lines.filter(l => amountsIn(l).length && !/(sub\s*-?\s*total|total|tax|visa|change|cash|balance|due|paid)/i.test(l))
    .map(l => l.replace(/\$?\s?\d{1,5}[.,]\d{2}.*$/, "").replace(/^\s*\d+\s*[x×]\s*/i, "").replace(/[^A-Za-z0-9 ,&'-]/g, " ").replace(/\s+/g, " ").trim())
    .filter(t => /[A-Za-z]{3}/.test(t));
  const s = items.slice(0, 3).join(", ");
  return s.length > 60 ? s.slice(0, 57) + "..." : s;
}
function guessEvent(date, text) {
  const evs = sortedEvents();
  const byName = evs.find(e => e.name.toLowerCase().split(/\W+/).filter(w => w.length > 4).some(w => text.toLowerCase().includes(w)));
  if (byName) return byName.id;
  if (!date) return "";
  const next = evs.find(e => e.date >= date);
  return next ? next.id : "";
}
async function readReceipt(img) {
  $("ocrBar").hidden = false; $("ocrFill").style.width = "0%";
  $("aiStatus").textContent = "Starting the AI model...";
  try {
    const w = await getWorker();
    const { data } = await w.recognize(img);
    const text = data.text || "";
    const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
    const vendor = findVendor(lines), date = findDate(text), total = findTotal(lines);
    const found = [vendor, date, total].filter(Boolean).length;
    if (!found) { $("aiStatus").textContent = "I couldn't read that receipt. Try a sharper, well-lit photo, or type it in."; return; }
    if (vendor) $("fVendor").value = vendor;
    if (date) $("fDate").value = date;
    if (total) $("fAmount").value = total.toFixed(2);
    $("fCat").value = guessCategory(text);
    const ev = guessEvent(date, text);
    if ([...$("fEvent").options].some(o => o.value === ev)) $("fEvent").value = ev;
    const items = itemsSummary(lines); if (items) $("fNote").value = items;
    $("expForm").dataset.ai = "1";
    const miss = [!vendor && "store", !date && "date", !total && "total"].filter(Boolean);
    $("aiStatus").textContent = "AI filled the form. Check it, then save." + (miss.length ? ` It couldn't find the ${miss.join(" or ")}.` : "");
  } catch (e) {
    $("aiStatus").textContent = "The AI reader couldn't start here. You can still type the receipt in.";
  } finally { setTimeout(() => { $("ocrBar").hidden = true; }, 400); }
}
function sampleReceipt() {
  const c = document.createElement("canvas"); c.width = 840; c.height = 1180;
  const g = c.getContext("2d"); g.scale(2, 2);
  g.fillStyle = "#fff"; g.fillRect(0, 0, 420, 590); g.fillStyle = "#111"; g.textAlign = "center";
  g.font = "bold 26px monospace"; g.fillText("CAMPUS PIZZA CO.", 210, 56);
  g.font = "16px monospace"; g.fillText("Sample receipt", 210, 84); g.fillText("03/10/2027  6:42 PM", 210, 108);
  const L = [["4 Large cheese pizza", "59.96"], ["2 Soda 2 liter", "4.98"], ["", ""], ["Subtotal", "64.94"], ["Sales tax 6%", "3.90"]];
  g.textAlign = "left"; let y = 160;
  L.forEach(([a, b]) => { g.fillText(a, 30, y); g.textAlign = "right"; g.fillText(b, 390, y); g.textAlign = "left"; y += 30; });
  g.fillRect(30, y - 8, 360, 2); g.font = "bold 22px monospace"; g.fillText("TOTAL", 30, y + 28); g.textAlign = "right"; g.fillText("68.84", 390, y + 28);
  g.font = "16px monospace"; g.textAlign = "center"; g.fillText("Thank you!", 210, y + 90);
  return c;
}

/* ---------- events ---------- */
$("fCat").innerHTML = CATS.map(c => `<option>${esc(c)}</option>`).join("");
$("fDate").value = todayISO();
const drop = $("drop"), file = $("file");
drop.onclick = () => file.click();
drop.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } };
file.onchange = () => { if (file.files[0]) readReceipt(file.files[0]); file.value = ""; };
drop.ondragover = e => { e.preventDefault(); drop.classList.add("on"); };
drop.ondragleave = () => drop.classList.remove("on");
drop.ondrop = e => { e.preventDefault(); drop.classList.remove("on"); const f = e.dataTransfer.files[0]; if (f && f.type.startsWith("image/")) readReceipt(f); };
$("tryReceipt").onclick = () => readReceipt(sampleReceipt());

function resetForm() { $("expForm").reset(); $("fDate").value = todayISO(); delete $("expForm").dataset.ai; $("aiStatus").textContent = ""; $("formErr").textContent = ""; }
$("resetBtn").onclick = resetForm;
$("expForm").addEventListener("submit", e => {
  e.preventDefault();
  const amt = r2(parseFloat($("fAmount").value));
  if (!(amt > 0)) { $("formErr").textContent = "Enter a total above $0."; return; }
  S.expenses.push({ id: uid(), vendor: $("fVendor").value.trim(), date: $("fDate").value, amount: amt, category: $("fCat").value, eventId: $("fEvent").value, note: $("fNote").value.trim(), ai: !!$("expForm").dataset.ai });
  save(); resetForm();
});
$("ledger").addEventListener("click", e => {
  const b = e.target.closest("[data-del]"); if (!b) return;
  if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to delete"; return; }
  S.expenses = S.expenses.filter(x => x.id !== b.dataset.del); save();
});
$("setForm").addEventListener("submit", e => {
  e.preventDefault();
  S.settings = { clubName: $("sName").value.trim(), semester: $("sSem").value.trim(), perEvent: r2(parseFloat($("sPer").value)), totalBudget: r2(parseFloat($("sTotal").value)) };
  $("setMsg").textContent = "Saved."; save();
});
$("evForm").addEventListener("submit", e => {
  e.preventDefault();
  S.events.push({ id: uid(), name: $("eName").value.trim(), date: $("eDate").value, budget: r2(parseFloat($("eBudget").value)) });
  $("evForm").reset(); if (+S.settings.perEvent) $("eBudget").value = +S.settings.perEvent; save();
});
$("evList").addEventListener("click", e => {
  const b = e.target.closest("[data-delev]"); if (!b) return;
  if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to remove"; return; }
  S.events = S.events.filter(x => x.id !== b.dataset.delev);
  S.expenses.forEach(x => { if (x.eventId === b.dataset.delev) x.eventId = ""; });
  save();
});
$("wipeBtn").onclick = e => {
  const b = e.target;
  if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to delete everything"; return; }
  S = blank(); b.dataset.sure = ""; b.textContent = "Delete everything in this browser"; save();
};
$("loadExample").onclick = () => { S = JSON.parse(JSON.stringify(EXAMPLE)); S.events.forEach(e => { e.plan = suggestPlan(e.budget, e.people, e.type); }); save(); };
$("startOwn").onclick = () => { S = blank(); save(); $("setup").open = true; $("setup").scrollIntoView({ behavior: "smooth" }); setTimeout(() => $("sName").focus(), 400); };
$("openSetup").onclick = () => { $("setup").open = true; $("setup").scrollIntoView({ behavior: "smooth" }); setTimeout(() => $("sName").focus(), 400); };
for (const id of ["aEvent", "aWhat", "aQty", "aPrice"]) $(id).addEventListener("input", afford);
$("reportBtn").onclick = () => { $("report").hidden = false; $("copyBtn").hidden = false; $("report").textContent = buildReport(); };
$("copyBtn").onclick = async () => {
  try { await navigator.clipboard.writeText(buildReport()); $("copyBtn").textContent = "Copied"; }
  catch (_) { $("copyBtn").textContent = "Select the text to copy"; }
  setTimeout(() => { $("copyBtn").textContent = "Copy report"; }, 2000);
};
$("csvBtn").onclick = () => {
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["Date", "Store", "Event", "Category", "Amount", "What was bought"]].concat(
    [...S.expenses].sort((a, b) => String(a.date).localeCompare(String(b.date))).map(e => [e.date, e.vendor, (S.events.find(v => v.id === e.eventId) || {}).name || "Reserve", e.category, (+e.amount).toFixed(2), e.note]));
  const blob = new Blob([rows.map(r => r.map(q).join(",")).join("\r\n")], { type: "text/csv" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = (S.settings.clubName || "club").replace(/[^\w-]+/g, "_") + "_ledger.csv";
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
if (S.example && !("perEvent" in S.settings)) { S = JSON.parse(JSON.stringify(EXAMPLE)); S.events.forEach(e => { e.plan = suggestPlan(e.budget, e.people, e.type); }); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) {} }
if (!hasData()) $("setup").open = false;
render();
})();
