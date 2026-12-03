-- Items created from a page photo could be saved with a capital unit ("Bag"), but entries are checked against the lower-case unit ("bag"):
-- "unit bag not allowed for this material". This makes every item's units lower-case. Safe to run more than once; changes nothing else.
update materials
   set units = (select array_agg(distinct lower(trim(u))) from unnest(units) as u)
 where exists (select 1 from unnest(units) as u where u <> lower(trim(u)));

-- Check: this should list nothing.
select id, name, units from materials where exists (select 1 from unnest(units) as u where u <> lower(trim(u)));
