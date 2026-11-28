@echo off
rem Startet Rift Coach per Doppelklick.
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
  echo Rift Coach wird beim ersten Start eingerichtet. Das dauert etwa eine Minute ...
  set "PATH=C:\Program Files\nodejs;%PATH%"
  call npm install --no-fund --no-audit
  if not exist "node_modules\electron\dist\electron.exe" (
    echo.
    echo Einrichtung fehlgeschlagen. Ist Node.js installiert? https://nodejs.org
    pause
    exit /b 1
  )
)

start "" "node_modules\electron\dist\electron.exe" .
