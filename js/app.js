// Club Money Copilot: user interface. All money math lives in store.js; receipt reading in receipt.js.
import {
  CATEGORIES, EVENT_TYPES, GROUP_TYPES, STORAGE_KEY, toCents, formatMoney, centsToInput, todayISO, isISODate, formatDate, uid, sum,
  blankState, normalize, loadState, saveState, exportBackup, parseBackup, eventSummary, planBreakdown, clubSummary,
  checkAffordability, suggestPlan, findDuplicate, buildInsights, buildReport, buildCSV, exampleState,
} from "./store.js";

/* ---------------- state & persistence ---------------- */

let state = blankState();
let storageOK = true;
let saveError = false;
let backupNudgeDismissed = false;
const storage = (() => {
  try { const k = "__cmc_test"; localStorage.setItem(k, "1"); localStorage.removeItem(k); return localStorage; }
  catch { storageOK = false; const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
})();

function commit({ render: doRender = true } = {}) {
  const r = saveState(storage, state);
  saveError = !r.ok;
  if (doRender) render();
}

/* ---------------- tiny helpers ---------------- */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pct = (x) => (Number.isFinite(x) ? Math.round(x * 100) : 100) + "%";
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const evName = (id) => (state.events.find((e) => e.id === id) || {}).name || "General (no event)";
const isEmptyClub = () => state.mode === "empty";
const daysAgo = (iso) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : null);

function moneyField(name, label, { value = "", hint = "", required = false, id = name } = {}) {
  return `<div class="field"><label for="f-${id}">${label}${hint ? ` <span class="hint">${hint}</span>` : ""}</label>
    <div class="money-input"><input id="f-${id}" name="${name}" inputmode="decimal" autocomplete="off" value="${esc(value)}" ${required ? "required" : ""} aria-describedby="e-${id}"></div>
    <p class="err" id="e-${id}" hidden></p></div>`;
}
function setErr(form, name, msg) {
  const input = form.elements[name];
  const box = $(`#e-${input.id.slice(2)}`, form);
  input.setAttribute("aria-invalid", msg ? "true" : "false");
  if (box) { box.textContent = msg || ""; box.hidden = !msg; }
  return !msg;
}
const ICON = {
  x: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  bad: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 17h.01"/></svg>',
  warn: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/></svg>',
  info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
  good: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  lock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
};
const LEVEL_WORD = { bad: "Problem", warn: "Heads up", info: "Note", good: "Good news" };

function statusPill(s) {
  if (s.status === "over") return `<span class="pill bad">Over by ${formatMoney(-s.remaining)}</span>`;
  if (s.status === "tight") return `<span class="pill warn">${pct(s.pct)} used</span>`;
  if (s.status === "unbudgeted") return `<span class="pill">No budget set</span>`;
  return `<span class="pill good">${formatMoney(s.remaining)} left</span>`;
}
function eventBar(s) {
  const cap = Math.max(s.budget, s.committed, 1);
  const w1 = (s.spent / cap) * 100, w2 = (s.pending / cap) * 100;
  const cls = s.status === "over" ? "over" : s.status === "tight" ? "tight" : "";
  return `<div class="bar ${cls}" role="img" aria-label="${formatMoney(s.committed)} of ${formatMoney(s.budget)} used${s.pending ? `, including ${formatMoney(s.pending)} pending` : ""}"><i style="width:${w1}%"></i><i class="pend" style="width:${w2}%"></i></div>`;
}
function when(s) {
  if (!s.ev.date) return "No date";
  const d = s.daysAway;
  const rel = d === 0 ? "today" : d === 1 ? "tomorrow" : d > 1 && d <= 30 ? `in ${d} days` : d < 0 ? "past" : "";
  return formatDate(s.ev.date, { month: "short", day: "numeric" }) + (rel ? ` · ${rel}` : "");
}

/* ---------------- toasts ---------------- */

function toast(msg, { undo, tone, ms = 6000 } = {}) {
  const el = document.createElement("div");
  el.className = "toast" + (tone === "bad" ? " bad" : "");
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Undo</button>' : ""}<button type="button" aria-label="Dismiss">${ICON.x}</button>`;
  const kill = () => el.remove();
  const btns = $$("button", el);
  if (undo) btns[0].onclick = () => { undo(); kill(); };
  btns[btns.length - 1].onclick = kill;
  $("#toasts").replaceChildren(el);
  setTimeout(kill, ms);
}

/* ---------------- dialogs ---------------- */

function openDialog({ title, body, foot, onSubmit, onOpen, wide = false, label }) {
  const opener = document.activeElement;
  const d = document.createElement("dialog");
  if (wide) d.style.width = "min(760px, calc(100vw - 24px))";
  const tid = uid("dt_");
  d.setAttribute("aria-labelledby", tid);
  d.innerHTML = `<form class="dlg" novalidate>
    <div class="dlg-head"><h2 id="${tid}">${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Close">${ICON.x}</button></div>
    <div class="dlg-body">${body}</div>
    ${foot ? `<div class="dlg-foot">${foot}</div>` : ""}</form>`;
  if (label) d.setAttribute("aria-label", label);
  $("#dialogs").append(d);
  const form = $("form", d);
  const close = () => d.close();
  d.addEventListener("close", () => { d.remove(); if (opener && opener.isConnected) opener.focus(); });
  d.addEventListener("click", (e) => { if (e.target === d) close(); if (e.target.closest("[data-close]")) close(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); onSubmit && onSubmit(form, close, e.submitter); });
  d.showModal();
  onOpen && onOpen(form, close, d);
  const first = $("[autofocus]", d);
  if (first) first.focus();
  return { d, form, close };
}

function confirmDialog({ title, text, yes = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const { d } = openDialog({
      title,
      body: `<p>${text}</p>`,
      foot: `<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn ${danger ? "danger" : "primary"}" autofocus>${esc(yes)}</button>`,
      onSubmit: (_f, close) => { answered = true; resolve(true); close(); },
    });
    d.addEventListener("close", () => { if (!answered) resolve(false); });
  });
}

/* ---------------- file helpers ---------------- */

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const fileSlug = () => (state.settings.clubName || "club").toLowerCase().replace(/^example:\s*/, "example-").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "club";

function downloadBackup() {
  download(`club-money-backup-${fileSlug()}-${todayISO()}.json`, exportBackup(state), "application/json");
  state.meta.lastBackupAt = new Date().toISOString();
  commit();
  toast("Backup downloaded. Keep the file somewhere safe, like Google Drive or email.");
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const t = Object.assign(document.createElement("textarea"), { value: text });
    t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {}
    t.remove(); return ok;
  }
}

/* ---------------- routing ---------------- */

