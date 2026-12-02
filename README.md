# Club Money Copilot

A free budget tool for student clubs. Snap a photo of a receipt, AI reads the store, date and total, and a live dashboard shows how much of each event's budget is left.

**Live site:** https://menacreates.github.io/club-money-copilot/

## Features
- **AI receipt reading:** upload a receipt photo and an AI text-recognition model fills in the store, date, total, category and event. It runs entirely in the browser, so receipts are never uploaded anywhere.
- **Budget dashboard:** the semester budget is split into events, and each fills up as money is spent. Events at 90% or more of their budget are flagged.
- **Event budget planner:** enter how many people are coming and the type of event, and it suggests how to split the budget across food, printing, gifts, decorations, supplies and a cushion, then tracks planned vs. spent for each category.
- **Can we afford it?** A quick what-if check, like "40 pizza slices for Coding Night".
- **Smart insights and treasurer report:** spending patterns and a ready-to-share report for club officers.
- **Private by design:** each visitor's budget is saved only in their own browser. Export the ledger to CSV any time.

## How it works
Plain HTML, CSS and JavaScript with no server. Receipt reading uses [Tesseract.js](https://github.com/naptha/tesseract.js) (an LSTM neural network for text recognition, Apache 2.0 license), with custom logic that finds the store, date, total and items in the recognized text.

Built by Mena Ali using AI tools.
