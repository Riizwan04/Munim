-- Shop details printed at the top of a statement (all optional).
alter table businesses add column if not exists owner_name text not null default '';
alter table businesses add column if not exists address text not null default '';
alter table businesses add column if not exists phones text not null default '';
