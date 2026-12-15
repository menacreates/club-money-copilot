// Receipt scanning. Text recognition runs entirely in the browser with Tesseract.js (an LSTM neural network),
// loaded from this site's own /vendor folder. Images are never uploaded anywhere.
// parseReceiptText() is pure so it can be unit-tested in Node.

import { CATEGORIES } from "./store.js";

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, "0");

function validDate(y, m, d) {
  const t = new Date(`${y}-${pad(m)}-${pad(d)}T12:00:00`);
  return y >= 2000 && y <= 2100 && t.getMonth() + 1 === +m && t.getDate() === +d ? `${y}-${pad(m)}-${pad(d)}` : "";
}

export function findDate(text) {
  let m;
  const t = text.replace(/[Oo](?=\d)/g, "0");
  if ((m = t.match(/\b(20\d{2})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/))) { const v = validDate(+m[1], +m[2], +m[3]); if (v) return v; }
  const re = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/g;
  while ((m = re.exec(t))) {
    let y = +m[3]; if (y < 100) y += 2000;
    const v = validDate(y, +m[1], +m[2]) || validDate(y, +m[2], +m[1]); // US first, then day-first
    if (v) return v;
  }
  if ((m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(20\d{2})\b/i))) {
    const v = validDate(+m[3], MONTHS[m[1].toLowerCase()], +m[2]); if (v) return v;
  }
  if ((m = t.match(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?,?\s+(20\d{2})\b/i))) {
    const v = validDate(+m[3], MONTHS[m[2].toLowerCase()], +m[1]); if (v) return v;
  }
  return "";
}

/** Money amounts on a line, in cents. Handles "$1,234.56", "12,34" (OCR comma) and "12 . 34". */
export function amountsIn(line) {
  const norm = line.replace(/(\d)\s*[,.]\s*(\d{2})(?!\d)/g, "$1.$2").replace(/(\d),(\d{3})/g, "$1$2");
  return [...norm.matchAll(/(?:^|[^\d.])\$?\s?(\d{1,6}\.\d{2})(?!\d)/g)].map((x) => Math.round(parseFloat(x[1]) * 100));
}

const NOT_TOTAL = /(sub\s*-?\s*total|subtot|tax|tip|gratuity|change|cash\s*tend|tendered|savings|discount|you\s*saved|points|balance\s*forward)/i;

export function findTotal(lines) {
  const lastAmount = (i) => { const a = amountsIn(lines[i]); if (a.length) return a[a.length - 1]; const b = amountsIn(lines[i + 1] || ""); return b.length ? b[0] : 0; };
  const pick = (re) => { for (let i = lines.length - 1; i >= 0; i--) if (re.test(lines[i]) && !NOT_TOTAL.test(lines[i])) { const v = lastAmount(i); if (v) return v; } return 0; };
  const strong = pick(/\b(grand\s*total|total\s*due|amount\s*due|balance\s*due|total\s*amount|amount\s*paid)\b/i);
  if (strong) return { cents: strong, how: "labeled" };
  const total = pick(/\bt\s?o\s?t\s?a\s?l\b/i);
  if (total) return { cents: total, how: "labeled" };
  // Fallback: the largest amount on the receipt, marked as a guess.
  const all = lines.flatMap((l) => (NOT_TOTAL.test(l) ? [] : amountsIn(l)));
  return all.length ? { cents: Math.max(...all), how: "largest" } : { cents: 0, how: "none" };
}

