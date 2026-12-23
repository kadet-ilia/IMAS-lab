# Local secrets are loaded by Node only, not by the Vite build.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
node gui/server/aiSecrets.mjs --init
if ($LASTEXITCODE -ne 0) { throw 'Local configuration initialization failed' }
Push-Location gui
try {
 if (-not (Test-Path 'node_modules/.bin/vite.cmd')) { npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' } }
 npm run build
 if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
} finally { Pop-Location }
Write-Host 'Open the loopback address printed by the server. Edit ai-secrets.local.json and restart to apply changes.'
node gui/server/localServer.mjs
