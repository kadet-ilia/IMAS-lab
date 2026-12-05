# Windows PowerShell 5.1 / PowerShell 7. Local evidence, not CI acceptance.
[CmdletBinding()]
param(
    [string]$Python = "python",
    [string]$ChromiumPath = "",
    [string]$ReportDirectory = "",
    [switch]$SkipBrowser
)
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$gui = Join-Path $root "gui"
if (-not $ReportDirectory) {
    $ReportDirectory = Join-Path ([System.IO.Path]::GetTempPath()) ("imas-r5-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
}
$report = [System.IO.Path]::GetFullPath($ReportDirectory)
if (Test-Path $report) { throw "Report directory already exists: $report" }
New-Item -ItemType Directory -Path $report | Out-Null
$npm = (Get-Command npm.cmd -ErrorAction Stop).Source
$node = (Get-Command node.exe -ErrorAction Stop).Source
$oldEnv = @{}
foreach ($key in @("E2_PYTHON","PYTHON","IMAS_CHROMIUM_PATH","GITHUB_SHA","OPENBLAS_NUM_THREADS","OMP_NUM_THREADS")) {
    $oldEnv[$key] = [Environment]::GetEnvironmentVariable($key,"Process")
}
$steps = New-Object 'System.Collections.Generic.List[object]'
$preview = $null
$commit = $null
$completed = $false
function Invoke-Step([string]$Name,[string]$Exe,[string[]]$Arguments) {
    Write-Host ("--- " + $Name + " ---")
    $log = Join-Path $report ($Name + ".log")
    $savedPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        & $Exe @Arguments 2>&1 | Tee-Object -FilePath $log
        $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $savedPreference }
    $steps.Add([ordered]@{ id=$Name; exitCode=$code; log=(Split-Path $log -Leaf); sha256=(Get-FileHash $log -Algorithm SHA256).Hash.ToLowerInvariant() })
    if ($code -ne 0) { throw "$Name failed ($code); see $log" }
}
Push-Location $root
try {
    $commit = (git rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or $commit -notmatch '^[0-9a-f]{40}$') { throw "Cannot identify git commit" }
    $dirty = git status --porcelain --untracked-files=no
    if ($LASTEXITCODE -ne 0 -or $dirty) { throw "Tracked checkout must be clean before verification" }
    $env:GITHUB_SHA = $commit
    $env:OPENBLAS_NUM_THREADS = "1"
    $env:OMP_NUM_THREADS = "1"
    $venv = Join-Path $root ".venv-e2"
    $py = Join-Path $venv "Scripts\python.exe"
    if (-not (Test-Path $py)) { Invoke-Step "venv" $Python @("-m","venv",$venv) }
    $env:E2_PYTHON = $py
    $env:PYTHON = $py
    Invoke-Step "python-dependencies" $py @("-m","pip","install","-r","research/automatic-decisions/reference/requirements.txt","-r","gui/scripts/e2-local-requirements.txt")
    Set-Location $gui
    # npm ci must succeed before any build or tests. Never kill unrelated processes.
    Invoke-Step "npm-ci" $npm @("ci")
    if (Test-Path "dist") { Remove-Item -LiteralPath "dist" -Recurse -Force }
    Invoke-Step "build" $npm @("run","build")
    if (-not (Test-Path "dist/index.html")) { throw "Missing built index.html" }
    Invoke-Step "postbuild" $node @("--test","../tests/js/cloudflareHosting.test.mjs")
    Invoke-Step "unit-tests" $npm @("test")
    Invoke-Step "publication-replay" $node @("../tests/reference/r5-publication-replay.mjs","all","0","377",(Join-Path $report "publication-replay.json"))
    # Independent Python publication generation and JS parity.
    Set-Location $root
    Invoke-Step "python-experiment" $py @("research/automatic-decisions/reference/experiment.py")
    Invoke-Step "python-extra" $py @("research/automatic-decisions/reference/extra_checks.py")
    Set-Location $gui
    Invoke-Step "fixtures" $npm @("run","e2:fixtures")
    Invoke-Step "publication-parity" $npm @("run","e2:parity")
    Set-Location $root
    Invoke-Step "frozen-reference" "git" @("diff","--exit-code",$commit,"--","research/automatic-decisions/reference/","gui/public/e2-fixtures.json","gui/public/e2-fixtures.sha256")
    Set-Location $gui
    if (-not $SkipBrowser) {
        if (-not $ChromiumPath) { $ChromiumPath = $env:IMAS_CHROMIUM_PATH }
        if (-not $ChromiumPath) {
            $candidates = @(
                (Join-Path ([Environment]::GetFolderPath("ProgramFiles")) "Google\Chrome\Application\chrome.exe"),
                (Join-Path ([Environment]::GetFolderPath("ProgramFilesX86")) "Microsoft\Edge\Application\msedge.exe"),
                (Join-Path $env:LOCALAPPDATA "Google\Chrome\Application\chrome.exe")
            )
            $ChromiumPath = $candidates | Where-Object { Test-Path $_ -PathType Leaf } | Select-Object -First 1
        }
        if (-not $ChromiumPath -or -not (Test-Path $ChromiumPath -PathType Leaf)) { throw "Specify installed Chrome/Edge via -ChromiumPath" }
        $env:IMAS_CHROMIUM_PATH = (Resolve-Path $ChromiumPath).Path
        if (Get-NetTCPConnection -LocalPort 4173 -State Listen -ErrorAction SilentlyContinue) { throw "Port 4173 is occupied; stop the existing preview explicitly" }
        $preview = Start-Process -FilePath $node -ArgumentList @("node_modules/vite/bin/vite.js","preview","--host","127.0.0.1","--port","4173","--strictPort") -WorkingDirectory $gui -PassThru -RedirectStandardOutput (Join-Path $report "preview.log") -RedirectStandardError (Join-Path $report "preview-error.log")
        $ready = $false
        for ($i=0; $i -lt 60; $i++) {
            if ($preview.HasExited) { throw "Preview terminated" }
            try { $response = Invoke-WebRequest "http://127.0.0.1:4173" -UseBasicParsing -TimeoutSec 2; if ($response.StatusCode -eq 200) { $ready=$true; break } } catch {}
            Start-Sleep -Milliseconds 500
        }
        if (-not $ready) { throw "Preview unavailable" }
        Invoke-Step "r5-routes" $node @("../tests/browser/reorganizationR5.mjs","all",(Join-Path $report "routes.json"))
        $routes = Get-Content (Join-Path $report "routes.json") -Raw | ConvertFrom-Json
        $expected = @("A1.1","A1.2","A1.3","A1.4","A1.5","A2.1","A2.2","A2.3","A2.4","A3.1","A3.2","A3.3","A3.4","A3.5","A4.1","A4.2","A4.3","A4.4","A5.1","A5.2","A5.3","A5.4","A6.1","A6.2","A6.3","A6.4")
        if ($routes.commit -ne $commit -or $routes.routes.Count -ne 26 -or (Compare-Object ($expected | Sort-Object) ($routes.routes.id | Sort-Object)) -or @($routes.routes | Where-Object { $_.status -ne "passed" -or $_.exportsStable -ne $true -or $_.payloadHash -notmatch '^[0-9a-f]{64}$' }).Count -ne 0) { throw "Incomplete or inconsistent route evidence" }
        foreach ($file in (Get-ChildItem (Join-Path $root "tests\browser") -Filter "*.mjs" | Sort-Object Name)) {
            if ($file.BaseName -in @("e2Navigation","reorganizationR5")) { continue }
            Invoke-Step ("browser-" + $file.BaseName) $node @($file.FullName)
        }
    }
    $completed = $true
    Write-Host "Local checks completed; report: $report"
} finally {
    if ($preview -and -not $preview.HasExited) { Stop-Process -Id $preview.Id -Force -ErrorAction SilentlyContinue }
    foreach ($key in $oldEnv.Keys) { [Environment]::SetEnvironmentVariable($key,$oldEnv[$key],"Process") }
    [ordered]@{ schema="imas-r5-local-v1"; commit=$commit; completed=$completed; browserRequested=(-not $SkipBrowser); steps=@($steps.ToArray()); programmaticAcceptance=$false; scientificAcceptance=$false; operationalApproval=$false; scope="Local evidence only; R5 CI aggregator remains authoritative." } | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $report "local-evidence.json") -Encoding UTF8
    Write-Host "Evidence directory: $report"
    Pop-Location
}
