# Run on Windows PowerShell and PowerShell 7 using setup-python 3.13.
[CmdletBinding()]
param([string]$Python = "python.exe",[string]$IncompatiblePython = "")
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "..\..\gui\scripts\r5-local-helpers.ps1")
$report = Join-Path ([System.IO.Path]::GetTempPath()) ("imas-r5-smoke-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $report | Out-Null
$steps = New-Object 'System.Collections.Generic.List[object]'
function Require([bool]$Condition,[string]$Message) { if (-not $Condition) { throw $Message } }
try {
    $exe = Resolve-R5Python -Python $Python
    $identity = Get-R5PythonIdentity -Exe $exe
    Require ($identity.major -eq 3 -and $identity.minor -eq 13 -and $identity.bits -eq 64) "Incorrect Python identity"
    $auto = Resolve-R5Python
    Require ($null -ne (Get-R5PythonIdentity -Exe $auto)) "Automatic selection failed"
    $rejected = $false
    try { Resolve-R5Python -Python "imas-not-an-executable-3ef9.exe" | Out-Null } catch { $rejected = $true }
    Require $rejected "Missing Python executable accepted"
    if ($IncompatiblePython) {
        $rejected = $false
        try { Resolve-R5Python -Python $IncompatiblePython | Out-Null } catch { $rejected = $true }
        Require $rejected "Incompatible Python 3.14 accepted"
    }
    Invoke-R5Step -Name "quiet" -Exe $exe -Arguments @("-c","pass") -Report $report -Steps $steps
    Require (Test-Path -LiteralPath (Join-Path $report "quiet.log")) "Silent command did not leave a log"
    Require ($steps[0].exitCode -eq 0) "Silent success not recorded"
    $rejected = $false
    try { Invoke-R5Step -Name "stderr" -Exe $exe -Arguments @("-c","import sys; print('expected diagnostic',file=sys.stderr); sys.exit(7)") -Report $report -Steps $steps } catch { $rejected = $true }
    Require ($rejected -and $steps[1].exitCode -eq 7) "Nonzero native exit not recorded"
    Require ((Get-Content (Join-Path $report "stderr.log") -Raw) -match "expected diagnostic") "stderr not logged"
    $rejected = $false
    try { Invoke-R5Step -Name "missing" -Exe "imas-not-an-executable-3ef9.exe" -Report $report -Steps $steps } catch { $rejected = $true }
    Require ($rejected -and $steps[2].exitCode -ne 0) "Missing executable did not fail closed"
    $venv = Join-Path $report "venv with spaces"
    Invoke-R5Step -Name "venv" -Exe $exe -Arguments @("-m","venv",$venv) -Report $report -Steps $steps
    $child = Get-R5PythonIdentity -Exe (Join-Path $venv "Scripts\python.exe")
    Require ($null -ne $child -and $child.venv) "Created environment not recognized"
    foreach ($s in $steps) {
        Require ((Get-FileHash -LiteralPath (Join-Path $report $s.log) -Algorithm SHA256).Hash.ToLowerInvariant() -eq $s.sha256) "Log digest mismatch"
    }
    Write-Host "R5 Windows smoke passed: Python selector, silent success, stderr/nonzero, missing executable, venv path with spaces, log hashes."
} finally { Remove-Item -LiteralPath $report -Recurse -Force }
