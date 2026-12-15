// Run with: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/store.js";
import * as R from "../js/receipt.js";

const TODAY = "2027-03-01";
const mk = (over = {}) => S.normalize({
  mode: "own",
  settings: { clubName: "Test Club", term: "Spring", fundsCents: 100000, defaultEventCents: 30000 },
  events: [
    { id: "a", name: "Workshop", date: "2027-02-01", budgetCents: 30000, type: "workshop" },
    { id: "b", name: "Social Night", date: "2027-03-10", budgetCents: 30000, type: "social", attendees: 25 },
  ],
  expenses: [
    { id: "x1", date: "2027-01-30", vendor: "Print Shop", amountCents: 2550, category: "Printing & promotion", eventId: "a" },
    { id: "x2", date: "2027-02-01", vendor: "Pizza", amountCents: 28000, category: "Food & drinks", eventId: "a" },
    { id: "x3", date: "2027-03-05", vendor: "Party Store", amountCents: 4000, category: "Decorations", eventId: "b", status: "pending" },
    { id: "x4", date: "2027-02-10", vendor: "Bookstore", amountCents: 1000, category: "Supplies", eventId: "" },
  ],
  ...over,
});

test("toCents parses money safely", () => {
  assert.equal(S.toCents("12.5"), 1250);
  assert.equal(S.toCents("$1,234.56"), 123456);
  assert.equal(S.toCents("0.1"), 10);
  assert.equal(S.toCents(".99"), 99);
  assert.equal(S.toCents("19.999"), NaN);
  assert.equal(S.toCents("abc"), NaN);
  assert.equal(S.toCents(""), NaN);
  assert.equal(S.toCents(0.1 + 0.2), 30);
});

test("formatMoney", () => {
  assert.equal(S.formatMoney(123456), "$1,234.56");
  assert.equal(S.formatMoney(-505), "-$5.05");
  assert.equal(S.formatMoney(0), "$0.00");
});

test("event summary counts paid and pending", () => {
  const st = mk();
  const a = S.eventSummary(st, st.events[0], TODAY);
  assert.equal(a.spent, 30550); assert.equal(a.remaining, -550); assert.equal(a.status, "over");
  const b = S.eventSummary(st, st.events[1], TODAY);
  assert.equal(b.pending, 4000); assert.equal(b.remaining, 26000); assert.equal(b.status, "ok"); assert.equal(b.upcoming, true);
});

test("club summary math is consistent", () => {
  const c = S.clubSummary(mk(), TODAY);
  assert.equal(c.funds, 100000);
  assert.equal(c.allocated, 60000);
  assert.equal(c.unallocated, 40000);
  assert.equal(c.spent, 30550 + 1000);
  assert.equal(c.pending, 4000);
  assert.equal(c.available, 100000 - 31550 - 4000);
  assert.equal(c.reservedForEvents, 26000); // event a is over (counts 0), b has 26000 left
  assert.equal(c.free, c.available - 26000);
  assert.equal(c.generalCommitted, 1000);
});

test("funds fall back to event budgets when not entered, and say so", () => {
  const st = mk(); st.settings.fundsCents = null;
  const c = S.clubSummary(st, TODAY);
  assert.equal(c.funds, 60000); assert.equal(c.fundsSource, "events");
});

test("zero-dollar event budget doesn't divide by zero", () => {
  const st = mk(); st.events[1].budgetCents = 0;
  const b = S.eventSummary(st, st.events[1], TODAY);
  assert.equal(b.status, "over"); assert.equal(b.pct, Infinity);
  st.expenses = st.expenses.filter((x) => x.eventId !== "b");
  assert.equal(S.eventSummary(st, st.events[1], TODAY).status, "unbudgeted");
});

test("affordability uses remaining after paid AND pending", () => {
  const st = mk();
  const r = S.checkAffordability(st, { eventId: "b", qty: 40, unitCents: 250 }, TODAY);
  assert.equal(r.cost, 10000); assert.equal(r.pool, 26000); assert.equal(r.after, 16000); assert.equal(r.fits, true);
  const r2 = S.checkAffordability(st, { eventId: "b", qty: 200, unitCents: 250 }, TODAY);
  assert.equal(r2.fits, false); assert.equal(r2.after, -24000); assert.equal(r2.maxQty, 104);
  const r3 = S.checkAffordability(st, { eventId: "a", qty: 1, unitCents: 100 }, TODAY);
  assert.equal(r3.fits, false); assert.equal(r3.maxQty, 0);
  assert.equal(S.checkAffordability(st, { eventId: "b", qty: 0, unitCents: 100 }).ok, false);
});

test("affordability for general purchases uses unassigned money minus general spending", () => {
  const r = S.checkAffordability(mk(), { eventId: "", qty: 1, unitCents: 5000 }, TODAY);
  assert.equal(r.pool, 40000 - 1000); assert.equal(r.fits, true);
});

