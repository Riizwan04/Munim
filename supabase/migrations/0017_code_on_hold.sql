-- Login code ON HOLD: the app asks for a code only when this flag is on.
-- The flag no longer turns itself on. To switch the code back on later, run:
--   update public.security_settings set require_email_code = true;
update public.security_settings set require_email_code = false;

-- The login screen asks this before a person is logged in, so it must work without a session.
create or replace function public.login_code_required() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select require_email_code from public.security_settings limit 1), false)
$$;
grant execute on function public.login_code_required() to anon, authenticated;
