-- CentPilot Beta-Feedback: Eingang für Rückmeldungen aus der Freunde-Beta. Neu, berührt keine bestehenden Tabellen.
-- Im Supabase-Dashboard unter SQL Editor ausführen (einmalig). Lesen nur über service_role (Dashboard oder Claude).
create table if not exists public.cp2_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  art text not null default 'idee',
  text text not null,
  name text not null default '',
  seite text not null default '',
  version text not null default '',
  geraet text not null default '',
  ip_hash text not null default '',
  gelesen boolean not null default false
);
create index if not exists cp2_feedback_created on public.cp2_feedback (created_at desc);
alter table public.cp2_feedback enable row level security; -- keine Regeln: nur der Server (service_role) kommt dran
revoke all on public.cp2_feedback from anon, authenticated;