test("affordability checks the category plan too", () => {
  const st = mk(); st.events[1].plan = { "Decorations": 5000, "Food & drinks": 20000 };
  const r = S.checkAffordability(st, { eventId: "b", qty: 1, unitCents: 2000, category: "Decorations" }, TODAY);
  assert.equal(r.cat.remaining, 1000); assert.equal(r.cat.fits, false); assert.equal(r.fits, true);
});

test("suggestPlan always adds up to the budget minus buffer", () => {
  for (const type of Object.keys(S.EVENT_TYPES)) for (const b of [0, 5000, 30000, 35500, 123400]) for (const p of [0, 1, 25, 300]) {
    const { plan, buffer } = S.suggestPlan(b, p, type);
    const total = S.sum(Object.values(plan)) + buffer;
    assert.equal(total, Math.floor(b / 100) * 100, `type ${type} budget ${b} people ${p}`);
    assert.ok(Object.values(plan).every((v) => v > 0));
  }
  const s = S.suggestPlan(30000, 25, "social");
  assert.equal(s.plan["Food & drinks"], 25000 > 0 ? Math.min(25 * 10, Math.round(270 * 0.7)) * 100 : 0);
});

test("plan breakdown and buffer", () => {
  const st = mk(); st.events[0].plan = { "Food & drinks": 25000, "Printing & promotion": 2000 };
  const pb = S.planBreakdown(st, st.events[0]);
  assert.equal(pb.plannedTotal, 27000); assert.equal(pb.buffer, 3000);
  const food = pb.rows.find((r) => r.category === "Food & drinks");
  assert.equal(food.over, true); assert.equal(food.remaining, -3000);
});

test("duplicate detection", () => {
  const st = mk();
  assert.ok(S.findDuplicate(st, { vendor: "pizza", amountCents: 28000, date: "2027-02-01" }));
  assert.equal(S.findDuplicate(st, { vendor: "pizza", amountCents: 28000, date: "2027-02-01" }, "x2"), null);
  assert.equal(S.findDuplicate(st, { vendor: "pizza", amountCents: 28001, date: "2027-02-01" }), null);
});

test("insights are only built from recorded data", () => {
  const ins = S.buildInsights(mk(), TODAY);
  assert.ok(ins[0].level === "bad" && /Workshop is over budget by \$5\.50/.test(ins[0].text));
  assert.ok(ins.some((i) => /Social Night is in 9 days/.test(i.text)));
  assert.ok(ins.some((i) => /pending/.test(i.text)));
  assert.deepEqual(S.buildInsights(S.blankState(), TODAY), []);
});