function route() {
  const h = location.hash.replace(/^#/, "");
  const [name, arg] = h.split("/");
  return { name: ["overview", "events", "event", "expenses", "reports"].includes(name) ? name : "overview", arg: arg ? decodeURIComponent(arg) : "" };
}
let lastRouteKey = "";

function render() {
  const welcome = isEmptyClub();
  $("#clubChip").hidden = welcome;
  $("#topActions").hidden = welcome;
  $("#deskNav").hidden = welcome;
  $("#bottomNav").hidden = welcome;
  $("#clubChipName").textContent = state.settings.clubName || "My budget";
  renderBanners();
  for (const v of $$(".view")) v.hidden = true;
  if (welcome) { renderWelcome(); $("#view-welcome").hidden = false; document.title = "Club Money Copilot: a free budget tracker for events, groups and you"; return; }
  let { name, arg } = route();
  if (name === "event" && !state.events.find((e) => e.id === arg)) name = "events";
  const navName = name === "event" ? "events" : name;
  for (const a of $$(".tabs a")) {
    if (a.getAttribute("href") === "#" + navName) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  const view = $(`#view-${name}`);
  ({ overview: renderOverview, events: renderEvents, event: (v) => renderEvent(v, arg), expenses: renderExpenses, reports: renderReports })[name](view);
  view.hidden = false;
  const titles = { overview: "Overview", events: "Events", event: evName(arg), expenses: "Expenses", reports: "Reports" };
  document.title = `${titles[name]} · Club Money Copilot`;
  const key = name + "/" + arg;
  if (lastRouteKey && key !== lastRouteKey) {
    const h1 = $("h1", view);
    if (h1) { h1.setAttribute("tabindex", "-1"); h1.focus({ preventScroll: true }); }
    window.scrollTo(0, 0);
  }
  lastRouteKey = key;
}

/* ---------------- banners ---------------- */

function renderBanners() {
  const out = [];
  if (!storageOK) out.push(`<div class="banner warn" role="alert"><span class="grow"><strong>This browser isn't letting the site save.</strong> This often happens in private browsing. Your changes will disappear when you close the tab. Download a backup before you leave.</span><button class="btn sm" data-action="backup">Download backup</button></div>`);
  else if (saveError) out.push(`<div class="banner warn" role="alert"><span class="grow"><strong>Your last change couldn't be saved.</strong> Browser storage may be full or blocked. Download a backup now so nothing is lost.</span><button class="btn sm" data-action="backup">Download backup</button></div>`);
  if (state.mode === "example") out.push(`<div class="banner"><span class="grow"><strong>You're exploring example data.</strong> This is a made-up student club so you can try everything. Nothing here is real.</span><button class="btn sm primary" data-action="start-own">Start my own</button></div>`);
  if (state.mode === "own" && storageOK && !backupNudgeDismissed && state.expenses.length >= 5) {
    const since = daysAgo(state.meta.lastBackupAt);
    if (since === null || since >= 30) out.push(`<div class="banner warn"><span class="grow">${since === null ? "You haven't downloaded a backup yet." : `Your last backup was ${since} days ago.`} Your data lives only in this browser, so clearing browsing data would erase it.</span><button class="btn sm" data-action="backup">Download backup</button><button class="btn sm ghost" data-action="dismiss-backup">Not now</button></div>`);
  }
  $("#banners").innerHTML = out.join("");
  $("#banners").hidden = !out.length;
}

/* ---------------- welcome ---------------- */

function renderWelcome() {
  $("#view-welcome").innerHTML = `
  <div class="card welcome">
    <div>
      <p class="pill brand">Free · No sign-up</p>
      <h1 style="margin-top:12px">Know where your money is going.</h1>
      <p class="lead">Budget every event, from club meetings and team trips to birthdays and weddings. Log expenses or scan receipts, check what you can afford before you buy, and share a clear report.</p>
      <p class="small muted" style="margin-top:10px">Made for clubs, teams, nonprofits, small businesses, families and anyone planning on their own.</p>
      <div class="row" style="margin-top:24px">
        <button class="btn primary" data-action="setup">Get started</button>
        <button class="btn ghost" data-action="load-example">Explore with example data</button>
      </div>
      <p class="small muted" style="margin-top:14px">Already used it on another device? <button class="btn link" data-action="restore">Restore a backup file</button></p>
    </div>
    <div class="stack" style="gap:18px">
      <ol class="steps">
        <li><span><b>Add your events</b><span class="muted small">Give each one a budget. Get a suggested split for food, supplies, printing and more, then adjust it.</span></span></li>
        <li><span><b>Record what you spend</b><span class="muted small">Type it in, or snap a receipt and let text recognition fill in the store, date and total for you to check.</span></span></li>
        <li><span><b>See where you stand</b><span class="muted small">What's spent, what's still pending, what's left, and what needs attention.</span></span></li>
      </ol>
      <p class="privacy">${ICON.lock}<span>Everything is saved only in this browser on this device. No account, and receipt photos are read on your device and never uploaded.</span></p>
    </div>
  </div>
  <div class="card"><div class="card-head"><h2>Plans</h2><p>Start free. Pro is for groups that want everyone working from the same budget.</p></div>${plansHTML()}</div>`;
}

/* ---------------- setup & settings ---------------- */

function openSetup({ fromExample = false } = {}) {
  const st = fromExample ? blankState().settings : state.settings;
  openDialog({
    title: isEmptyClub() || fromExample ? "Get started" : "Details",
    body: `
      <p class="muted small">Only the name is required. You can change all of this later.</p>
      <div class="field"><label for="f-gtype">Who is this budget for?</label><select id="f-gtype" name="gtype">${Object.entries(GROUP_TYPES).map(([k, v]) => `<option value="${k}" ${k === (st.groupType || "club") ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></div>
      <div class="field"><label for="f-clubName">Name <span class="hint">e.g. Robotics Club, Smith Family, Spring Trip</span></label><input id="f-clubName" name="clubName" maxlength="80" value="${esc(st.clubName)}" required autofocus aria-describedby="e-clubName"><p class="err" id="e-clubName" hidden></p></div>
      <div class="field"><label for="f-term">Time period <span class="hint">optional, e.g. Spring 2027 or 2027</span></label><input id="f-term" name="term" maxlength="40" value="${esc(st.term)}"></div>
      ${moneyField("funds", "Total money available", { value: centsToInput(st.fundsCents), hint: "optional. Everything you can spend, across every event." })}
      ${moneyField("perEvent", "Usual budget per event", { value: centsToInput(st.defaultEventCents), hint: "optional. Pre-fills new events." })}`,
    foot: `<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">${isEmptyClub() || fromExample ? "Create" : "Save"}</button>`,
    onSubmit: (f, close) => {
      const name = f.clubName.value.trim();
      const funds = f.funds.value.trim() ? toCents(f.funds.value) : null;
      const per = f.perEvent.value.trim() ? toCents(f.perEvent.value) : null;
      let ok = setErr(f, "clubName", name ? "" : "Enter a name.");
      ok = setErr(f, "funds", funds === null || funds >= 0 ? "" : "Enter an amount like 1500 or 1,500.00 (no negatives).") && ok;
      ok = setErr(f, "perEvent", per === null || per >= 0 ? "" : "Enter an amount like 300.") && ok;
      if (!ok) { $("[aria-invalid=true]", f)?.focus(); return; }
      const wasNew = isEmptyClub() || fromExample;
      if (fromExample) state = blankState();
      state.settings = { clubName: name, groupType: f.gtype.value, term: f.term.value.trim(), fundsCents: Number.isNaN(funds) ? null : funds, defaultEventCents: Number.isNaN(per) ? null : per };
      if (wasNew) { state.mode = "own"; state.meta.createdAt = new Date().toISOString(); }
      commit({ render: false });
      close();
      if (wasNew) { location.hash = "#overview"; render(); toast(`${name} is set up. Add your first event next.`); }
      else { render(); toast("Details saved."); }
    },
  });
}

function openSettings() {
  const c = clubSummary(state);
  const since = daysAgo(state.meta.lastBackupAt);
  openDialog({
    title: "Settings",
    body: `
      <section class="stack" style="gap:8px">
        <h3>${esc(state.settings.clubName || "Your budget")}</h3>
        <p class="small muted">${esc(state.settings.term || "No term set")} · Total money: ${state.settings.fundsCents === null ? "not entered" : formatMoney(state.settings.fundsCents)} · Usual event budget: ${state.settings.defaultEventCents === null ? "not set" : formatMoney(state.settings.defaultEventCents)}</p>
        <div><button type="button" class="btn ghost sm" data-act="details">Edit details</button></div>
      </section>
      <hr style="border:0;border-top:1px solid var(--line);width:100%">
      <section class="stack" style="gap:8px">
        <h3>Backup and move devices</h3>
        <p class="small muted">Your data is stored only in this browser (${plural(state.events.length, "event")}, ${plural(state.expenses.length, "expense")}). Clearing browsing data, or using a different browser or device, means you won't see it. A backup file lets you keep a copy, hand the books to the next treasurer, or move to another device.</p>
        <p class="small">${since === null ? "No backup downloaded yet." : `Last backup downloaded ${since === 0 ? "today" : since === 1 ? "yesterday" : `${since} days ago`}.`}</p>
        <div class="row"><button type="button" class="btn sm" data-act="backup">Download backup</button><button type="button" class="btn ghost sm" data-act="restore">Restore from a backup file</button></div>
      </section>
      <hr style="border:0;border-top:1px solid var(--line);width:100%">
      <section class="stack" style="gap:8px">
        <h3>Start over</h3>
        <p class="small muted">${state.mode === "example" ? "Clear the example data and set up your own." : "Erase this data from this browser. Download a backup first if you might need it."}</p>
        <div class="row">${state.mode === "example" ? '<button type="button" class="btn primary sm" data-act="start-own">Start my own</button>' : '<button type="button" class="btn danger sm" data-act="erase">Erase all data</button><button type="button" class="btn ghost sm" data-act="example">Try example data</button>'}</div>
      </section>
      <p class="tiny muted">Money left right now: ${formatMoney(c.available)}.</p>`,
    onOpen: (f, close) => {
      f.addEventListener("click", async (e) => {
        const act = e.target.closest("[data-act]")?.dataset.act;
        if (!act) return;
        if (act === "details") { close(); openSetup(); }
        if (act === "backup") downloadBackup();
        if (act === "restore") { close(); $("#restoreInput").click(); }
        if (act === "start-own") { close(); startOwn(); }
        if (act === "example") { close(); loadExample(); }
        if (act === "erase") {
          close();
          const ok = await confirmDialog({ title: "Erase all data?", text: `This permanently removes ${esc(state.settings.clubName || "this budget")}, ${plural(state.events.length, "event")} and ${plural(state.expenses.length, "expense")} from this browser. It can't be undone unless you have a backup file.`, yes: "Erase everything", danger: true });
          if (ok) { state = blankState(); commit(); toast("All data erased."); }
        }
      });
    },
  });
}

async function startOwn() {
  if (state.mode === "example") {
    const ok = await confirmDialog({ title: "Start your own?", text: "This clears the example data. Yours starts empty.", yes: "Clear example and continue" });
    if (!ok) return;
    openSetup({ fromExample: true });
  } else openSetup();
}

async function loadExample() {
  if (state.mode === "own" && (state.events.length || state.expenses.length)) {
    const ok = await confirmDialog({ title: "Replace your data with example data?", text: `This removes your ${plural(state.events.length, "event")} and ${plural(state.expenses.length, "expense")} from this browser. Download a backup first if you want to keep them.`, yes: "Replace with example", danger: true });
    if (!ok) return;
  }
  state = exampleState();
  commit({ render: false });
  location.hash = "#overview";
  render();
  toast("Example data loaded. Explore freely. Nothing here is real.");
}

async function restoreFromFile(file) {
  if (!file) return;
  if (file.size > 5e6) { toast("That file is too big to be a backup.", { tone: "bad" }); return; }
  const r = parseBackup(await file.text());
  if (!r.ok) { toast(r.error, { tone: "bad", ms: 9000 }); return; }
  const cur = !isEmptyClub() ? ` This replaces what's in this browser now (${plural(state.events.length, "event")}, ${plural(state.expenses.length, "expense")}).` : "";
  const ok = await confirmDialog({ title: "Restore this backup?", text: `<strong>${esc(r.summary.clubName)}</strong>: ${plural(r.summary.events, "event")}, ${plural(r.summary.expenses, "expense")}.${cur}`, yes: "Restore", danger: !!cur });
  if (!ok) return;
  state = r.state;
  state.meta.lastBackupAt = new Date().toISOString();
  commit({ render: false });
  location.hash = "#overview";
  render();
  toast("Backup restored.");
}

/* ---------------- overview ---------------- */

function renderOverview(view) {
  const c = clubSummary(state);
  const st = state.settings;
  const insights = buildInsights(state);
  const nothing = !state.events.length && !state.expenses.length;
  const parts = [
    ["Spent", c.spent, "var(--spent)"], ["Pending", c.pending, "var(--pending)"],
    ["Still set aside for events", Math.max(0, Math.min(c.reservedForEvents, c.available)), "var(--reserved)"],
  ];
  const total = Math.max(c.funds, c.spent + c.pending, 1);
  const meter = parts.map(([, v, col]) => `<i style="width:${(Math.max(0, v) / total) * 100}%;background:${col}"></i>`).join("");
  const freeShown = Math.max(0, c.free);

  view.innerHTML = `
  <div class="view-head"><div><h1 id="h-overview">${esc(st.clubName || "Your budget")}</h1><p class="muted">${esc(st.term || "")}</p></div></div>
  <div class="card">
    <div class="hero">
      <div>
        <p class="muted small" style="font-weight:600">Money left</p>
        <p class="big num ${c.available < 0 ? "neg" : ""}">${formatMoney(c.available)}</p>
        <p class="muted small" style="margin-top:6px">of ${formatMoney(c.funds)} ${c.fundsSource === "events" ? "(the total of your event budgets)" : "for the term"}, after ${formatMoney(c.spent + c.pending)} spent or pending.</p>
      </div>
    </div>
    ${c.fundsSource === "events" && !nothing ? `<p class="small" style="margin-top:12px">You haven't entered your total money, so this uses the sum of your event budgets. <button class="btn link" data-action="details">Add total money</button></p>` : ""}
    <div class="meter" role="img" aria-label="${formatMoney(c.spent)} spent, ${formatMoney(c.pending)} pending, ${formatMoney(Math.max(0, c.reservedForEvents))} still set aside for events, ${formatMoney(freeShown)} free to use">${meter}</div>
    <div class="legend"><span style="--c:var(--spent)">Spent</span><span style="--c:var(--pending)">Pending</span><span style="--c:var(--reserved)">Set aside for events</span><span style="--c:var(--free)">Free to use</span></div>
    <div class="kpis">
      <div class="kpi"><b class="num">${formatMoney(c.spent)}</b><span>Spent</span></div>
      <div class="kpi"><b class="num">${formatMoney(c.pending)}</b><span>Pending (not paid yet)</span></div>
      <div class="kpi"><b class="num">${formatMoney(Math.max(0, c.reservedForEvents))}</b><span>Still set aside for events</span></div>
      <div class="kpi"><b class="num" style="${c.free < 0 ? "color:var(--bad)" : ""}">${formatMoney(c.free)}</b><span>Free to use</span></div>
    </div>
  </div>

  ${nothing ? `
  <div class="card">
    <h2>Get started</h2>
    <ol class="steps" style="margin-top:16px">
      <li><span><b>Add your first event</b><span class="muted small">Name, date and budget. You'll get a suggested spending split you can edit.</span><span class="row" style="margin-top:8px"><button class="btn sm primary" data-action="add-event">Add an event</button></span></span></li>
      <li><span><b>Record an expense</b><span class="muted small">Type one in or scan a receipt.</span><span class="row" style="margin-top:8px"><button class="btn sm ghost" data-action="add-expense">Add expense</button><button class="btn sm ghost" data-action="scan">Scan receipt</button></span></span></li>
    </ol>
  </div>` : `
  <div class="grid-2">
    <div class="stack">
      <div class="card">
        <div class="card-head"><h2>Needs attention</h2></div>
        ${insightList(insights)}
      </div>
      <div class="card">
        <div class="card-head"><h2>Upcoming events</h2><a href="#events" class="small">All events</a></div>
        ${c.upcoming.length ? `<div class="stack" style="gap:14px">${c.upcoming.slice(0, 4).map(upcomingRow).join("")}</div>` : `<p class="muted">No upcoming events with a date. <button class="btn link" data-action="add-event">Add an event</button></p>`}
      </div>
      <div class="card">
        <div class="card-head"><h2>Recent expenses</h2><a href="#expenses" class="small">All expenses</a></div>
        ${state.expenses.length ? `<ul class="tx">${recent(5).map(txRow).join("")}</ul>` : `<p class="muted">Nothing recorded yet.</p>`}
      </div>
    </div>
    <div class="stack">
      <div class="card" id="afford-home"></div>
      <div class="card">
        <div class="card-head"><h2>Spending by category</h2></div>
        ${categoryBars(c)}
      </div>
    </div>
  </div>`}`;
  const a = $("#afford-home", view);
  if (a) mountAfford(a, {});
}

function insightList(insights) {
  if (!insights.length) return `<p class="muted">Nothing needs attention right now.</p>`;
  return `<ul class="ins">${insights.map((i) => `<li class="${i.level}"><span aria-hidden="true" style="color:var(--${i.level === "info" ? "muted" : i.level})">${ICON[i.level]}</span><span><span class="sr-only">${LEVEL_WORD[i.level]}: </span>${i.ref ? `<button type="button" data-goto="${esc(i.ref)}">${esc(i.text)}</button>` : esc(i.text)}</span></li>`).join("")}</ul>`;
}
function upcomingRow(s) {
  return `<a href="#event/${encodeURIComponent(s.ev.id)}" style="text-decoration:none;display:grid;gap:6px">
    <span class="row" style="justify-content:space-between"><span><strong>${esc(s.ev.name)}</strong> <span class="muted small">${when(s)}</span></span>${statusPill(s)}</span>
    ${eventBar(s)}
    <span class="small muted num">${formatMoney(s.committed)} of ${formatMoney(s.budget)}${s.pending ? ` (incl. ${formatMoney(s.pending)} pending)` : ""}</span></a>`;
}
function categoryBars(c) {
  if (!c.byCategory.length) return `<p class="muted">Paid expenses will show up here by category.</p>`;
  const max = c.byCategory[0].cents;
  return `<div class="cat-bars">${c.byCategory.map((r) => `<div class="r"><span>${esc(r.category)}</span><span class="b" aria-hidden="true"><i style="width:${(r.cents / max) * 100}%"></i></span><span class="num">${formatMoney(r.cents)} <span class="muted tiny">${Math.round((r.cents / c.spent) * 100)}%</span></span></div>`).join("")}</div>`;
}
const recent = (n) => [...state.expenses].sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.createdAt - a.createdAt).slice(0, n);
function txRow(x) {
  return `<li><button type="button" class="tx-row" data-edit-expense="${esc(x.id)}" aria-label="Edit ${esc(x.vendor || "expense")}, ${formatMoney(x.amountCents)}, ${formatDate(x.date)}">
    <span class="d">${x.date ? formatDate(x.date, { month: "short", day: "numeric" }) : "No date"}</span>
    <span><span class="v" style="display:block">${esc(x.vendor || "Unknown store")}</span><span class="m" style="display:block">${esc(x.category)} · ${esc(evName(x.eventId))}${x.note ? ` · ${esc(x.note)}` : ""}</span></span>
    <span class="a">${formatMoney(x.amountCents)}${x.status === "pending" ? '<br><span class="pill warn">Pending</span>' : ""}</span></button></li>`;
}

/* ---------------- affordability ---------------- */

function mountAfford(el, { eventId }) {
  const fixed = eventId !== undefined;
  const upcomingFirst = [...state.events].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  const t = todayISO();
  const defaultEv = fixed ? eventId : (upcomingFirst.find((e) => !e.date || e.date >= t) || upcomingFirst[0] || { id: "" }).id;
  const k = uid("af");
  el.innerHTML = `
    <div class="card-head"><h2>Can we afford it?</h2><p>Check a purchase before you make it.</p></div>
    <form class="stack" style="gap:12px" novalidate>
      ${fixed ? "" : `<div class="field"><label for="${k}-ev">Pay for it from</label><select id="${k}-ev" name="ev">${upcomingFirst.map((e) => `<option value="${esc(e.id)}" ${e.id === defaultEv ? "selected" : ""}>${esc(e.name)}</option>`).join("")}<option value="" ${defaultEv ? "" : "selected"}>General money (no event)</option></select></div>`}
      <div class="field"><label for="${k}-what">What is it? <span class="hint">optional</span></label><input id="${k}-what" name="what" maxlength="80" placeholder="e.g. Large pizzas"></div>
      <div class="form-grid">
        <div class="field"><label for="${k}-q">How many</label><input id="${k}-q" name="qty" inputmode="numeric" value="1"></div>
        <div class="field"><label for="${k}-p">Price each</label><div class="money-input"><input id="${k}-p" name="price" inputmode="decimal" placeholder="0.00"></div></div>
      </div>
      <div class="field"><label for="${k}-c">Category <span class="hint">optional, to check against the event's plan</span></label><select id="${k}-c" name="cat"><option value="">Not sure</option>${CATEGORIES.map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>
      <div class="afford-out" aria-live="polite"></div>
    </form>`;
  const f = $("form", el), out = $(".afford-out", el);
  const run = () => {
    const ev = fixed ? eventId : f.ev.value;
    const price = toCents(f.price.value);
    const qty = Number(f.qty.value);
    if (!f.price.value.trim()) { out.innerHTML = `<p class="small muted">Enter a price to see if it fits.</p>`; return; }
    if (Number.isNaN(price) || price < 0) { out.innerHTML = `<p class="err">Enter a price like 12.99.</p>`; return; }
    if (!Number.isInteger(qty) || qty < 1) { out.innerHTML = `<p class="err">Enter a whole number of at least 1 for how many.</p>`; return; }
    const r = checkAffordability(state, { eventId: ev, qty, unitCents: price, category: f.cat.value });
    if (!r.ok) { out.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
    const c = clubSummary(state);
    const lines = [];
    let tone = r.fits ? "good" : "bad";
    let head;
    if (!ev && c.fundsSource === "events") {
      tone = "warn";
      head = `You haven't entered your total money, so there's no general budget to check against. <button class="btn link" type="button" data-action="details">Add total money</button>`;
    } else if (r.fits) {
      head = `<strong>Yes, this fits.</strong> ${formatMoney(r.cost)} is ${r.share === null ? "all" : pct(r.share)} of the ${formatMoney(r.pool)} left for ${esc(r.poolName)}. You'd have <strong>${formatMoney(r.after)}</strong> left.`;
    } else {
      head = r.pool <= 0
        ? `<strong>No.</strong> ${esc(r.poolName)} has ${r.pool < 0 ? `already gone ${formatMoney(-r.pool)} over` : "nothing left"}.`
        : `<strong>Not quite.</strong> ${formatMoney(r.cost)} is ${formatMoney(r.cost - r.pool)} more than the ${formatMoney(r.pool)} left for ${esc(r.poolName)}.`;
      if (r.maxQty) lines.push(`You could afford up to ${r.maxQty} at this price.`);
    }
    if (r.cat) lines.push(r.cat.fits
      ? `Within the ${r.cat.category.toLowerCase()} plan: ${formatMoney(r.cat.after)} of ${formatMoney(r.cat.planned)} would be left.`
      : `This goes ${formatMoney(-r.cat.after)} over the ${r.cat.category.toLowerCase()} plan (${formatMoney(Math.max(r.cat.remaining, 0))} left of ${formatMoney(r.cat.planned)}). You can still buy it if the event budget allows; consider moving money from another category.`);
    if (!r.clubFits) lines.push(`Across your whole budget, this would leave you ${formatMoney(-r.clubAfter)} short.`);
    lines.push(`Already counts paid and pending purchases.`);
    out.innerHTML = `<ul class="ins"><li class="${tone}"><span aria-hidden="true" style="color:var(--${tone})">${ICON[tone]}</span><span>${head}</span></li></ul>
      ${lines.map((l) => `<p class="small" style="margin-top:8px">${l}</p>`).join("")}
      <div class="row" style="margin-top:12px"><button type="button" class="btn sm ghost" data-log>Log as a pending expense</button></div>`;
    $("[data-log]", out).onclick = () => openExpenseDialog({ draft: { amountCents: r.cost, eventId: ev, category: f.cat.value || "Other", status: "pending", note: `${qty > 1 ? qty + " × " : ""}${f.what.value.trim() || "item"}` } });
  };
  f.addEventListener("input", run);
  f.addEventListener("submit", (e) => e.preventDefault());
  run();
}

/* ---------------- events ---------------- */

function renderEvents(view) {
  const c = clubSummary(state);
  const up = c.events.filter((s) => s.upcoming), past = c.events.filter((s) => !s.upcoming);
  const card = (s) => `<button type="button" class="ev-card" data-goto="${esc(s.ev.id)}">
    <span class="t"><span><h3>${esc(s.ev.name)}</h3><span class="small muted">${when(s)}${s.ev.attendees ? ` · ${s.ev.attendees} people` : ""}</span></span>${statusPill(s)}</span>
    ${eventBar(s)}
    <span class="nums"><span><b class="num">${formatMoney(s.committed)}</b> used</span><span>budget <b class="num">${formatMoney(s.budget)}</b></span></span>
    ${s.ev.plan ? "" : `<span class="tiny muted">No spending plan yet</span>`}</button>`;
  view.innerHTML = `
  <div class="view-head"><div><h1 id="h-events">Events</h1><p class="muted">${plural(state.events.length, "event")} · ${formatMoney(c.allocated)} assigned${c.fundsSource === "entered" ? ` of ${formatMoney(c.funds)} total (${formatMoney(c.unallocated)} not assigned yet)` : ""}</p></div>
    <button class="btn primary" data-action="add-event">Add event</button></div>
  ${c.fundsSource === "entered" && c.unallocated < 0 ? `<div class="banner warn">Your event budgets add up to ${formatMoney(-c.unallocated)} more than your total money.</div>` : ""}
  ${!state.events.length ? `<div class="card"><h2>No events yet</h2><p class="muted" style="margin:8px 0 16px">Add an event with its budget and you'll get a suggested spending split to start from.</p><button class="btn primary" data-action="add-event">Add your first event</button></div>` : ""}
  ${up.length ? `<h2>Upcoming</h2><div class="ev-list">${up.map(card).join("")}</div>` : ""}
  ${past.length ? `<h2>Past</h2><div class="ev-list">${past.map(card).join("")}</div>` : ""}`;
}

function renderEvent(view, id) {
  view = $("#view-event");
  const ev = state.events.find((e) => e.id === id);
  const s = eventSummary(state, ev);
  const xs = state.expenses.filter((x) => x.eventId === ev.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  view.innerHTML = `
  <p class="no-print"><a href="#events" class="small">← All events</a></p>
  <div class="view-head"><div><h1>${esc(ev.name)}</h1><p class="muted">${ev.date ? formatDate(ev.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) : "No date set"} · ${esc(EVENT_TYPES[ev.type])}${ev.attendees ? ` · ${ev.attendees} people expected` : ""}</p>${ev.notes ? `<p class="small" style="margin-top:6px">${esc(ev.notes)}</p>` : ""}</div>
    <div class="row"><button class="btn ghost" data-edit-event="${esc(ev.id)}">Edit event</button><button class="btn primary" data-action="add-expense" data-event="${esc(ev.id)}">Add expense</button></div></div>
  <div class="card">
    <div class="stat-row">
      <div class="kpi"><b class="num">${formatMoney(s.budget)}</b><span>Budget</span></div>
      <div class="kpi"><b class="num">${formatMoney(s.spent)}</b><span>Spent</span></div>
      <div class="kpi"><b class="num">${formatMoney(s.pending)}</b><span>Pending</span></div>
      <div class="kpi"><b class="num" style="${s.remaining < 0 ? "color:var(--bad)" : ""}">${formatMoney(s.remaining)}</b><span>${s.remaining < 0 ? "Over budget" : "Left"}</span></div>
    </div>
    <div style="margin-top:14px">${eventBar(s)}</div>
    <p class="small muted" style="margin-top:8px">${s.budget ? `${pct(s.pct)} of the budget used, counting pending purchases.` : "This event has no budget yet. Edit the event to add one."}</p>
  </div>
  <div class="grid-2">
    <div class="stack">
      <div class="card" id="planner"></div>
      <div class="card">
        <div class="card-head"><h2>Expenses for this event</h2><span class="small muted">${plural(xs.length, "expense")}</span></div>
        ${xs.length ? `<ul class="tx">${xs.map(txRow).join("")}</ul>` : `<p class="muted">No expenses yet. <button class="btn link" data-action="add-expense" data-event="${esc(ev.id)}">Add one</button> or <button class="btn link" data-action="scan">scan a receipt</button>.</p>`}
      </div>
    </div>
    <div class="card" id="afford-ev"></div>
  </div>`;
  mountPlanner($("#planner", view), ev);
  mountAfford($("#afford-ev", view), { eventId: ev.id });
}

function mountPlanner(el, ev) {
  let upd = () => ({ total: 0, bad: false });
  const draw = (draftPlan, { suggested = false } = {}) => {
    const editing = !!draftPlan;
    const plan = draftPlan || ev.plan;
    if (!plan) {
      el.innerHTML = `<div class="card-head"><h2>Spending plan</h2></div>
        <p class="muted">Decide how much of the ${formatMoney(ev.budgetCents)} goes to food, supplies, printing and so on. Start from a suggestion based on ${ev.attendees ? `${ev.attendees} people and` : "the"} event type, then adjust it to fit your plans.</p>
        <div class="row" style="margin-top:14px"><button class="btn primary sm" data-p="suggest" ${ev.budgetCents ? "" : "disabled"}>Suggest a split</button><button class="btn ghost sm" data-p="blank" ${ev.budgetCents ? "" : "disabled"}>Start from zero</button></div>
        ${ev.budgetCents ? "" : `<p class="small" style="margin-top:10px">Add a budget to this event first.</p>`}`;
      return;
    }
    const pb = planBreakdown(state, { ...ev, plan });
    const rows = pb.rows.filter((r) => editing || r.planned || r.spent || r.pending);
    const plannedTotal = editing ? null : pb.plannedTotal;
    el.innerHTML = `<div class="card-head"><h2>Spending plan</h2>${editing ? "" : `<button class="btn ghost sm" data-p="edit">Edit plan</button>`}</div>
      ${suggested ? `<p class="banner" style="margin-bottom:12px"><span class="grow"><strong>Suggested starting point, not a rule.</strong> Based on ${ev.attendees ? `${ev.attendees} people (about ${formatMoney(suggestPlan(ev.budgetCents, ev.attendees, ev.type).foodPerPerson)} of food each)` : "no headcount"}, a ${esc(EVENT_TYPES[ev.type].toLowerCase())}, and about 10% kept unassigned as a cushion. Change any amount, then save.</span></p>` : ""}
      <table class="plan-table"><thead><tr><th scope="col">Category</th><th scope="col" class="n">Planned</th><th scope="col" class="n">Used</th><th scope="col" class="n hide-sm">Left</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><th scope="row" style="font-weight:500;text-align:left">${esc(r.category)}</th>
        <td class="n">${editing ? `<div class="money-input"><input name="p:${esc(r.category)}" inputmode="decimal" value="${r.planned ? centsToInput(r.planned) : ""}" aria-label="Planned for ${esc(r.category)}" placeholder="0"></div>` : formatMoney(r.planned)}</td>
        <td class="n">${formatMoney(r.spent + r.pending)}</td>
        <td class="n hide-sm ${r.over ? "over" : ""}">${r.over ? `${formatMoney(-r.remaining)} over` : formatMoney(r.remaining)}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Total planned</td><td class="n" data-total>${editing ? "" : formatMoney(plannedTotal)}</td><td class="n">${formatMoney(sum(rows, (r) => r.spent + r.pending))}</td><td class="hide-sm"></td></tr></tfoot></table>
      <p class="small" data-buffer style="margin-top:10px"></p>
      ${editing ? `<p class="err" data-perr hidden></p><div class="row" style="margin-top:12px"><button class="btn primary sm" data-p="save">Save plan</button><button class="btn ghost sm" data-p="suggest">Reset to suggestion</button><button class="btn ghost sm" data-p="cancel">Cancel</button>${ev.plan ? `<button class="btn danger sm" data-p="clear" style="margin-left:auto">Remove plan</button>` : ""}</div>` : ""}`;
    upd = () => {
      let total = plannedTotal, bad = false;
      if (editing) {
        total = 0;
        for (const i of $$("input[name^='p:']", el)) {
          const v = i.value.trim() ? toCents(i.value) : 0;
          const ok = !Number.isNaN(v) && v >= 0;
          i.setAttribute("aria-invalid", ok ? "false" : "true");
          if (ok) total += v; else bad = true;
        }
        $("[data-total]", el).textContent = formatMoney(total);
      }
      const buf = ev.budgetCents - total;
      $("[data-buffer]", el).innerHTML = buf >= 0
        ? `<strong>${formatMoney(buf)}</strong> of the ${formatMoney(ev.budgetCents)} budget isn't assigned to a category. That's your cushion for surprises.`
        : `<span style="color:var(--bad)"><strong>The plan is ${formatMoney(-buf)} more than the budget.</strong> Lower some amounts or raise the event's budget.</span>`;
      return { total, bad };
    };
    upd();
    el.oninput = editing ? upd : null;
  };
  el.onclick = async (e) => {
      const p = e.target.closest("[data-p]")?.dataset.p;
      if (!p) return;
      if (p === "suggest") draw(suggestPlan(ev.budgetCents, ev.attendees, ev.type).plan, { suggested: true });
      if (p === "blank") draw({});
      if (p === "edit") draw({ ...ev.plan });
      if (p === "cancel") draw(null);
      if (p === "clear") {
        if (await confirmDialog({ title: "Remove spending plan?", text: "Your expenses stay. Only the planned amounts are removed.", yes: "Remove plan", danger: true })) { ev.plan = null; commit(); toast("Plan removed."); }
      }
      if (p === "save") {
        const { bad } = upd();
        const perr = $("[data-perr]", el);
        if (bad) { perr.textContent = "Fix the highlighted amounts (numbers only, no negatives)."; perr.hidden = false; $("[aria-invalid=true]", el).focus(); return; }
        const plan2 = {};
        for (const i of $$("input[name^='p:']", el)) { const v = i.value.trim() ? toCents(i.value) : 0; if (v > 0) plan2[i.name.slice(2)] = v; }
        ev.plan = Object.keys(plan2).length ? plan2 : null;
        commit();
        toast("Spending plan saved.");
      }
  };
  draw(null);
}

