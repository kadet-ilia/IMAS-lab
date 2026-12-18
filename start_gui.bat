@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0gui" || exit /b 1
where node >nul 2>&1
if errorlevel 1 goto missing_node
where npm >nul 2>&1
if errorlevel 1 goto missing_node

call :check_dependencies
if errorlevel 1 (
 echo [IMAS_Lab] Local JS dependencies are missing or invalid. Restoring from lockfile...
 call npm ci --include=dev
 if errorlevel 1 goto install_failed
 call :check_dependencies
 if errorlevel 1 goto install_failed
)
echo [IMAS_Lab] Local JS dependencies verified.
if /i "%~1"=="--check" exit /b 0

node scripts/check-dev-server.mjs 5173
if errorlevel 2 (
 echo [ERROR] Port 5173 is occupied by a different or outdated stand.
 echo [ERROR] Stop the old Vite or Node server in its terminal, then launch this branch again.
 exit /b 2
)
if not errorlevel 1 (
 echo [IMAS_Lab] The stand and AI Gateway are already available at http://127.0.0.1:5173
 start "" "http://127.0.0.1:5173"
 exit /b 0
)

echo [IMAS_Lab] Starting the local stand and AI Gateway. Open the Local URL shown below.
call npm start -- --open / --strictPort
exit /b %errorlevel%

:check_dependencies
if not exist "node_modules\.bin\vite.cmd" exit /b 1
call npm ls --depth=0 --include=dev >nul 2>&1
if errorlevel 1 exit /b 1
node -e "import('./vite.config.js').catch(e=>{console.error(e.message);process.exitCode=1})"
exit /b %errorlevel%

:missing_node
echo [ERROR] Install a supported Node.js LTS release with npm.
exit /b 1

:install_failed
echo [ERROR] Cannot restore local JavaScript dependencies. Check the npm output above.
echo [ERROR] For EPERM or EBUSY, close this project's Vite/Node/esbuild processes and retry.
echo [ERROR] No processes will be terminated automatically. Keep package-lock.json.
exit /b 1