test("report and CSV", () => {
  const st = mk(); st.expenses[0].vendor = "=HYPERLINK(\"x\")";
  const rep = S.buildReport(st, { includeLedger: true, today: TODAY });
  assert.match(rep, /Total money: \$1,000\.00/);
  assert.match(rep, /Workshop .*\$305\.50 of \$300\.00, over by \$5\.50/);
  assert.match(rep, /ALL EXPENSES/);
  const csv = S.buildCSV(st);
  assert.match(csv, /"'=HYPERLINK/);
  assert.match(csv, /,280\.00,/);
  assert.equal(csv.split("\r\n").length, 5);
});

test("normalize rejects bad data and keeps ids unique", () => {
  const s = S.normalize({ events: [{ id: "a", budgetCents: -5 }, { id: "a", budgetCents: "abc" }], expenses: [{ amountCents: 1.4, eventId: "zzz", category: "Nope" }] });
  assert.notEqual(s.events[0].id, s.events[1].id);
  assert.equal(s.events[0].budgetCents, 0);
  assert.equal(s.expenses[0].eventId, ""); assert.equal(s.expenses[0].category, "Other"); assert.equal(s.expenses[0].amountCents, 1);
});

test("v1 data migrates without losing money or plans", () => {
  const v1 = { example: false, settings: { clubName: "Old", semester: "Fall", perEvent: 300, totalBudget: 0 },
    events: [{ id: "e", name: "Ev", date: "2027-01-01", budget: 300, people: 10, type: "panel", plan: { "Food & drinks": 150, "Printing & marketing": 20, "Other": 30 } }],
    expenses: [{ id: "1", date: "2027-01-01", vendor: "V", amount: 19.99, category: "Printing & marketing", eventId: "e", ai: true }] };
  const s = S.migrateV1(v1);
  assert.equal(s.settings.term, "Fall"); assert.equal(s.settings.fundsCents, null); assert.equal(s.settings.defaultEventCents, 30000);
  assert.equal(s.expenses[0].amountCents, 1999); assert.equal(s.expenses[0].category, "Printing & promotion"); assert.equal(s.expenses[0].source, "receipt");
  assert.deepEqual(s.events[0].plan, { "Food & drinks": 15000, "Printing & promotion": 2000 });
  const store = new Map([[S.LEGACY_KEY, JSON.stringify(v1)]]);
  const fake = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(S.loadState(fake).source, "v1");
});

test("backup round trip", () => {
  const st = mk();
  const back = S.parseBackup(S.exportBackup(st));
  assert.equal(back.ok, true); assert.equal(back.summary.expenses, 4);
  assert.deepEqual(back.state.expenses, st.expenses);
  assert.equal(S.parseBackup("not json").ok, false);
  assert.equal(S.parseBackup('{"hello":1}').ok, false);
});

test("saveState reports storage failures instead of hiding them", () => {
  const r = S.saveState({ setItem: () => { throw new Error("QuotaExceeded"); } }, S.blankState());
  assert.equal(r.ok, false);
});

test("example data is labeled and internally consistent", () => {
  const ex = S.exampleState(TODAY);
  assert.equal(ex.mode, "example"); assert.match(ex.settings.clubName, /^Example/);
  const c = S.clubSummary(ex, TODAY);
  assert.equal(c.funds, 130000); assert.ok(c.upcoming.length >= 2);
});

/* ---------- receipt parsing ---------- */

test("parses a clean receipt", () => {
  const txt = "CAMPUS PIZZA CO.\nSample receipt\n03/10/2027 6:42 PM\n4 Large cheese pizza 59.96\n2 Soda 2 liter 4.98\nSubtotal 64.94\nSales tax 6% 3.90\nTOTAL 68.84\nThank you!";
  const r = R.parseReceiptText(txt, { events: [{ id: "c", name: "Coding Night", date: "2027-03-11" }] });
  assert.equal(r.vendor, "Campus Pizza Co."); assert.equal(r.date, "2027-03-10"); assert.equal(r.amountCents, 6884);
  assert.equal(r.totalHow, "labeled"); assert.equal(r.category, "Food & drinks"); assert.equal(r.eventId, "c");
  assert.match(r.note, /Large cheese pizza/);
});

test("ignores subtotal, tax and change when finding the total", () => {
  const txt = "TARGET\n12/01/2026\nPAPER PLATES 4.99\nSUBTOTAL 24.99\nTAX 1.50\nTOTAL $26.49\nCASH 40.00\nCHANGE 13.51";
  const r = R.parseReceiptText(txt);
  assert.equal(r.amountCents, 2649); assert.equal(r.vendor, "Target"); assert.equal(r.date, "2026-12-01");
});

test("handles OCR quirks: comma decimals, spaced TOTAL, month names", () => {
  assert.equal(R.findTotal(["T O T A L 12,34"]).cents, 1234);
  assert.equal(R.findDate("Date: Mar 5, 2027"), "2027-03-05");
  assert.equal(R.findDate("05 March 2027"), "2027-03-05");
  assert.equal(R.findDate("13/02/2027"), "2027-02-13");
  assert.equal(R.findDate("99/99/2027"), "");
  assert.deepEqual(R.amountsIn("Total $1,234.56"), [123456]);
});

test("falls back gracefully on unreadable text", () => {
  const r = R.parseReceiptText("~~ ## ..\n");
  assert.equal(r.amountCents, 0); assert.equal(r.vendor, ""); assert.equal(r.date, ""); assert.equal(r.totalHow, "none");
  const g = R.parseReceiptText("SHOP\nitem 3.00\nitem 5.00");
  assert.equal(g.totalHow, "largest"); assert.equal(g.amountCents, 500);
});

test("group type is kept and defaults to club; new event types get full plans", async () => {
  const { normalize, suggestPlan, sum } = await import("../js/store.js");
  assert.equal(normalize({ settings: { clubName: "A" } }).settings.groupType, "club");
  assert.equal(normalize({ settings: { clubName: "A", groupType: "family" } }).settings.groupType, "family");
  assert.equal(normalize({ settings: { clubName: "A", groupType: "bogus" } }).settings.groupType, "club");
  for (const t of ["trip", "wedding", "holiday"]) for (const b of [5000, 30000, 1234500]) {
    const r = suggestPlan(b, 40, t);
    assert.equal(sum(Object.values(r.plan)) + r.buffer, Math.floor(b / 100) * 100, t + b);
  }
});

test("backups made under the old Club Money Copilot name still restore", () => {
  const st = S.exampleState("2027-03-01");
  const old = JSON.stringify({ app: "Club Money Copilot", schema: 2, data: st });
  const r = S.parseBackup(old);
  assert.equal(r.ok, true);
  assert.equal(r.state.expenses.length, st.expenses.length);
  assert.equal(JSON.parse(S.exportBackup(st)).app, "Money Copilot");
});
