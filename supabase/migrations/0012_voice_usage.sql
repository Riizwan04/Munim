-- 0012: a daily counter for the Sarvam voice function, so one person cannot use up the credit by accident.
-- Only the function itself (service role) can touch it; the app cannot.
create table if not exists voice_usage (
  user_id uuid not null,
  day     date not null,
  calls   integer not null default 0,
  primary key (user_id, day)
);
alter table voice_usage enable row level security;   -- no policies: nobody but the service role can read or write

create or replace function voice_use(p_user uuid, p_day date) returns integer
language sql security definer set search_path = public as $$
  insert into voice_usage (user_id, day, calls) values (p_user, p_day, 1)
  on conflict (user_id, day) do update set calls = voice_usage.calls + 1
  returning calls;
$$;
revoke all on function voice_use(uuid, date) from public, anon, authenticated;
grant execute on function voice_use(uuid, date) to service_role;
