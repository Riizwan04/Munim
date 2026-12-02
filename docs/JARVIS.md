# Jarvis — what the voice assistant can do

It opens, answers and PREPARES. Saving, sending and cancelling are always the owner's tap.

**Open anything** (English, Hindi, Marathi, Hinglish): "open suppliers list", "customers", "daily book", "rickshaws", "own truck", "items", "reports", "reminders", "settings", "home"; "open Sunil" (his ledger), "open Sunil statement" (a supplier's page opens instead: suppliers have no statement).

**Prepare, then the owner taps Save**
- Sale / payment / purchase / payment made for a customer or supplier: "paid Brick Co 5000 cash" → a card to check. A site is optional: no site said → blank.
- "add a trip today" → asks "rickshaw trip or the own truck?" → opens that form. While the form is open, one sentence fills it: "from Taloja plant 200 bags Waddi 53 to Sunil at Moira today", "Ganesh rickshaw 2 trips Sunil 300", "paid Ganesh rickshaw 500 cash". Anything not said stays blank.
- "new customer / supplier Rahul 98…" → the add form, prefilled.

**Ask** (read-only, numbers come from code): balances, last payment / purchase / rate, who owes most, totals, items, and now rickshaw drivers ("how much do we owe Ganesh rickshaw this month") and the own truck ("how many bags did the truck carry in November, and the diesel cost").

**Desktop:** the assistant stays open beside the screen and keeps listening after each command, so you can say "open suppliers list", then "add a truck trip today", then the details. **Phone:** it closes after opening something; tap the mic again to continue (the open trip form is remembered).

**Reading the sentence:** built-in rules first (instant, free). With Sarvam on, trip / payment sentences in any language are read by its chat model; its answer is checked by code (`sanitizeFormDraft`) before it can touch a form.
