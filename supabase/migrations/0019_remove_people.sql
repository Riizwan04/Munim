-- "Remove" a customer / supplier / rickshaw driver without losing history: they are hidden (archived), never lost.
-- Old entries, statements and reports stay correct; a removed person can be brought back.
alter table parties         add column if not exists archived_at timestamptz;
alter table rickshaw_drivers add column if not exists archived_at timestamptz;
