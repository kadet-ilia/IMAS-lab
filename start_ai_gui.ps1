# Run from any directory. No provider API token is needed for local Ollama discovery.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:AI_GATEWAY_ENABLED = 'true'
$env:AI_GATEWAY_LOCAL_ANALYSIS_ENABLED = 'true'
$env:AI_GATEWAY_OLLAMA_LOCAL_ENABLED = 'true'
$env:AI_GATEWAY_OLLAMA_CLOUD_ENABLED = 'false'
$env:AI_GATEWAY_OLLAMA_PROXY_ENABLED = 'false'
$env:AI_GATEWAY_OPENROUTER_ENABLED = 'false'
if (-not $env:AI_GATEWAY_QUOTA_DB) { $env:AI_GATEWAY_QUOTA_DB = Join-Path $PSScriptRoot '.ai-operator-quota.sqlite' }
if (-not $env:AI_GATEWAY_OPERATOR_TOKEN) { $env:AI_GATEWAY_OPERATOR_TOKEN = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') }
Write-Host 'Ollama discovery is available without a token. Generation requires operator token, local attestation and exact model allowlist.'
Write-Host 'To copy the operator token for generation, press Enter; type n to skip.'
if ((Read-Host) -ne 'n') { $env:AI_GATEWAY_OPERATOR_TOKEN | Set-Clipboard }
Push-Location gui
try {
 if (-not (Test-Path 'node_modules/.bin/vite.cmd')) { npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' } }
 npm run build
 if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
} finally { Pop-Location }
Write-Host 'Open http://127.0.0.1:4174/ (not Vite port 5173).'
node gui/server/localServer.mjs
