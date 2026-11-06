@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting local preview server on http://127.0.0.1:52910 ...
echo Close this window to stop the server.
echo.

where py >nul 2>nul
if %errorlevel%==0 (
  start "" cmd /c "timeout /t 2 >nul & start "" http://127.0.0.1:52910/v1.html"
  py -m http.server 52910
  goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
  start "" cmd /c "timeout /t 2 >nul & start "" http://127.0.0.1:52910/v1.html"
  python -m http.server 52910
  goto :eof
)

echo Python not found. Opening the page directly instead.
start "" "%~dp0v1.html"
pause
