# Daily Book, extra fields, Rickshaws, Own truck

- **Daily Book** (sidebar / Reports chip): photo or PDF beside a table; each row picks its customer or supplier, or "Don't save" (cash / Paytm / one-time). One preview, one Save; new names are created on Save. Code: `ledger-core/src/dailyBook.ts`, `src/DailyBook.tsx`.
- **Extra fields** per customer (Customer → Edit details): values live on each entry (`entries.extra`). Owner-only by default; "Show on this customer's statement" prints them on the link, PDF and WhatsApp text (migration 0011).
- **Transport fare** on a Daily Book row → its own Transport / Charge entry right below, extra `{Rickshaw: name}`.
- **Rickshaws**: driver accounts (trips add to what you owe, payments reduce it), week / month / all summaries with the by-customer split; a trip with a customer in the app can add the fare to that customer's account (ticked by default). Code: `ledger-core/src/rickshaw.ts`, `src/Rickshaws.tsx`.
- **Own truck**: one truck, trips with plant, cement type, quantity, drop point, customer or shop, optional costs (diesel, driver, toll, other); log only. Code: `ledger-core/src/truck.ts`, `src/TruckLog.tsx`.
- **Offline**: new rickshaw / truck rows are saved on the phone and uploaded later (`src/offline/rowQueue.ts`). Fixing or cancelling a row needs internet.
- Migrations: 0010 (extra fields, rickshaw and truck tables), 0011 (statement switch).
