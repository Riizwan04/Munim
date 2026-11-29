-- ⚠ ERASES ALL BUSINESS DATA in this Supabase project: businesses, customers, suppliers, items, entries, reminders, links, notifications.
-- Login accounts (Authentication → Users) are NOT touched: after this, signing in shows the "set up your business" screen again.
-- Run it once in Supabase → SQL Editor to start fresh. It cannot be undone.
-- (To also remove the sample/test login accounts, delete them in Authentication → Users.)

truncate table
  push_subscriptions, statement_links, notifications, reminders, audit_log,
  entry_lines, entries, party_rates, material_rates, sites, materials,
  parties, business_members, businesses
restart identity cascade;

-- Check: every count below must be 0.
select 'businesses' as t, count(*) from businesses union all select 'parties', count(*) from parties
union all select 'entries', count(*) from entries union all select 'materials', count(*) from materials;
