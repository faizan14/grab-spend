create table if not exists settings (
  owner text primary key,
  grab_token text,
  token_updated_at timestamptz,
  auto_refresh boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists transactions (
  id text not null,
  owner text not null,
  date_time timestamptz not null,
  type text not null,
  taxi_type text,
  receipt_type text,
  currency text not null,
  amount numeric(14, 2) not null default 0,
  pick_up_location text,
  drop_off_location text,
  source text not null default 'live',
  synced_at timestamptz not null default now(),
  primary key (owner, id)
);

create index if not exists transactions_owner_date_idx
  on transactions (owner, date_time desc);

create table if not exists sync_runs (
  id bigserial primary key,
  owner text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null,
  months_fetched int not null default 0,
  bookings_upserted int not null default 0,
  error_message text
);