const SKIP_VENDOR = /(receipt|sample|order\b|invoice|tel|phone|www\.|http|thank|cashier|server|store\s*#|date|time|visa|mastercard|amex|debit|credit|paid|change|welcome|guest|table|check\s*#|^\W*$)/i;
export function findVendor(lines) {
  for (const l of lines.slice(0, 6)) {
    const t = l.replace(/[^A-Za-z0-9&'.\- ]/g, " ").replace(/\s+/g, " ").trim();
    if (t.length >= 3 && /[A-Za-z]{3}/.test(t) && !SKIP_VENDOR.test(t) && !/\d{3,}/.test(t) && !amountsIn(l).length) {
      const titled = t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
      return titled.replace(/\bCo\b\.?/g, "Co.").replace(/\bLlc\b/g, "LLC").replace(/\bInc\b\.?/g, "Inc.").slice(0, 60);
    }
  }
  return "";
}

const CAT_WORDS = [
  ["Food & drinks", /pizza|food|snack|chip|cookie|soda|drink|water|coffee|tea\b|juice|market|grocer|deli|cafe|restaurant|burger|taco|sandwich|donut|bagel|catering|chicken|fries|bakery|candy/i],
  ["Printing & promotion", /print|copies|copy\b|flyer|poster|sticker|signage|fedex\s*office|staples\s*print|vistaprint/i],
  ["Speaker & gifts", /gift|flower|bouquet|mug|award|trophy|plaque|thank\s*you\s*card/i],
  ["Decorations", /balloon|banner|party|decor|streamer|tablecloth|table\s*cover|confetti/i],
  ["Supplies", /office|staple|paper|marker|pen\b|pens\b|tape|folder|notebook|supply|supplies|battery|cable|plates|cups|napkin|utensil/i],
  ["Venue & equipment", /rental|rent\b|venue|room|projector|speaker\s*rental|av\b|equipment/i],
  ["Transportation", /uber|lyft|taxi|gas\b|fuel|parking|metro|transit|bus\b|shuttle/i],
];
export const guessCategory = (text) => (CAT_WORDS.find(([, re]) => re.test(text)) || ["Other"])[0];

export function itemsSummary(lines) {
  const items = lines
    .filter((l) => amountsIn(l).length && !/(total|tax|visa|change|cash|balance|due|paid|tip|discount|card)/i.test(l))
    .map((l) => l.replace(/\$?\s?\d{1,6}[.,]\s?\d{2}.*$/, "").replace(/^\s*\d+\s*[x×@]?\s*/i, "").replace(/[^A-Za-z0-9 ,&'-]/g, " ").replace(/\s+/g, " ").trim())
    .filter((t) => /[A-Za-z]{3}/.test(t));
  const s = items.slice(0, 3).join(", ");
  return s.length > 80 ? s.slice(0, 77) + "..." : s;
}

/** Turn raw OCR text into a draft expense. Every field may be empty; the UI always asks the user to review. */
export function parseReceiptText(text, { events = [], ocrConfidence = null } = {}) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const vendor = findVendor(lines);
  const date = findDate(text || "");
  const total = findTotal(lines);
  const category = guessCategory(text || "");
  const note = itemsSummary(lines);
  let eventId = "";
  const lower = (text || "").toLowerCase();
  const named = events.find((e) => e.name.toLowerCase().split(/\W+/).filter((w) => w.length > 4).some((w) => lower.includes(w)));
  if (named) eventId = named.id;
  else if (date) {
    const next = [...events].filter((e) => e.date && e.date >= date).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (next) eventId = next.id;
  }
  const found = { vendor: !!vendor, date: !!date, total: total.how === "labeled" };
  const lowConfidence = ocrConfidence !== null && ocrConfidence < 60;
  return { vendor, date, amountCents: total.cents, totalHow: total.how, category: CATEGORIES.includes(category) ? category : "Other", note, eventId, found, lowConfidence, lineCount: lines.length };
}

/* ---------- browser-only scanning ---------- */

let workerPromise = null;
function getWorker(onProgress) {
  const T = globalThis.Tesseract;
  if (!T) return Promise.reject(new Error("engine_missing"));
  if (!workerPromise) {
    const base = new URL("vendor/", document.baseURI).href;
    workerPromise = T.createWorker("eng", 1, {
      workerPath: base + "worker.min.js",
      corePath: base + "core",
      langPath: base + "lang",
      gzip: true,
      logger: (m) => onProgressRef.fn && onProgressRef.fn(m),
    }).catch((e) => { workerPromise = null; throw e; });
  }
  onProgressRef.fn = onProgress;
  return workerPromise;
}
const onProgressRef = { fn: null };

/** Decode, downscale and convert to grayscale for faster, more reliable recognition. */
export async function prepareImage(file) {
  if (file instanceof HTMLCanvasElement) return file;
  if (!/^image\//.test(file.type || "")) throw new Error("not_image");
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch {
    bmp = await new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => rej(new Error("decode")); img.src = URL.createObjectURL(file); });
  }
  const w = bmp.width, h = bmp.height;
  if (!w || !h) throw new Error("decode");
  const scale = Math.min(1, 2000 / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = y; }
  g.putImageData(img, 0, 0);
  return c;
}

export async function scanReceipt(fileOrCanvas, { events, onProgress } = {}) {
  const canvas = await prepareImage(fileOrCanvas);
  const worker = await getWorker(onProgress);
  const { data } = await worker.recognize(canvas);
  return { ...parseReceiptText(data.text, { events, ocrConfidence: data.confidence }), rawText: data.text, confidence: data.confidence };
}

/** A realistic sample receipt drawn on a canvas, so people can try scanning without a real one. */
export function drawSampleReceipt(dateISO) {
  const c = document.createElement("canvas"); c.width = 840; c.height = 1180;
  const g = c.getContext("2d"); g.scale(2, 2);
  g.fillStyle = "#fff"; g.fillRect(0, 0, 420, 590); g.fillStyle = "#111"; g.textAlign = "center";
  const [y, m, d] = dateISO.split("-");
  g.font = "bold 26px monospace"; g.fillText("CAMPUS PIZZA CO.", 210, 56);
  g.font = "16px monospace"; g.fillText("Sample receipt", 210, 84); g.fillText(`${m}/${d}/${y}  6:42 PM`, 210, 108);
  const L = [["4 Large cheese pizza", "59.96"], ["2 Soda 2 liter", "4.98"], ["", ""], ["Subtotal", "64.94"], ["Sales tax 6%", "3.90"]];
  g.textAlign = "left"; let yy = 160;
  L.forEach(([a, b]) => { g.fillText(a, 30, yy); g.textAlign = "right"; g.fillText(b, 390, yy); g.textAlign = "left"; yy += 30; });
  g.fillRect(30, yy - 8, 360, 2); g.font = "bold 22px monospace"; g.fillText("TOTAL", 30, yy + 28); g.textAlign = "right"; g.fillText("68.84", 390, yy + 28);
  g.font = "16px monospace"; g.textAlign = "center"; g.fillText("Thank you!", 210, yy + 90);
  return c;
}
