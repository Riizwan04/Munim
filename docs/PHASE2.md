# Phase 2 — layout and colours

- **Desktop (browser ≥ 900 px):** sidebar (business, Customers, Suppliers, Items, Reports, Reminders, Settings, assistant) · list pane · detail pane. The assistant opens as a docked panel on the right.
- **Phone / narrow window:** unchanged bottom tabs and floating mic. Tablets get a centred column.
- **Colours:** navy sidebar/header, blue actions, green = you'll give/receive-positive, red = due, orange mic. Light and dark. Font: Inter Bold for headings.
- Code: `src/layout.ts` (`useDesktop`), `src/Sidebar.tsx`, `src/PhoneFrame.tsx` (`Column`), shell in `App.tsx`, `PartyList` has a `compact` mode.
- Old browser tests that rely on the erased demo data (Santosh Naik) need new data to run again.
