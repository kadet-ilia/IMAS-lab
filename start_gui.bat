@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
where npm >nul 2>&1
if errorlevel 1 (
 echo [ERROR] Install Node.js 22 or later.
 pause
 exit /b 1
)
cd gui
if not exist "node_modules\.bin\vite.cmd" goto install
node -e "for(const id of ['vite','@vitejs/plugin-react','react','react-dom','recharts']) require.resolve(id)" >nul 2>&1
if not errorlevel 1 goto ready
:install
echo [IMAS_LaB_test] Restoring JS dependencies from package-lock.json...
call npm ci --include=dev
if errorlevel 1 (
 echo [ERROR] Could not restore JS dependencies.
 pause
 exit /b 1
)
:ready
echo [IMAS_LaB_test] Browser-only. No Python or remote server.
echo Open http://127.0.0.1:5173
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:5173"
call npm start