function openEventDialog(ev) {
  const editing = !!ev;
  const e = ev || { name: "", date: "", budgetCents: state.settings.defaultEventCents ?? "", attendees: "", type: "meeting", notes: "" };
  openDialog({
    title: editing ? "Edit event" : "Add an event",
    body: `
      <div class="field"><label for="f-evname">Event name</label><input id="f-evname" name="evname" maxlength="80" value="${esc(e.name)}" required autofocus aria-describedby="e-evname" placeholder="e.g. Resume Workshop"><p class="err" id="e-evname" hidden></p></div>
      <div class="form-grid">
        <div class="field"><label for="f-evdate">Date <span class="hint">optional</span></label><input id="f-evdate" name="evdate" type="date" value="${esc(e.date)}" aria-describedby="e-evdate"><p class="err" id="e-evdate" hidden></p></div>
        ${moneyField("budget", "Budget", { value: e.budgetCents === "" || e.budgetCents === null ? "" : centsToInput(e.budgetCents), required: true })}
        <div class="field"><label for="f-people">Expected attendance <span class="hint">optional</span></label><input id="f-people" name="people" inputmode="numeric" value="${esc(e.attendees || "")}" aria-describedby="e-people"><p class="err" id="e-people" hidden></p></div>
        <div class="field"><label for="f-type">Type of event</label><select id="f-type" name="type">${Object.entries(EVENT_TYPES).map(([k, v]) => `<option value="${k}" ${k === e.type ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></div>
      </div>
      <div class="field"><label for="f-evnotes">Notes <span class="hint">optional</span></label><textarea id="f-evnotes" name="notes" maxlength="400">${esc(e.notes)}</textarea></div>`,
    foot: `${editing ? '<button type="button" class="btn danger left" data-del>Delete event</button>' : ""}<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">${editing ? "Save changes" : "Add event"}</button>`,
    onOpen: (f, close) => {
      const del = $("[data-del]", f);
      if (del) del.onclick = () => { close(); deleteEvent(ev); };
    },
    onSubmit: (f, close) => {
      const name = f.evname.value.trim();
      const budget = toCents(f.budget.value);
      const people = f.people.value.trim() === "" ? 0 : Number(f.people.value);
      let ok = setErr(f, "evname", name ? "" : "Give the event a name.");
      ok = setErr(f, "budget", f.budget.value.trim() === "" ? "Enter a budget. Use 0 if it has none yet." : Number.isNaN(budget) ? "Enter an amount like 300 or 300.00." : budget < 0 ? "A budget can't be negative." : "") && ok;
      ok = setErr(f, "people", Number.isInteger(people) && people >= 0 && people <= 100000 ? "" : "Enter a whole number, like 25.") && ok;
      ok = setErr(f, "evdate", !f.evdate.value || isISODate(f.evdate.value) ? "" : "Enter a valid date.") && ok;
      if (!ok) { $("[aria-invalid=true]", f)?.focus(); return; }
      const data = { name, date: f.evdate.value, budgetCents: budget, attendees: people, type: f.type.value, notes: f.notes.value.trim() };
      if (editing) {
        const budgetChanged = ev.plan && (ev.budgetCents !== budget);
        Object.assign(ev, data);
        commit(); close();
        toast(budgetChanged ? "Event saved. The budget changed, so check that the spending plan still fits." : "Event saved.");
      } else {
        const id = uid("ev_");
        state.events.push({ id, ...data, plan: null });
        if (state.mode === "empty") state.mode = "own";
        commit({ render: false }); close();
        location.hash = "#event/" + id;
        render();
        toast(`${name} added. Next, set up its spending plan.`);
      }
    },
  });
}

async function deleteEvent(ev) {
  const n = state.expenses.filter((x) => x.eventId === ev.id).length;
  const ok = await confirmDialog({ title: `Delete ${ev.name}?`, text: n ? `Its ${plural(n, "expense")} will be kept and moved to general money (no event).` : "This event has no expenses.", yes: "Delete event", danger: true });
  if (!ok) return;
  const snapshot = JSON.stringify(state);
  state.events = state.events.filter((e) => e.id !== ev.id);
  state.expenses.forEach((x) => { if (x.eventId === ev.id) x.eventId = ""; });
  commit({ render: false });
  location.hash = "#events";
  render();
  toast(`${ev.name} deleted.`, { undo: () => { state = normalize(JSON.parse(snapshot)); commit(); toast("Event restored."); } });
}

/* ---------------- expenses ---------------- */

const filters = { q: "", ev: "all", cat: "all", status: "all" };

function renderExpenses(view) {
  view.innerHTML = `
  <div class="view-head"><div><h1 id="h-expenses">Expenses</h1></div>
    <div class="row"><button class="btn ghost" data-action="scan">Scan receipt</button><button class="btn primary" data-action="add-expense">Add expense</button></div></div>
  <div class="card">
    <form class="filters" role="search" aria-label="Filter expenses" onsubmit="return false">
      <div class="field search"><label for="fq">Search</label><input id="fq" name="q" type="search" placeholder="Store, description or amount" value="${esc(filters.q)}"></div>
      <div class="field"><label for="fev">Event</label><select id="fev" name="ev"><option value="all">All events</option>${state.events.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join("")}<option value="">General (no event)</option></select></div>
      <div class="field"><label for="fcat">Category</label><select id="fcat" name="cat"><option value="all">All categories</option>${CATEGORIES.map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>
      <div class="field"><label for="fst">Status</label><select id="fst" name="status"><option value="all">Paid and pending</option><option value="paid">Paid</option><option value="pending">Pending</option></select></div>
    </form>
    <div class="totals-line" style="margin:16px 0 4px" aria-live="polite" id="xTotals"></div>
    <ul class="tx" id="xList"></ul>
  </div>`;
  const f = $(".filters", view);
  f.ev.value = filters.ev; f.cat.value = filters.cat; f.status.value = filters.status;
  const draw = () => {
    Object.assign(filters, { q: f.q.value, ev: f.ev.value, cat: f.cat.value, status: f.status.value });
    const q = filters.q.trim().toLowerCase();
    const list = [...state.expenses].sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.createdAt - a.createdAt).filter((x) =>
      (filters.ev === "all" || x.eventId === filters.ev) && (filters.cat === "all" || x.category === filters.cat) && (filters.status === "all" || x.status === filters.status) &&
      (!q || [x.vendor, x.note, x.category, evName(x.eventId), centsToInput(x.amountCents), formatMoney(x.amountCents)].join(" ").toLowerCase().includes(q)));
    const paid = sum(list.filter((x) => x.status === "paid"), (x) => x.amountCents), pend = sum(list.filter((x) => x.status === "pending"), (x) => x.amountCents);
    $("#xTotals").innerHTML = `<span><b>${plural(list.length, "expense")}</b></span><span>Paid <b class="num">${formatMoney(paid)}</b></span>${pend ? `<span>Pending <b class="num">${formatMoney(pend)}</b></span>` : ""}`;
    $("#xList").innerHTML = list.length ? list.map(txRow).join("") : `<li style="padding:16px 0" class="muted">${state.expenses.length ? "No expenses match these filters." : `No expenses yet. <button class="btn link" data-action="add-expense">Add one</button> or <button class="btn link" data-action="scan">scan a receipt</button>.`}</li>`;
  };
  f.addEventListener("input", draw);
  draw();
}

