-- 0013: staff (mostly labourers on a daily wage).
--  staff             a person: name, phone, role, daily wage, the advance he already owes the shop (opening_advance, paise)
--  staff_attendance  days worked (1, 0.5, or a total for the month) with the wage that applied that day
--  staff_payments    money given in between (advance), salary paid, or money returned by him
--  staff_settlements the month-end slip: days, earned, advances taken, the cut taken from the advance, net paid, advance before / after
-- Every row can be cancelled (status) and never deleted. Nothing existing is changed.

create table if not exists staff (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references businesses(id) on delete cascade,
  name            text not null,
  phone           text,
  role            text,
  daily_wage      bigint not null default 0 check (daily_wage >= 0),     -- paise
  opening_advance bigint not null default 0,                             -- paise he already owes us (negative: we owe him)
  status          text not null default 'active' check (status in ('active', 'left')),
  created_at      timestamptz not null default now()
);
create index if not exists staff_biz on staff (business_id);

create table if not exists staff_attendance (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  staff_id    uuid not null references staff(id) on delete cascade,
  work_date   date not null,
  days        numeric(6,2) not null check (days >= 0 and days <= 31),
  wage        bigint not null check (wage >= 0),                         -- daily wage that applied (paise)
  note        text,                                                      -- 'total' for "28 days in this month" entered at once
  status      text not null default 'active' check (status in ('active', 'cancelled')),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists staff_attendance_idx on staff_attendance (staff_id, work_date);

create table if not exists staff_payments (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  staff_id     uuid not null references staff(id) on delete cascade,
  pay_date     date not null default current_date,
  amount       bigint not null check (amount > 0),
  kind         text not null check (kind in ('advance', 'salary', 'returned')),
  payment_mode payment_mode not null,
  status       text not null default 'active' check (status in ('active', 'cancelled')),
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists staff_payments_idx on staff_payments (staff_id, pay_date);

create table if not exists staff_settlements (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references businesses(id) on delete cascade,
  staff_id       uuid not null references staff(id) on delete cascade,
  month          text not null check (month ~ '^\d{4}-\d{2}$'),
  days           numeric(6,2) not null default 0,
  earned         bigint not null default 0,
  advances       bigint not null default 0,
  cut            bigint not null default 0,
  net            bigint not null default 0,
  advance_before bigint not null default 0,
  advance_after  bigint not null default 0,
  payment_id     uuid references staff_payments(id) on delete set null,
  created_by     uuid default auth.uid(),
  created_at     timestamptz not null default now()
);
create index if not exists staff_settlements_idx on staff_settlements (staff_id, month);

alter table staff             enable row level security;
alter table staff_attendance  enable row level security;
alter table staff_payments    enable row level security;
alter table staff_settlements enable row level security;
drop policy if exists staff_all on staff;             create policy staff_all on staff             for all using (is_member(business_id)) with check (is_member(business_id));
drop policy if exists staff_all on staff_attendance;  create policy staff_all on staff_attendance  for all using (is_member(business_id)) with check (is_member(business_id));
drop policy if exists staff_all on staff_payments;    create policy staff_all on staff_payments    for all using (is_member(business_id)) with check (is_member(business_id));
drop policy if exists staff_all on staff_settlements; create policy staff_all on staff_settlements for all using (is_member(business_id)) with check (is_member(business_id));
