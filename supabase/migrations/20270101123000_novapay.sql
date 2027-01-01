begin;
create table if not exists public.novapay_merchants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.novapay_invoices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  title text not null check (char_length(title) between 1 and 90),
  client text not null default '' check (char_length(client) <= 80),
  amount_cents integer not null check (amount_cents between 1 and 10000000),
  mode text not null check (mode in ('demo','devnet','live')),
  recipient text, mint text, reference text not null unique,
  created_at timestamptz not null default now(),
  due date,
  status text not null default 'pending' check (status in ('pending','paid')),
  signature text unique, paid_at timestamptz,
  last_checked_at timestamptz,
  check ((status='pending' and signature is null and paid_at is null)
    or (status='paid' and signature is not null and paid_at is not null)),
  check ((mode='demo' and recipient is null and mint is null)
    or (mode in ('devnet','live') and recipient is not null and mint is not null))
);
create index if not exists novapay_invoices_owner_created on public.novapay_invoices(owner_id,created_at desc);
alter table public.novapay_merchants enable row level security;
alter table public.novapay_invoices enable row level security;
revoke all on public.novapay_merchants,public.novapay_invoices from anon,authenticated;
grant select on public.novapay_merchants to service_role;
grant select,insert,update on public.novapay_invoices to service_role;
commit;
