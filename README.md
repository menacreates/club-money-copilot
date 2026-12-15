# Club Money Copilot

A free budget tracker for anyone planning events: clubs, sports teams, nonprofits, small businesses, families, or just you. Plan each event's budget, record expenses by typing them in or scanning a receipt, check whether a purchase fits before you make it, and share a clear report.

**Live site:** https://menacreates.github.io/club-money-copilot/

## What it does
- **Overview:** money left for the term, what's spent, what's pending, what's still set aside for upcoming events and what's free to use, plus a "needs attention" list.
- **Events and spending plans:** give each event a budget and expected attendance. Get a suggested split by category (a starting point you can edit), then track planned vs. used per category.
- **Expenses:** add, edit and delete (with undo). Mark purchases as paid or pending. Search and filter. Possible duplicates are flagged before saving.
- **Receipt scanning:** take a photo or choose an image. Text recognition ([Tesseract.js](https://github.com/naptha/tesseract.js), Apache 2.0) runs in the browser and fills in the store, date, total and a guessed category. Nothing is saved until you review it.
- **Can we afford it?** Enter quantity and price to see if it fits the event's remaining budget (after paid and pending spending), its category plan and the club overall.
- **Reports:** copy a budget report, print or save it as PDF, or download every expense as CSV.
- **Backup and restore:** download a backup file to keep a copy, move devices, or hand everything to whoever takes over.

## Privacy
There is no account and no server. Data is saved in your browser's local storage on your device only. Receipt photos are processed on your device and are not uploaded or stored. Fonts and the text-recognition engine are served from this site, so no third-party requests are made. Because data lives in one browser, clearing browsing data erases it: download a backup regularly.

## Development
Plain HTML, CSS and JavaScript modules, no build step.

```
python3 -m http.server 8000   # then open http://localhost:8000
npm test                      # unit tests for the money math and receipt parsing (Node 18+)
```

- `js/store.js`: data model, migration, and every calculation (money is stored as whole cents)
- `js/receipt.js`: receipt text parsing and in-browser scanning
- `js/app.js`: user interface
- `css/app.css`: styles (light and dark)

Built by Mena Ali using AI tools.
