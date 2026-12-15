@echo off
rem CentPilot Plattform - Einrichtung unter Windows (einmalig, kostenlos)
rem Doppelklick genuegt. Aendert keine Systemeinstellungen, installiert nur in den Ordner .venv.
setlocal
cd /d "%~dp0"

echo.
echo === CentPilot Plattform einrichten ===
echo Ordner: %CD%
echo.

if not exist "centpilot_platform\__main__.py" (
  echo FEHLER: Diese Datei muss im Ordner "plattform" liegen.
  goto :ende
)

rem 1. Python finden (zuerst der Windows-Starter "py", dann "python")
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (
  python -c "import sys" >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo FEHLER: Python wurde nicht gefunden.
  echo Bitte Python 3.11 oder neuer von python.org installieren
  echo und dabei den Haken "Add python.exe to PATH" setzen.
  goto :ende
)
%PY% --version

rem 2. Eigene Umgebung .venv anlegen (nur einmal)
if not exist ".venv\Scripts\python.exe" (
  echo Lege .venv an ...
  %PY% -m venv .venv
  if errorlevel 1 (
    echo FEHLER: .venv konnte nicht angelegt werden.
    goto :ende
  )
)
set "VPY=.venv\Scripts\python.exe"

rem 3. Pakete in .venv installieren (numpy + psutil, zusammen ca. 20 MB)
"%VPY%" -m pip install --disable-pip-version-check -q numpy psutil keyring
if errorlevel 1 (
  echo FEHLER: Installation von numpy/psutil fehlgeschlagen. Internet pruefen.
  goto :ende
)

rem 4. Pruefen
echo.
echo === Hardware und Grenzen ===
"%VPY%" -m centpilot_platform info
echo.
echo === Tests ===
"%VPY%" -m unittest discover -s tests -t .
echo.
echo Fertig. Spaeter einfach starten mit:  plattform.bat info   (oder demo, optimize-demo ...)

:ende
echo.
pause
endlocal
