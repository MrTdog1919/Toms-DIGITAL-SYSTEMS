@echo off
rem ================================================================
rem  CentPilot Quantum - Startmenue fuer die lokale Quantum-Plattform
rem  Liegt NEBEN dem Ordner "plattform". Doppelklick genuegt.
rem  Aendert keine Systemeinstellungen. Installiert nur in plattform\.venv.
rem ================================================================
setlocal EnableExtensions
chcp 65001 >nul
title CentPilot Quantum
cd /d "%~dp0"
rem Holt immer den Hauptzweig des Repos (Standard-Branch auf GitHub)
set "ZIPURL=https://github.com/MrTdog1919/Toms-DIGITAL-SYSTEMS/archive/HEAD.zip"

if not exist "plattform\centpilot_platform\__main__.py" (
  echo FEHLER: Der Ordner "plattform" wurde neben dieser Datei nicht gefunden.
  echo Lege CentPilot-Quantum.bat in den Ordner, in dem "plattform" liegt.
  pause & exit /b 1
)
set "VPY=%~dp0plattform\.venv\Scripts\python.exe"

:menu
cls
echo ==========================================
echo    CentPilot Quantum  -  lokal, 0 Euro
echo ==========================================
echo  Ordner: %~dp0plattform
echo.
echo   1  Info        Hardware, Grenzen, Backends
echo   2  Demo        Bell + GHZ mit und ohne Rauschen
echo   3  Optimierer  klassisch gegen Quanten (Demo)
echo   4  Frage (ask) KI-Steuerung fragen
echo   5  Tests       alle Pruefungen laufen lassen
echo   6  Lab-Server  lokale Schnittstelle 127.0.0.1:8765
echo   7  Cloud       Kostenbremse und Anbieter anzeigen
echo   8  Auftraege   letzte Quanten-Auftraege anzeigen
echo   9  IBM         IBM Quantum vorbereiten (Schluessel sicher speichern)
echo.
echo   E  Einrichten  .venv + numpy/psutil/keyring (einmalig)
echo   U  Update      neuesten Plattform-Code von GitHub holen
echo   X  Beenden
echo.
set "W="
set /p "W=Auswahl: "
if /i "%W%"=="1" call :py info & goto weiter
if /i "%W%"=="2" call :py demo & goto weiter
if /i "%W%"=="3" call :py optimize-demo & goto weiter
if /i "%W%"=="4" goto frage
if /i "%W%"=="5" goto tests
if /i "%W%"=="6" goto server
if /i "%W%"=="7" call :py quantum status & goto weiter
if /i "%W%"=="8" call :py quantum auftraege & goto weiter
if /i "%W%"=="9" call :py quantum einrichten ibm & goto weiter
if /i "%W%"=="E" goto einrichten
if /i "%W%"=="U" goto update
if /i "%W%"=="X" exit /b 0
goto menu

:frage
set "F="
set /p "F=Deine Frage: "
if not defined F goto menu
call :py ask "%F%"
goto weiter

:tests
call :check || goto weiter
pushd plattform
"%VPY%" -m unittest discover -s tests -t .
popd
goto weiter

:server
echo Server laeuft nur auf diesem PC (127.0.0.1). Beenden mit Strg+C.
call :py serve
goto weiter

:einrichten
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY python -c "import sys" >nul 2>nul && set "PY=python"
if not defined PY (
  echo FEHLER: Python nicht gefunden. Bitte Python von python.org installieren.
  goto weiter
)
pushd plattform
if not exist ".venv\Scripts\python.exe" (
  echo Lege .venv an ...
  %PY% -m venv .venv
)
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q numpy psutil keyring
if errorlevel 1 (echo FEHLER bei der Installation. Internet pruefen.) else (echo Einrichtung fertig.)
popd
goto weiter

:update
echo Lade neuesten Plattform-Code (nur Ordner plattform, .venv bleibt) ...
set "TMPD=%TEMP%\centpilot-quantum-update"
if exist "%TMPD%" rmdir /s /q "%TMPD%"
mkdir "%TMPD%"
curl -L -s -f -o "%TMPD%\code.zip" "%ZIPURL%"
if errorlevel 1 (echo FEHLER: Download nicht moeglich. Internet pruefen. & goto weiter)
tar -xf "%TMPD%\code.zip" -C "%TMPD%"
if errorlevel 1 (echo FEHLER: Entpacken fehlgeschlagen. & goto weiter)
set "SRC="
for /d %%D in ("%TMPD%\*") do if exist "%%D\plattform\centpilot_platform" set "SRC=%%D\plattform"
if not defined SRC (echo FEHLER: Im Download fehlt der Ordner plattform. & goto weiter)
robocopy "%SRC%" "%~dp0plattform" /E /XD .venv __pycache__ /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 (echo FEHLER beim Kopieren. & goto weiter)
rmdir /s /q "%TMPD%"
echo Update fertig.
goto weiter

:py
call :check || exit /b 1
pushd plattform
"%VPY%" -m centpilot_platform %*
popd
exit /b 0

:check
if exist "%VPY%" exit /b 0
echo Noch nicht eingerichtet. Bitte zuerst E waehlen.
exit /b 1

:weiter
echo.
pause
goto menu
