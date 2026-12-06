-- Live updates (realtime): when a screen is open on two phones, what one saves shows on the other within a moment.
do $$
declare t text;
begin
  foreach t in array array['entries','entry_lines','parties','materials','sites','rickshaw_drivers','rickshaw_trips','rickshaw_payments','truck_trips','staff','staff_attendance','staff_payments','staff_settlements']
  loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = t)
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
