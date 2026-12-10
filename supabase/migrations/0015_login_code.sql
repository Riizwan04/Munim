-- Login security: a code sent to the owner's email is required to read or write any shop data.
-- A password alone is not enough once this is switched on (from the app: Settings → Login code → Turn on).
-- The switch is OFF by default and can only be turned on by a person who is logged in WITH a code, so nobody is locked out.

create table if not exists security_settings (
  id                 boolean primary key default true check (id),
  require_email_code boolean not null default false,
  code_valid_days    int     not null default 30
);
insert into security_settings (id) values (true) on conflict do nothing;
alter table security_settings enable row level security;   -- no policies: only the functions below touch it

-- Did THIS session start with an emailed code (the login token's "amr" list), recently enough?
create or replace function has_fresh_code() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a, security_settings s
    where a ->> 'method' in ('otp', 'magiclink')
      and (a ->> 'timestamp')::numeric > extract(epoch from now() - make_interval(days => s.code_valid_days))
  );
$$;

create or replace function code_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (not s.require_email_code) or has_fresh_code() from security_settings s limit 1), true);
$$;

-- Every policy uses these two, so this one change protects every table.
create or replace function is_member(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select code_ok() and exists (select 1 from business_members m where m.business_id = b and m.user_id = auth.uid());
$$;
create or replace function is_owner(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select code_ok() and exists (select 1 from business_members m where m.business_id = b and m.user_id = auth.uid() and m.role = 'owner');
$$;

-- What the app needs to know (callable even without a code, so the app can sign out a password-only session).
create or replace function security_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('required', coalesce((select require_email_code from security_settings limit 1), false), 'codeOk', has_fresh_code());
$$;

create or replace function set_require_email_code(p boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from business_members where user_id = auth.uid() and role = 'owner') then
    raise exception 'only an owner can change this';
  end if;
  if p and not has_fresh_code() then raise exception 'log in with an email code first'; end if;
  update security_settings set require_email_code = p where id;
end $$;

grant execute on function security_status() to authenticated;
grant execute on function set_require_email_code(boolean) to authenticated;
