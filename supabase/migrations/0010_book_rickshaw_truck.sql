-- 0010: the Daily Book, rickshaws and the own truck.
--  1. Each customer / supplier can have extra fields of their own (vehicle no., rickshaw name …): their labels live on the party,
--     the values live on each entry (entries.extra, e.g. {"Vehicle no.": "MH 06 1234"}).
--  2. Rickshaw drivers: an account per driver with their trips (date, customer, number of trips, fare) and the payments made to them.
--  3. The own truck: one log of trips (date, plant, cement type, quantity, drop point, customer / shop, optional costs).
-- Nothing existing is changed or removed.

alter table parties add column if not exists extra_labels text[] not null default '{}';
alter table entries add column if not exists extra jsonb not null default '{}'::jsonb;

-- The entry writer now also stores the extra values (everything else is the same as in 0009).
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
                       payment_mode, source, transcript, status, created_by, client_id, extra)
  values (b, p_group, p_version, (p->>'party_id')::uuid, nullif(p->>'site_id','')::uuid, t::entry_type,
          coalesce((p->>'entry_date')::date, current_date), amt,
          nullif(p->>'payment_mode','')::payment_mode, coalesce(p->>'source','manual'), p->>'transcript',
          'active', auth.uid(), nullif(p->>'client_id','')::uuid, coalesce(p->'extra', '{}'::jsonb))
  returning id into e;

  for l in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    insert into entry_lines (business_id, entry_id, material_id, quantity, unit, rate, gst_bp, line_total)
    values (b, e, (l->>'material_id')::uuid, (l->>'quantity')::bigint, l->>'unit', (l->>'rate')::bigint,
            (l->>'gst_bp')::int, (l->>'line_total')::bigint);
  end loop;
  return e;
end $$;

-- ───────── rickshaw drivers ─────────
create table if not exists rickshaw_drivers (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name        text not null,
  phone       text,
  opening_balance bigint not null default 0,          -- paise you already owed him
  created_at  timestamptz not null default now()
);
create index if not exists rickshaw_drivers_biz on rickshaw_drivers (business_id);

-- One row per trip written in the book. Cancelled rows stay (status), so history is never lost.
create table if not exists rickshaw_trips (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  driver_id   uuid not null references rickshaw_drivers(id) on delete cascade,
  trip_date   date not null default current_date,
  party_id    uuid references parties(id) on delete set null,   -- the customer whose material he carried (if in the app)
  customer_name text,                                           -- as written, when the customer is not kept in the app
  trips       integer not null default 1 check (trips > 0),
  fare        bigint not null check (fare >= 0),                -- paise, for all the trips of this row
  entry_id    uuid references entries(id) on delete set null,   -- the transport charge added to the customer, if any
  status      text not null default 'active' check (status in ('active', 'cancelled')),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists rickshaw_trips_driver on rickshaw_trips (driver_id, trip_date);

-- Money paid to a driver (weekly / monthly), with the mode.
create table if not exists rickshaw_payments (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  driver_id   uuid not null references rickshaw_drivers(id) on delete cascade,
  pay_date    date not null default current_date,
  amount      bigint not null check (amount > 0),
  payment_mode payment_mode not null,
  status      text not null default 'active' check (status in ('active', 'cancelled')),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists rickshaw_payments_driver on rickshaw_payments (driver_id, pay_date);

-- ───────── the own truck ─────────
create table if not exists truck_trips (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  trip_date   date not null default current_date,
  plant       text,                       -- the company warehouse / plant it was loaded at
  cement_type text,
  quantity    numeric(12,3) not null default 0 check (quantity >= 0),
  unit        text not null default 'bag',
  drop_point  text,                       -- the location
  drop_to     text,                       -- the customer's name, or the shop's name when it came to the shop
  party_id    uuid references parties(id) on delete set null,
  cost_diesel bigint not null default 0 check (cost_diesel >= 0),   -- paise
  cost_driver bigint not null default 0 check (cost_driver >= 0),
  cost_toll   bigint not null default 0 check (cost_toll >= 0),
  cost_other  bigint not null default 0 check (cost_other >= 0),
  status      text not null default 'active' check (status in ('active', 'cancelled')),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists truck_trips_biz on truck_trips (business_id, trip_date);

alter table rickshaw_drivers  enable row level security;
alter table rickshaw_trips    enable row level security;
alter table rickshaw_payments enable row level security;
alter table truck_trips       enable row level security;
drop policy if exists staff_all on rickshaw_drivers;  create policy staff_all on rickshaw_drivers  for all using (is_member(business_id)) with check (is_member(business_id));
drop policy if exists staff_all on rickshaw_trips;    create policy staff_all on rickshaw_trips    for all using (is_member(business_id)) with check (is_member(business_id));
drop policy if exists staff_all on rickshaw_payments; create policy staff_all on rickshaw_payments for all using (is_member(business_id)) with check (is_member(business_id));
drop policy if exists staff_all on truck_trips;       create policy staff_all on truck_trips       for all using (is_member(business_id)) with check (is_member(business_id));
