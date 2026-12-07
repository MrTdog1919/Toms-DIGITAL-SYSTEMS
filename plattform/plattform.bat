@echo off
rem Startet die CentPilot Plattform mit der eigenen Umgebung .venv - ohne "activate".
rem Beispiel:  plattform.bat info   |   plattform.bat demo
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Bitte zuerst einrichten.bat per Doppelklick ausfuehren.
  exit /b 1
)
".venv\Scripts\python.exe" -m centpilot_platform %*
endlocal
