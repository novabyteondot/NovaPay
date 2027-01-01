begin;
alter table public.novapay_merchants add column if not exists wallet_address text
  check (wallet_address is null or wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$');
revoke all on public.novapay_merchants from anon, authenticated;
grant select on public.novapay_merchants to service_role;
grant update(wallet_address) on public.novapay_merchants to service_role;
commit;
