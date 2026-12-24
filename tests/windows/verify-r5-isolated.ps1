# Run the committed verifier in an independent detached worktree.
# Never discard or stash the original checkout or force-remove a worktree.
[CmdletBinding()]
param(
    [string]$Ref="HEAD",
    [string]$Python="",
    [string]$ChromiumPath="",
    [string]$Workspace="",
    [switch]$BrowserOnly,
    [switch]$SkipBrowser
)
$ErrorActionPreference="Stop"
if ($BrowserOnly -and $SkipBrowser) { throw "Choose only one restricted scope." }
$root=(Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
if (-not $Workspace) { $Workspace=Join-Path ([IO.Path]::GetTempPath()) ("imas-r5-isolated-"+[guid]::NewGuid().ToString("N")) }
$Workspace=[IO.Path]::GetFullPath($Workspace)
if (Test-Path -LiteralPath $Workspace) { throw "Workspace must not exist: $Workspace" }
$commit=(git -C $root rev-parse --verify --end-of-options "$Ref^{commit}")
if ($LASTEXITCODE -ne 0 -or $commit -notmatch '^[a-f0-9]{40}$') { throw "Cannot resolve requested commit" }
New-Item -ItemType Directory -Path $Workspace | Out-Null
$checkout=Join-Path $Workspace "checkout"
$report=Join-Path $Workspace "evidence"
git -C $root worktree add --detach $checkout $commit
if ($LASTEXITCODE -ne 0) { throw "Cannot create isolated worktree" }
$script=Join-Path $checkout "tests\windows\verify-r5-local.ps1"
if (-not (Test-Path -LiteralPath $script -PathType Leaf)) { throw "Verifier not present in requested commit" }
$arguments=@{ ReportDirectory=$report; BrowserOnly=$BrowserOnly; SkipBrowser=$SkipBrowser }
if ($Python) { $arguments.Python=$Python }
if ($ChromiumPath) { $arguments.ChromiumPath=$ChromiumPath }
Write-Host "Isolated checkout: $checkout"
Write-Host "Commit: $commit"
Write-Host "Evidence: $report"
try { & $script @arguments }
finally {
    Write-Host "Original working files were not stashed, reset or removed by this wrapper."
    Write-Host "Isolated checkout retained at: $checkout"
    Write-Host "After review, use git worktree remove with its exact path; never force removal of unreviewed changes."
}
