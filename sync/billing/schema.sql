-- CentPilot Produkt-Server: Konten, Käufe, Lizenzen (Free / Plus / Lifetime)
-- NUR für ein NEUES, getrenntes Supabase-Projekt (Vorschlag „centpilot-prod“).
-- NICHT in „moneypilot-sync“ anwenden: dort liegen Toms private Daten, die unverändert bleiben.
-- Status: Entwurf, noch nicht angewendet, noch nicht gegen eine echte Datenbank getestet.
-- Alles additiv (create … if not exists), kein drop, kein update bestehender Daten.
-- Konten: Supabase Auth (auth.users). Keine Finanzbuchungen auf diesem Server.

create table if not exists public.product_catalog (
  id text primary key,                         -- cp_free, cp_plus_monthly, cp_plus_yearly, cp_lifetime
  name text not null,
  kind text not null check (kind in ('free', 'subscription', 'lifetime')),
  period text check (period in ('month', 'year')),
  price_cents int not null check (price_cents >= 0),
  currency text not null default 'EUR',
  stripe_price_id text,                        -- erst nach Anlegen im Stripe-Testmodus eintragen
  apple_product_id text,
  google_product_id text,
  active boolean not null default true
);
insert into public.product_catalog (id, name, kind, period, price_cents) values
  ('cp_free', 'CentPilot Free', 'free', null, 0),
  ('cp_plus_monthly', 'CentPilot Plus', 'subscription', 'month', 299),
  ('cp_plus_yearly', 'CentPilot Plus', 'subscription', 'year', 2499),
  ('cp_lifetime', 'CentPilot Lifetime', 'lifetime', null, 4999)
on conflict (id) do nothing;

-- Ein Kauf (Abo oder Einmalkauf) bei genau einem Anbieter, gehört genau einem Konto.
create table if not exists public.purchases (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('stripe', 'apple', 'google', 'manual')),
  provider_ref text not null,                  -- Stripe subscription/payment_intent, Apple originalTransactionId, Google purchaseToken
  product_id text not null references public.product_catalog(id),
  status text not null check (status in ('ACTIVE', 'CANCELLED', 'PAYMENT_PENDING', 'EXPIRED', 'REFUNDED')),
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  grace_until timestamptz,
  updated_at timestamptz not null default now(),
  unique (provider, provider_ref)              -- verhindert doppelte Zuweisung
);
create index if not exists purchases_user on public.purchases(user_id);

-- Ausgerechneter Stand je Konto (Cache, wird nach jedem Ereignis neu berechnet).
create table if not exists public.user_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'FREE' check (status in ('FREE', 'PLUS_MONTHLY', 'PLUS_YEARLY', 'LIFETIME', 'EXPIRED', 'CANCELLED', 'PAYMENT_PENDING', 'REFUNDED')),
  product_id text references public.product_catalog(id),
  until timestamptz,
  updated_at timestamptz not null default now()
);

-- Jedes Zahlungs-Ereignis genau einmal (Idempotenz) + Protokoll sicherheitsrelevanter Vorgänge. Keine Kartendaten.
create table if not exists public.payment_events (
  id bigint generated always as identity primary key,
  provider text not null,
  provider_event_id text not null,
  type text not null,
  user_id uuid,
  provider_ref text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  result text,
  unique (provider, provider_event_id)
);

-- Zugriff: Nutzer lesen nur ihre eigene Lizenz und Käufe. Schreiben nur der Server (Service-Role in den Funktionen).
alter table public.product_catalog enable row level security;
alter table public.purchases enable row level security;
alter table public.user_entitlements enable row level security;
alter table public.payment_events enable row level security;
revoke all on public.purchases, public.user_entitlements, public.payment_events from anon, authenticated;
grant select on public.product_catalog to anon, authenticated;
grant select on public.purchases, public.user_entitlements to authenticated;
drop policy if exists catalog_read on public.product_catalog;
create policy catalog_read on public.product_catalog for select using (active);
drop policy if exists own_purchases on public.purchases;
create policy own_purchases on public.purchases for select to authenticated using (user_id = auth.uid());
drop policy if exists own_entitlement on public.user_entitlements;
create policy own_entitlement on public.user_entitlements for select to authenticated using (user_id = auth.uid());
-- payment_events: keine Policy → nur Service-Role.

-- Kennzahlen ohne Finanzdaten (nur Service-Role): Free/Plus/Lifetime, MRR, ARR. Keine Buchungen, keine Beträge der Nutzer.
create or replace view public.kpi_overview with (security_invoker = true) as
select
  (select count(*) from auth.users) as konten,
  count(*) filter (where e.status = 'LIFETIME') as lifetime,
  count(*) filter (where e.status in ('PLUS_MONTHLY', 'PLUS_YEARLY', 'CANCELLED', 'PAYMENT_PENDING')) as plus,
  coalesce(sum(case e.product_id when 'cp_plus_monthly' then 299 when 'cp_plus_yearly' then 2499 / 12.0 end)
    filter (where e.status in ('PLUS_MONTHLY', 'PLUS_YEARLY')), 0) / 100.0 as mrr_eur,
  coalesce(sum(case e.product_id when 'cp_plus_monthly' then 299 * 12 when 'cp_plus_yearly' then 2499 end)
    filter (where e.status in ('PLUS_MONTHLY', 'PLUS_YEARLY')), 0) / 100.0 as arr_eur
from public.user_entitlements e;
revoke all on public.kpi_overview from anon, authenticated;

-- Anonyme, freiwillige Rückmeldungen aus der App (Business Engine, Maßnahme 2). Keine Kennung, keine IP, kein Konto.
-- Schreiben nur über die Funktion „feedback“ (Service-Role). Lesen nur Tom im Supabase-Dashboard.
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  art text not null check (art in ('idee', 'fehler', 'frage', 'lob', 'preis')),
  text text not null check (char_length(text) between 5 and 1000),
  version text,
  stand text not null default 'dev' check (stand in ('dev', 'live', 'beta'))
);
create index if not exists feedback_created on public.feedback(created_at);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
-- keine Policy → nur Service-Role
