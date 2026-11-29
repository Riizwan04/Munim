# Munim v2 — plan (Phase 1 built, see docs/PHASE1.md)

**Decisions so far:** desktop = Khatabook web layout (sidebar · list · detail), phone = bottom tabs · Suppliers = purchases + payments made (no statement links or notifications) · evolve the current app in phases · voice = hybrid (free rules first, Sarvam for speech and the harder questions) · Marathi is the backup language.

Goal: a Khatabook-style ledger app for a building-material shop (customers AND suppliers), with a voice agent that answers anything about the shop's own books, opens any screen, and prepares entries, customers and suppliers. Saving and sending are always a manual tap.

## 1. What the app contains

| Keep / build | Notes |
|---|---|
| **Customers** | "You'll get" side. Sales, payments received, returns, discounts, charges. Statement link, reminders, notifications (already built). |
| **Suppliers** (new) | "You'll give" side. Purchases (items, qty, rate), payments made. Same ledger, opposite direction. No statement links. |
| **Items** | Item list with units (bag / butti / mtr…). Used by sales and purchases. |
| **Reports** | You'll give / You'll get, by item, by customer / supplier, period filters, PDF / share. |
| **Add old entries** | "+" sheet: Camera, Photos, PDF, Sheet; opening balances (already built, extended to suppliers). |
| **Voice agent** | See §3. |
| **Settings** | Profile, assistant name + language, language, dark mode, help (already built). |
| **Not included** | Expenses, Cashbook, Staff, Bills / Invoices / Challan / Quotation (as in Khatabook's "to be discontinued" group). |

Home shows two totals like Khatabook: **You'll give** (suppliers) and **You'll get** (customers), tabs Customers | Suppliers, search, filter, sort, "Add customer / supplier", "Bulk upload".

## 2. Layout

- **Phone:** bottom tabs (Customers · Suppliers · Items · Reports), a floating mic on every screen.
- **Desktop browser:** the Khatabook web layout: left sidebar, list in the middle, the selected customer's / supplier's ledger on the right. (Decision needed: this replaces the phone-shaped frame we show on a laptop today.)
- One codebase (Expo / React Native web), responsive.

## 3. Voice agent

### Pipeline
```
mic (tap) → audio → [Sarvam speech-to-text] → text + detected language
          → [brain: rules first, Sarvam LLM for the rest] → a PLAN (tool + arguments)
          → [tools run ON THE PHONE on the owner's own data] → result
          → reply text in the same language → [Sarvam text-to-speech] → audio
```
- **Language = language of the question.** English in → English out; Hindi in → Hindi out; Marathi in → Marathi out (Marathi is the backup). Detected from the speech-to-text result, passed to the brain and to text-to-speech.
- Sarvam keys live only as Supabase secrets behind three signed-in-only functions (`voice-stt`, `voice-brain`, `voice-tts`). Nothing secret on the phone.
- Fallback when Sarvam is unreachable or the credit is finished: the free phone speech engine and the rule router we already have.

### What the agent can do (all through tools, nothing free-form)
| Kind | Examples | Rule |
|---|---|---|
| **Answer** (read-only) | "How much do we owe the brick supplier XYZ?", "Santosh's last payment?", "total outstanding", rates, dates, totals, balances | Numbers are computed by code in the tools; the model only words the answer. |
| **Open** | "Open Santosh's entries", "open brick supplier XYZ", "reports", "items" | Navigates; may answer first ("₹42,000. Opening it."). |
| **Prepare** | "Santosh took 10 cement bags at 400", "paid XYZ 5000 by UPI", "new customer Rahul 98…", "new supplier …" | Shows a filled card or form and **waits**. Nothing is saved until the owner taps Save. |
| **Send** | "Send Santosh a reminder", "send statement" | Prepares the message; WhatsApp opens only on the owner's tap. |
| **Never by voice** | cancel, delete, edit past entries, change settings | Voice may open the screen only. |

- Tools are the same read-only ones already written (`find_party`, `party_overview`, `list_entries`, `totals`, `rank_parties`, `item_report`, `rate_history`, `list_items`), extended with a supplier kind and a few "open" and "prepare" actions.
- **Brain**: a rule router for the common commands (instant, free), and the Sarvam LLM for everything else. The LLM returns a small JSON plan which the app validates against a fixed list of tools before running anything (this works even if the model has no native tool-calling).
- Data stays on the phone: only the question, short tool results and the reply text go to Sarvam. Audio is not stored by us.

### Cost and limits (estimates from Sarvam's published prices; to verify in a trial)
- Speech-to-text ₹30 per hour of audio; text-to-speech ₹15 (v2) or ₹30 (v3) per 10,000 characters; chat model about ₹4 in / ₹16 out per million tokens.
- One short exchange (5 s question, ~120-character spoken reply, small model call): roughly **₹0.2–0.8**, mostly text-to-speech. At 50 exchanges a day that is about ₹300–1,200 a month. Shorter spoken replies and caching common phrases reduce it.
- A monthly cap per business is stored in the database; the agent says so and falls back to the free voice when it is reached.

## 4. Data model changes (migration 0009)
- `parties.kind` = `customer` | `supplier`.
- Entry types per kind: customer → sale, payment received, return, discount, charge; supplier → purchase, payment made, return, discount, charge. Balance sign follows the kind. `save_entry` checks the type against the party's kind.
- Reports and the voice tools get a `kind` filter. Existing parties become customers. Nothing is lost.
- Items: unchanged (purchases use the same items; supplier rates are stored per line like customer rates).

## 5. Reused from today
Ledger maths (ledger-core), outbox / offline, customer statement links and push notifications, import (photo typing, CSV, opening balances), assistant tools and tests, settings, theming, English names, language setting.

## 6. Phases
1. **Foundation:** suppliers (migration 0009, core types, tests) and the Khatabook-style home (tabs, totals, search / sort / filter, bulk upload).
2. **Layout:** responsive shell (phone tabs, desktop sidebar + panes).
3. **Voice v2:** Sarvam functions + the new pipeline; language follows the question; open / answer / prepare for customers and suppliers.
4. **Polish and real-use fixes:** from your father's actual sentences.
5. **Later:** hands-free "assistant name" listening in a real Android app (on-device recognition).

## 7. Risks and things to verify before building phase 3
- Sarvam billing for an Indian account (UPI / card) and the free credit; **a trial key to test Hindi / Marathi / Indian-English accuracy on real shop sentences**, and its latency on mobile data.
- Whether the Sarvam chat models support native tool calling (not confirmed in the docs I found); the JSON-plan approach does not depend on it.
- Browser microphone recording on iPhone Safari is stricter than Android Chrome.
- Supplier names and item names heard in Hindi are written in English letters (existing rule).
