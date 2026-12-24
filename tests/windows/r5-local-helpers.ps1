# Windows PowerShell 5.1 / PowerShell 7 helpers. No actions at import time.
function Invoke-R5Step {
    param(
        [Parameter(Mandatory=$true)][string]$Name,
        [Parameter(Mandatory=$true)][string]$Exe,
        [string[]]$Arguments = @(),
        [Parameter(Mandatory=$true)][string]$Report,
        [Parameter(Mandatory=$true)][AllowEmptyCollection()][System.Collections.Generic.List[object]]$Steps
    )
    Write-Host ("--- " + $Name + " ---")
    $log = Join-Path $Report ($Name + ".log")
    # Tee-Object does not create a file when the pipeline emits no objects.
    New-Item -ItemType File -Path $log -Force -ErrorAction Stop | Out-Null
    $savedPreference = $ErrorActionPreference
    $savedExit = $global:LASTEXITCODE
    $code = 125
    try {
        $app = (Get-Command $Exe -CommandType Application -ErrorAction Stop).Source
        $ErrorActionPreference = "Continue"
        # PS7 can optionally turn a native nonzero status into a PS error.
        $PSNativeCommandUseErrorActionPreference = $false
        $global:LASTEXITCODE = $null
        & $app @Arguments 2>&1 | ForEach-Object { [string]$_ } | Tee-Object -FilePath $log -Append -ErrorAction Stop | Out-Host
        if ($null -ne $global:LASTEXITCODE) { $code = [int]$global:LASTEXITCODE }
        else { Add-Content -LiteralPath $log -Value "No native exit code was reported." }
    } catch {
        Add-Content -LiteralPath $log -Value ("Launch/logging error: " + $_.Exception.Message)
        $code = 125
    } finally {
        $ErrorActionPreference = $savedPreference
        $global:LASTEXITCODE = $savedExit
    }
    $Steps.Add([ordered]@{ id=$Name; exitCode=$code; log=(Split-Path $log -Leaf); sha256=(Get-FileHash -LiteralPath $log -Algorithm SHA256 -ErrorAction Stop).Hash.ToLowerInvariant() })
    if ($code -ne 0) { throw "$Name failed ($code); see $log" }
}

function Get-R5PythonIdentity {
    param([Parameter(Mandatory=$true)][string]$Exe,[string[]]$Prefix=@())
    $savedExit = $global:LASTEXITCODE
    try {
        $app = (Get-Command $Exe -CommandType Application -ErrorAction Stop).Source
        $ErrorActionPreference = "Continue"
        $PSNativeCommandUseErrorActionPreference = $false
        $global:LASTEXITCODE = $null
        $probe = "import sys,struct,json,platform; print(json.dumps(dict(executable=sys.executable,major=sys.version_info.major,minor=sys.version_info.minor,bits=8*struct.calcsize('P'),implementation=platform.python_implementation(),venv=sys.prefix!=sys.base_prefix)))"
        $raw = & $app @Prefix -c $probe 2>$null
        if ($global:LASTEXITCODE -ne 0 -or -not $raw) { return $null }
        $info = ($raw -join "") | ConvertFrom-Json -ErrorAction Stop
        if ($info.implementation -ne "CPython" -or $info.major -ne 3 -or $info.minor -ne 13 -or $info.bits -ne 64) { return $null }
        if (-not (Test-Path -LiteralPath $info.executable -PathType Leaf)) { return $null }
        return $info
    } catch { return $null }
    finally { $global:LASTEXITCODE = $savedExit }
}
function Resolve-R5Python {
    param([string]$Python="")
    if ($Python) {
        $info = Get-R5PythonIdentity -Exe $Python
        if (-not $info) { throw "Explicit -Python must point to 64-bit CPython 3.13 (same minor as CI): $Python" }
        return $info.executable
    }
    # Prefer the Windows launcher over the current PATH/default Python.
    $info = Get-R5PythonIdentity -Exe "py.exe" -Prefix @("-3.13")
    if ($info) { return $info.executable }
    foreach ($candidate in @("python3.13.exe","python.exe")) {
        $info = Get-R5PythonIdentity -Exe $candidate
        if ($info) { return $info.executable }
    }
    throw "64-bit CPython 3.13 not found. Install Python 3.13, then use -Python with its python.exe path. Python 3.14 and unpinned package upgrades are not accepted."
}
