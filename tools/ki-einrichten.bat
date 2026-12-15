@echo off
chcp 65001 >nul
rem CentPilot: KI einrichten (Windows). Oeffnet die noetigen Seiten und zeigt die Schritte.
rem Dieses Skript fragt NIE nach dem API-Schluessel und speichert nichts. Der Schluessel gehoert nur in Supabase.
title CentPilot KI einrichten
echo.
echo  CentPilot - KI einrichten (ca. 10 Minuten)
echo  ------------------------------------------
echo.
echo  Es oeffnen sich gleich vier Seiten im Browser:
echo    1. Claude Console: Guthaben aufladen (mind. 5 USD)
echo    2. Claude Console: Ausgabenlimit setzen (z. B. 2 USD)
echo    3. Supabase: SQL Editor (Datei sync\ki-chat\schema.sql einfuegen und ausfuehren)
echo    4. Supabase: Secrets (ANTHROPIC_API_KEY eintragen)
echo.
echo  Wichtig: Den API-Schluessel NIE in den Chat, ins Repo oder in eine Datei schreiben.
echo  Nur in Supabase unter Secrets. Danach in der Dev-App: Mehr - KI-Chat (Test) oeffnen.
echo.
pause
start "" "https://platform.claude.com/spending/billing"
start "" "https://platform.claude.com/spending/rate-limits"
start "" "https://supabase.com/dashboard/project/hcmuusxtdonazyrupgui/sql/new"
start "" "https://supabase.com/dashboard/project/hcmuusxtdonazyrupgui/functions/secrets"
echo.
echo  Schritte in Supabase Secrets:
echo    Name:  ANTHROPIC_API_KEY
echo    Wert:  dein Schluessel aus der Claude Console (beginnt mit sk-ant-)
echo    Optional: KI_LIMIT_USD = 1.10 (Monatslimit in Dollar, Standard)
echo.
pause
