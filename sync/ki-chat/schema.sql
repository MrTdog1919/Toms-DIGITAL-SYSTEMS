-- CentPilot KI-Chat: Monatsbudget (nur Summe je Monat, keine Chat-Inhalte). Neu, berührt keine bestehenden Tabellen.
-- Im Supabase-Dashboard unter SQL Editor einfügen und ausführen (einmalig).
create table if not exists public.cp2_ki_usage (
  month text primary key,
  micro_usd bigint not null default 0,
  calls int not null default 0
);
alter table public.cp2_ki_usage enable row level security; -- keine Regeln: nur der Server (service_role) kommt dran

create or replace function public.cp2_ki_get(m text) returns bigint
language sql security definer set search_path = public as $$
  select coalesce((select micro_usd from public.cp2_ki_usage where month = m), 0)::bigint;
$$;
create or replace function public.cp2_ki_add(m text, c bigint) returns bigint
language sql security definer set search_path = public as $$
  insert into public.cp2_ki_usage as u (month, micro_usd, calls) values (m, greatest(c, 0), 1)
  on conflict (month) do update set micro_usd = u.micro_usd + greatest(c, 0), calls = u.calls + 1
  returning u.micro_usd;
$$;
revoke all on function public.cp2_ki_get(text) from public, anon, authenticated;
revoke all on function public.cp2_ki_add(text, bigint) from public, anon, authenticated;
grant execute on function public.cp2_ki_get(text) to service_role;
grant execute on function public.cp2_ki_add(text, bigint) to service_role;
