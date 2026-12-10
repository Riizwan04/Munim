-- Login code for everyone, always. No on/off switch in the app.
-- Enforcement turns itself on the first time someone proves a code login works,
-- so a wrong e-mail set-up can never lock the owner out.

create or replace function public.has_fresh_code() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce((
    select bool_or(
      (a->>'method') in ('otp','magiclink','email','email/signup','recovery','email_change','invite')
      and to_timestamp((a->>'timestamp')::bigint) > now() - make_interval(days => (select code_valid_days from public.security_settings limit 1))
    )
    from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) a
  ), false)
$$;

create or replace function public.enable_code_login() returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if public.has_fresh_code() then
    update public.security_settings set require_email_code = true;
  end if;
  return jsonb_build_object('required', (select require_email_code from public.security_settings limit 1), 'codeOk', public.code_ok());
end $$;

drop function if exists public.set_require_email_code(boolean);
grant execute on function public.enable_code_login() to authenticated;
