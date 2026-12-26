@echo off
cd /d "%~dp0"
python --version >nul 2>nul
if %errorlevel%==0 (
  echo Open http://localhost:8765/ in your browser. Press Ctrl+C to stop.
  python -m http.server 8765 --bind 127.0.0.1 --directory dist
  goto :end
)
py -3 --version >nul 2>nul
if %errorlevel%==0 (
  echo Open http://localhost:8765/ in your browser. Press Ctrl+C to stop.
  py -3 -m http.server 8765 --bind 127.0.0.1 --directory dist
  goto :end
)
echo Working Python 3 is required. See README.md.
:end
pause
