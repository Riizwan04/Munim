# Phase 1 — suppliers and the new home (built; needs two SQL steps from you)

Run these in Supabase → SQL Editor, in this order:
1. `supabase/migrations/0009_suppliers.sql` — customers and suppliers, purchase / payment-made entries.
2. `supabase/maintenance/wipe_all_data.sql` — **erases all business data** (customers, suppliers, items, entries…) so you start fresh. Login accounts stay; on next login the app asks you to set up your business. Run it again right before real use if you test more.

What is new
- Home like a khata app: You'll give / You'll get, tabs Customers | Suppliers, search, sort, pending filter, Add customer / Add supplier, Bulk upload (CSV: Name, Phone, Opening balance).
- Supplier ledger: Purchase (items, qty, rate) and Payment made; balance = what you owe. No statement links, reminders or notifications for suppliers.
- Reports: a "You'll give (suppliers)" section next to the customer numbers.
- Voice: "how much do we owe XYZ", "which supplier do we owe the most", "paid XYZ 5000 by UPI", "bought 2000 bricks from XYZ at 8", "new supplier …" (prepared, never saved without your tap).
- Old entries import works for suppliers too (goods become purchases, money becomes payments made).
