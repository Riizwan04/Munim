-- 0009: suppliers. A party is now a customer ("you'll get") or a supplier ("you'll give").
-- Supplier entries: purchase (goods received, you owe more) and payment_out (money paid, you owe less). Returns, discounts and charges work as before.
-- Existing parties become customers; nothing else changes.

create type party_kind as enum ('customer', 'supplier');
alter table parties add column if not exists kind party_kind not null default 'customer';
create index if not exists parties_kind_idx on parties (business_id, kind);

-- New entry types. (They are only used inside functions below, which read them when called, so this can run in one go.)
alter type entry_type add value if not exists 'purchase';
alter type entry_type add value if not exists 'payment_out';

-- The entry writer now checks that the entry type belongs to the party's side.
create or replace function _write_entry(p jsonb, p_group uuid, p_version int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  b uuid := (p->>'business_id')::uuid;
  e uuid; l jsonb; computed bigint; sum_lines bigint := 0; amt bigint := (p->>'amount')::bigint;
  t text := p->>'type';
  k party_kind;
begin
  if not is_member(b) then raise exception 'not a member of this business'; end if;
  select kind into k from parties where id = (p->>'party_id')::uuid and business_id = b;
  if k is null then raise exception 'party does not belong to this business'; end if;
  if k = 'customer' and t in ('purchase', 'payment_out') then raise exception '% is only for suppliers', t; end if;
  if k = 'supplier' and t in ('sale', 'payment') then raise exception '% is only for customers', t; end if;
  if p->>'site_id' is not null and not exists (
      select 1 from sites where id = (p->>'site_id')::uuid and business_id = b and party_id = (p->>'party_id')::uuid) then
    raise exception 'site does not belong to this party'; end if;

  for l in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    if not exists (select 1 from materials where id = (l->>'material_id')::uuid and business_id = b) then
      raise exception 'material does not belong to this business'; end if;
    if not ((l->>'unit') = any (select unnest(units) from materials where id = (l->>'material_id')::uuid)) then
      raise exception 'unit % not allowed for this material', l->>'unit'; end if;
    computed := round(((l->>'quantity')::numeric * (l->>'rate')::numeric * (10000 + coalesce((l->>'gst_bp')::int, 0))) / 10000000);
    if computed <> (l->>'line_total')::bigint then
      raise exception 'line total mismatch: expected %, got %', computed, l->>'line_total'; end if;
    sum_lines := sum_lines + computed;
  end loop;

  if t in ('sale', 'return', 'purchase') then
    if jsonb_array_length(coalesce(p->'lines', '[]'::jsonb)) = 0 then raise exception '% needs at least one line', t; end if;
    if sum_lines <> amt then raise exception 'entry total mismatch: expected %, got %', sum_lines, amt; end if;
  elsif jsonb_array_length(coalesce(p->'lines', '[]'::jsonb)) > 0 then
    raise exception '% entries cannot have lines', t;
  end if;
  if t in ('payment', 'payment_out') and p->>'payment_mode' is null then raise exception 'payment needs a mode'; end if;

  insert into entries (business_id, entry_group, version, party_id, site_id, type, entry_date, amount,
                       payment_mode, source, transcript, status, created_by, client_id)
  values (b, p_group, p_version, (p->>'party_id')::uuid, nullif(p->>'site_id','')::uuid, t::entry_type,
          coalesce((p->>'entry_date')::date, current_date), amt,
          nullif(p->>'payment_mode','')::payment_mode, coalesce(p->>'source','manual'), p->>'transcript',
          'active', auth.uid(), nullif(p->>'client_id','')::uuid)
  returning id into e;

  for l in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    insert into entry_lines (business_id, entry_id, material_id, quantity, unit, rate, gst_bp, line_total)
    values (b, e, (l->>'material_id')::uuid, (l->>'quantity')::bigint, l->>'unit', (l->>'rate')::bigint,
            (l->>'gst_bp')::int, (l->>'line_total')::bigint);
  end loop;
  return e;
end $$;

-- Customer statement links are for customers only (same function as before, plus one check).
create or replace function create_statement_link(p_party_id uuid, p_days integer default 30, p_pin_required boolean default true)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  party parties; token text; l statement_links;
begin
  select * into party from parties where id = p_party_id;
  if not found or not is_member(party.business_id) then raise exception 'party not found'; end if;
  if party.kind <> 'customer' then raise exception 'statement links are for customers only'; end if;
  if p_days < 1 or p_days > 365 then raise exception 'days must be between 1 and 365'; end if;
  token := translate(encode(gen_random_bytes(24), 'base64'), '+/=', '-_');      -- 32 URL-safe characters
  insert into statement_links (business_id, party_id, token_hash, pin_required, expires_at)
  values (party.business_id, party.id, encode(digest(token, 'sha256'), 'hex'), p_pin_required, now() + make_interval(days => p_days))
  returning * into l;
  return jsonb_build_object('id', l.id, 'token', token, 'expires_at', l.expires_at, 'pin_required', l.pin_required);
end $$;
revoke all on function create_statement_link(uuid, integer, boolean) from public, anon;
grant execute on function create_statement_link(uuid, integer, boolean) to authenticated;