function openExpenseDialog({ expense, draft = {}, scan } = {}) {
  const editing = !!expense;
  const x = expense || { date: todayISO(), vendor: "", amountCents: null, category: "Other", eventId: "", note: "", status: "paid", source: "manual", ...draft };
  const tag = (field) => {
    if (!scan) return "";
    const ok = scan.found[field];
    return ok ? `<span class="found">Read from receipt</span>` : `<span class="check">Check this</span>`;
  };
  let dupConfirmed = false;
  const scanIntro = scan ? `
    <div class="scan-preview"><img src="${scan.previewUrl}" alt="Your receipt"><div class="stack" style="gap:6px">
      <strong>Check the details before saving.</strong>
      <span class="small">${scan.lineCount === 0 ? "No text could be read from this photo. Fill in the details yourself, or try again with a sharper, well-lit photo." :
        `${scan.lowConfidence ? "The photo was hard to read, so double-check every field. " : ""}${scan.totalHow === "labeled" ? "Total found on the receipt." : scan.totalHow === "largest" ? "No line labeled TOTAL was found, so the largest amount was used. Make sure it's right." : "No total was found. Enter the amount yourself."}`}</span>
      <span class="tiny muted">Nothing is saved until you press Save.</span></div></div>` : "";
  openDialog({
    title: editing ? "Edit expense" : scan ? "Review scanned receipt" : "Add expense",
    body: `${scanIntro}
      <div class="form-grid">
        <div class="field"><label for="f-amount">Amount ${tag("total")}</label><div class="money-input"><input id="f-amount" name="amount" inputmode="decimal" autocomplete="off" value="${x.amountCents ? centsToInput(x.amountCents) : ""}" required ${scan ? "" : "autofocus"} aria-describedby="e-amount"></div><p class="err" id="e-amount" hidden></p></div>
        <div class="field"><label for="f-date">Date ${tag("date")}</label><input id="f-date" name="date" type="date" value="${esc(x.date || (scan ? "" : todayISO()))}" required aria-describedby="e-date"><p class="err" id="e-date" hidden></p></div>
        <div class="field wide"><label for="f-vendor">Store or vendor ${tag("vendor")}</label><input id="f-vendor" name="vendor" maxlength="80" value="${esc(x.vendor)}" placeholder="e.g. Campus Market"></div>
        <div class="field"><label for="f-cat">Category ${scan ? `<span class="check">Guessed</span>` : ""}</label><select id="f-cat" name="cat">${CATEGORIES.map((c) => `<option ${c === x.category ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>
        <div class="field"><label for="f-ev">Event ${scan && x.eventId ? `<span class="check">Guessed</span>` : ""}</label><select id="f-ev" name="ev">${state.events.map((e) => `<option value="${esc(e.id)}" ${e.id === x.eventId ? "selected" : ""}>${esc(e.name)}</option>`).join("")}<option value="" ${x.eventId ? "" : "selected"}>General (no event)</option></select></div>
        <fieldset class="field wide" style="border:0;padding:0;margin:0"><legend>Status</legend>
          <div class="seg" style="margin-top:6px"><label><input type="radio" name="status" value="paid" ${x.status !== "pending" ? "checked" : ""}><span>Paid</span></label><label><input type="radio" name="status" value="pending" ${x.status === "pending" ? "checked" : ""}><span>Pending</span></label></div>
          <span class="hint" style="margin-top:4px">Pending means ordered or promised but not paid yet. It still counts against the budget.</span></fieldset>
        <div class="field wide"><label for="f-note">Description <span class="hint">optional</span></label><input id="f-note" name="note" maxlength="200" value="${esc(x.note)}" placeholder="e.g. 8 pizzas for the panel"></div>
      </div>
      <div class="dup" data-dup hidden role="alert"></div>`,
    foot: `${editing ? '<button type="button" class="btn danger left" data-del>Delete</button>' : ""}<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary" data-save>${editing ? "Save changes" : "Save expense"}</button>`,
    onOpen: (f, close) => {
      const del = $("[data-del]", f);
      if (del) del.onclick = () => { close(); deleteExpense(expense); };
      f.addEventListener("input", () => { if (dupConfirmed) return; $("[data-dup]", f).hidden = true; $("[data-save]", f).textContent = editing ? "Save changes" : "Save expense"; });
      if (scan) (scan.found.total ? f.vendor : f.amount).focus();
    },
    onSubmit: (f, close) => {
      const amt = toCents(f.amount.value);
      let ok = setErr(f, "amount", !f.amount.value.trim() ? "Enter the amount." : Number.isNaN(amt) ? "Enter an amount like 12.99." : amt <= 0 ? "The amount must be more than $0." : amt > 1e9 ? "That amount is too large." : "");
      ok = setErr(f, "date", isISODate(f.date.value) ? "" : "Pick the date of the purchase.") && ok;
      if (!ok) { $("[aria-invalid=true]", f)?.focus(); return; }
      const data = { date: f.date.value, vendor: f.vendor.value.trim(), amountCents: amt, category: f.cat.value, eventId: f.ev.value, note: f.note.value.trim(), status: f.status.value };
      const dup = findDuplicate(state, data, editing ? expense.id : null);
      if (dup && !dupConfirmed) {
        const box = $("[data-dup]", f);
        box.innerHTML = `<strong>This might be a duplicate.</strong> You already have ${formatMoney(dup.amountCents)} at ${esc(dup.vendor || "an unknown store")} on ${formatDate(dup.date)}${dup.eventId ? ` for ${esc(evName(dup.eventId))}` : ""}. Press <strong>Save anyway</strong> if this is a separate purchase.`;
        box.hidden = false; dupConfirmed = true;
        $("[data-save]", f).textContent = "Save anyway";
        box.scrollIntoView({ block: "nearest" });
        return;
      }
      if (editing) Object.assign(expense, data);
      else state.expenses.push({ id: uid("x_"), ...data, source: scan || x.source === "receipt" ? "receipt" : "manual", createdAt: Date.now() });
      if (state.mode === "empty") state.mode = "own";
      commit(); close();
      if (scan) URL.revokeObjectURL(scan.previewUrl);
      const s = data.eventId ? eventSummary(state, state.events.find((e) => e.id === data.eventId)) : null;
      toast(`${editing ? "Saved" : "Added"} ${formatMoney(amt)}${data.eventId ? ` to ${evName(data.eventId)}. ${s.remaining >= 0 ? `${formatMoney(s.remaining)} left.` : `Now ${formatMoney(-s.remaining)} over budget.`}` : " to general club money."}`);
    },
  });
}

function deleteExpense(x) {
  const idx = state.expenses.indexOf(x);
  state.expenses.splice(idx, 1);
  commit();
  toast(`Deleted ${formatMoney(x.amountCents)} at ${x.vendor || "unknown store"}.`, { undo: () => { state.expenses.splice(Math.min(idx, state.expenses.length), 0, x); commit(); toast("Expense restored."); } });
}

/* ---------------- receipt scanning ---------------- */

let tessLoading = null;
function loadTesseract() {
  if (globalThis.Tesseract) return Promise.resolve();
  if (!tessLoading) tessLoading = new Promise((res, rej) => {
    const s = Object.assign(document.createElement("script"), { src: "vendor/tesseract.min.js", onload: res, onerror: () => { tessLoading = null; rej(new Error("engine_missing")); } });
    document.head.append(s);
  });
  return tessLoading;
}

function openScan() {
  let cancelled = false;
  const { form, close, d } = openDialog({
    title: "Scan a receipt",
    body: `
      <div data-step="pick" class="stack" style="gap:14px">
        <div class="scan-choices">
          <label class="choice" data-drop><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg><strong>Take a photo</strong><span class="tiny muted">Uses your camera on phones</span><input type="file" accept="image/*" capture="environment" class="sr-only" name="cam"></label>
          <label class="choice" data-drop><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg><strong>Choose an image</strong><span class="tiny muted">JPG or PNG, or drop it here</span><input type="file" accept="image/*" class="sr-only" name="pick"></label>
        </div>
        <p class="small">No receipt handy? <button type="button" class="btn link" data-sample>Try a sample receipt</button></p>
        <p class="privacy small">${ICON.lock}<span>Text recognition runs on this device. Your photo isn't uploaded or saved, only the details you approve. The first scan downloads the reading engine (about 7 MB) from this site.</span></p>
        <p class="tiny muted">Tips: lay the receipt flat, fill the frame, and use good light. Handwritten or faded receipts may not read well.</p>
      </div>
      <div data-step="work" class="stack" hidden style="gap:12px">
        <div class="scan-preview"><img alt="Your receipt" data-prev><div class="stack" style="gap:8px"><strong data-status role="status">Preparing the photo…</strong><div class="progress" role="progressbar" aria-label="Reading receipt" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><span class="tiny muted">This usually takes 5 to 20 seconds.</span></div></div>
      </div>
      <div data-step="fail" class="stack" hidden style="gap:12px" role="alert">
        <p data-fail></p>
        <div class="row"><button type="button" class="btn sm" data-retry>Try another photo</button><button type="button" class="btn sm ghost" data-manual>Enter it by hand</button></div>
      </div>`,
    foot: `<button type="button" class="btn ghost" data-close>Cancel</button>`,
  });
  d.addEventListener("close", () => { cancelled = true; });
  const step = (n) => $$("[data-step]", form).forEach((s) => (s.hidden = s.dataset.step !== n));
  const status = $("[data-status]", form), bar = $(".progress", form);
  const setP = (p, text) => { $("i", bar).style.width = Math.round(p * 100) + "%"; bar.setAttribute("aria-valuenow", Math.round(p * 100)); if (text) status.textContent = text; };
  const fail = (msg) => { $("[data-fail]", form).innerHTML = msg; step("fail"); };

  const run = async (input, previewUrl) => {
    step("work");
    $("[data-prev]", form).src = previewUrl;
    setP(0.05, "Loading the receipt reader…");
    try {
      await loadTesseract();
      const { scanReceipt } = await import("./receipt.js");
      const r = await scanReceipt(input, {
        events: state.events,
        onProgress: (m) => {
          if (m.status === "recognizing text") setP(0.3 + m.progress * 0.7, "Reading the text…");
          else if (/load|initializ/.test(m.status)) setP(0.05 + (m.progress || 0) * 0.25, "Loading the receipt reader…");
        },
      });
      if (cancelled) return;
      setP(1, "Done");
      close();
      openExpenseDialog({ draft: { vendor: r.vendor, date: r.date, amountCents: r.amountCents, category: r.category, eventId: r.eventId, note: r.note, status: "paid", source: "receipt" }, scan: { previewUrl, found: r.found, totalHow: r.totalHow, lowConfidence: r.lowConfidence, lineCount: r.lineCount } });
    } catch (e) {
      if (cancelled) return;
      const m = e && e.message;
      fail(m === "not_image" ? "That file isn't an image. Use a JPG or PNG photo of the receipt. PDFs aren't supported."
        : m === "decode" ? "This image couldn't be opened. Some iPhone photos (HEIC) don't open in every browser. Try the Take a photo button, or save the photo as JPG."
        : "The receipt reader couldn't start. Check your internet connection for the first scan, then try again. You can also enter the expense by hand.");
    }
  };
  const onFile = (file) => {
    if (!file) return;
    if (!/^image\//.test(file.type || "")) { fail("That file isn't an image. Use a JPG or PNG photo of the receipt. PDFs aren't supported."); return; }
    if (file.size > 25e6) { fail("That photo is very large (over 25 MB). Try a smaller photo."); return; }
    run(file, URL.createObjectURL(file));
  };
  for (const i of $$("input[type=file]", form)) i.addEventListener("change", () => { onFile(i.files[0]); i.value = ""; });
  for (const z of $$("[data-drop]", form)) {
    z.addEventListener("dragover", (e) => { e.preventDefault(); z.classList.add("drag"); });
    z.addEventListener("dragleave", () => z.classList.remove("drag"));
    z.addEventListener("drop", (e) => { e.preventDefault(); z.classList.remove("drag"); onFile(e.dataTransfer.files[0]); });
  }
  $("[data-sample]", form).onclick = async () => {
    const { drawSampleReceipt } = await import("./receipt.js");
    const c = drawSampleReceipt(todayISO());
    run(c, c.toDataURL("image/png"));
  };
  $("[data-retry]", form).onclick = () => step("pick");
  $("[data-manual]", form).onclick = () => { close(); openExpenseDialog(); };
}

/* ---------------- reports ---------------- */

let includeLedger = false;
function renderReports(view) {
  const report = buildReport(state, { includeLedger });
  const c = clubSummary(state);
  view.innerHTML = `
  <div class="view-head"><div><h1 id="h-reports">Reports</h1><p class="muted">Share a status update with your group, or export everything for a spreadsheet.</p></div></div>
  <div class="grid-2">
    <div class="card print-area">
      <div class="card-head no-print"><h2>Budget report</h2>
        <label class="row small" style="gap:8px;cursor:pointer"><input type="checkbox" id="incLedger" ${includeLedger ? "checked" : ""} style="width:20px;min-height:20px"> Include every expense</label></div>
      <pre class="report-box" id="reportText" tabindex="0" aria-label="Budget report text">${esc(report)}</pre>
      <div class="row no-print" style="margin-top:14px">
        <button class="btn" data-r="copy">Copy report</button>
        ${navigator.share ? '<button class="btn ghost" data-r="share">Share…</button>' : ""}
        <button class="btn ghost" data-r="print">Print or save as PDF</button>
      </div>
    </div>
    <div class="stack no-print">
      <div class="card"><div class="card-head"><h2>Spreadsheet export</h2></div>
        <p class="small muted">Every expense as a CSV file that opens in Excel or Google Sheets: date, store, amount, paid or pending, category, event, description.</p>
        <div class="row" style="margin-top:12px"><button class="btn" data-r="csv" ${state.expenses.length ? "" : "disabled"}>Download CSV</button></div></div>
      <div class="card"><div class="card-head"><h2>Hand it off or switch devices</h2></div>
        <p class="small muted">Download a backup file and send it to whoever takes over, or open it on your other device. They open this site, choose Restore a backup, and get every event, plan and expense.</p>
        <div class="row" style="margin-top:12px"><button class="btn ghost" data-action="backup">Download backup</button></div></div>
      <div class="card"><div class="card-head"><h2>Spending by category</h2></div>${categoryBars(c)}</div>
    </div>
  </div>`;
  $("#incLedger").onchange = (e) => { includeLedger = e.target.checked; renderReports(view); $("#incLedger").focus(); };
  view.onclick = async (e) => {
    const r = e.target.closest("[data-r]")?.dataset.r;
    if (!r) return;
    const text = buildReport(state, { includeLedger });
    if (r === "copy") toast((await copyText(text)) ? "Report copied. Paste it into an email, GroupMe or Slack." : "Couldn't copy automatically. Select the report text and copy it.", { tone: undefined });
    if (r === "share") { try { await navigator.share({ title: `${state.settings.clubName} budget report`, text }); } catch {} }
    if (r === "print") window.print();
    if (r === "csv") { download(`club-expenses-${fileSlug()}-${todayISO()}.csv`, "﻿" + buildCSV(state), "text/csv;charset=utf-8"); toast("CSV downloaded."); }
  };
}


/* ---------------- plans ---------------- */

const PLAN_FREE = ["One budget on this device", "Event budgets and spending plans", "Receipt scanning", "Can we afford it? checks", "Reports, PDF and CSV", "Backup and restore"];
const PLAN_PRO = ["Everything in Free", "One shared live budget for your whole group or family", "Use it on all your devices", "Receipt photos saved with each expense", "Past years kept, with comparisons", "Spending requests the budget owner approves"];
function plansHTML() {
  const li = (xs) => xs.map((x) => `<li>${esc(x)}</li>`).join("");
  return `<div class="plans">
    <div class="plan"><h3>Free</h3><p class="price">$0 <span class="muted small">forever</span></p><ul>${li(PLAN_FREE)}</ul></div>
    <div class="plan pro"><h3>Pro <span class="pill brand">Coming soon</span></h3><p class="price">$4 <span class="muted small">per month, or $36 a year</span></p><ul>${li(PLAN_PRO)}</ul>
      <p class="small muted">Pro isn't available yet. Everything in Free works today, with no sign-up.</p></div>
  </div>`;
}
function openPlans() {
  openDialog({ title: "Plans", wide: true, body: plansHTML(), foot: `<button type="button" class="btn primary" data-close>Got it</button>` });
}

/* ---------------- global wiring ---------------- */

document.addEventListener("click", (e) => {
  const goto = e.target.closest("[data-goto]");
  if (goto) { location.hash = "#event/" + encodeURIComponent(goto.dataset.goto); return; }
  const ex = e.target.closest("[data-edit-expense]");
  if (ex) { const x = state.expenses.find((y) => y.id === ex.dataset.editExpense); if (x) openExpenseDialog({ expense: x }); return; }
  const ee = e.target.closest("[data-edit-event]");
  if (ee) { const ev = state.events.find((y) => y.id === ee.dataset.editEvent); if (ev) openEventDialog(ev); return; }
  const a = e.target.closest("[data-action]");
  if (!a) return;
  const act = a.dataset.action;
  if (a.tagName === "A") e.preventDefault();
  if (act === "scan") openScan();
  else if (act === "add-expense") openExpenseDialog({ draft: a.dataset.event ? { eventId: a.dataset.event } : {} });
  else if (act === "add-event") openEventDialog();
  else if (act === "setup") openSetup();
  else if (act === "details") openSetup();
  else if (act === "load-example") loadExample();
  else if (act === "start-own") startOwn();
  else if (act === "restore") $("#restoreInput").click();
  else if (act === "backup") downloadBackup();
  else if (act === "plans") openPlans();
  else if (act === "dismiss-backup") { backupNudgeDismissed = true; renderBanners(); }
});
$("#clubChip").addEventListener("click", openSettings);
$("#restoreInput").addEventListener("change", (e) => { restoreFromFile(e.target.files[0]); e.target.value = ""; });
window.addEventListener("hashchange", () => { if (location.hash === "#scan") { history.replaceState(null, "", "#overview"); openScan(); return; } render(); });
window.addEventListener("storage", (e) => {
  if (e.key !== STORAGE_KEY) return;
  state = loadState(storage).state;
  render();
  toast("Updated with changes made in another tab.");
});

/* ---------------- boot ---------------- */

const loaded = loadState(storage);
state = loaded.state;
if (loaded.source === "error") {
  // Keep the unreadable data aside so the next save can't destroy it.
  try { storage.setItem(STORAGE_KEY + ".unreadable-" + Date.now(), storage.getItem(STORAGE_KEY)); } catch {}
}
if (loaded.source === "v1") {
  const r = saveState(storage, state);
  saveError = !r.ok;
}
render();
if (loaded.source === "v1") toast("Your saved data was upgraded to the new version. Nothing was lost.", { ms: 9000 });
if (loaded.source === "error") toast("Saved data couldn't be read, so the app started fresh. If you have a backup file, restore it from Settings.", { tone: "bad", ms: 12000 });
