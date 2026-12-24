-- CentPilot Google Kalender: Verbindung (verschlüsselter Refresh-Token). Neu, berührt keine bestehenden Tabellen.
-- Nur der Server (service_role) kommt dran: RLS an, keine Regeln.
create table if not exists public.cp2_gcal (
  id text primary key default 'main',
  token_enc text not null,          -- Refresh-Token, AES-GCM-verschlüsselt (Schlüssel aus dem Server-Geheimnis abgeleitet)
  scope text,
  connected_at timestamptz not null default now()
);
alter table public.cp2_gcal enable row level security;
revoke all on table public.cp2_gcal from anon, authenticated;
-- 24.12.2026: Ablauf der Google-Freigabe (im Testmodus 7 Tage, sonst leer). token_enc = '' heißt: von Google beendet, neu anmelden.
alter table public.cp2_gcal add column if not exists ablauf timestamptz;
