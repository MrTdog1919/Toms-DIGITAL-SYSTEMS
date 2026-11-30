-- Datenbank für MoneyPilot Sync (Supabase-Projekt "moneypilot-sync", Frankfurt)
-- Bereits angewendet. Nur zur Dokumentation.
create table public.mp_session (bank text primary key, session_id text not null, accounts text[] not null default '{}', account_names text[] not null default '{}', valid_until timestamptz, last_sync timestamptz, last_error text, created_at timestamptz not null default now());
create table public.mp_bank_tx (id text primary key, bank text, account_uid text not null, booking_date date not null, amount numeric(12,2) not null, payee text not null default '', purpose text not null default '', status text, created_at timestamptz not null default now());
create table public.mp_config (key text primary key, value text not null);
alter table public.mp_session enable row level security;
alter table public.mp_bank_tx enable row level security;
alter table public.mp_config enable row level security;
revoke all on public.mp_session, public.mp_bank_tx, public.mp_config from anon, authenticated;
insert into public.mp_config(key, value) values ('cron_key', encode(extensions.gen_random_bytes(24), 'hex'));
-- Zeitplan: 05:00 und 17:00 UTC → Funktion mp-sync/run mit internem cron_key
-- select cron.schedule('mp-sync-morgens', '0 5 * * *', 'select public.mp_trigger_sync()');
-- select cron.schedule('mp-sync-abends', '0 17 * * *', 'select public.mp_trigger_sync()');

-- Gerätesync (PC ↔ iPhone): ein Datensatz mit dem kompletten App-Stand
create table if not exists public.mp_state(
  id int primary key default 1 check (id = 1),
  data jsonb,
  version bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.mp_state enable row level security;
revoke all on public.mp_state from anon, authenticated;
