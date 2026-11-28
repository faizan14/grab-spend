create table if not exists bank_transactions (
  id text not null,
  owner text not null,
  date_time timestamptz not null,
  vendor text not null,
  description text,
  currency text not null default 'THB',
  amount numeric(14, 2) not null default 0,
  direction text not null default 'debit',
  source text not null default 'pdf',
  synced_at timestamptz not null default now(),
  primary key (owner, id)
);

create index if not exists bank_transactions_owner_vendor_idx
  on bank_transactions (owner, vendor);

create index if not exists bank_transactions_owner_date_idx
  on bank_transactions (owner, date_time desc);
