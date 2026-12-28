# Runs the packaged App on Windows and checks the restart into a downloaded version:
# an old original executable, a running version and a pending one, as on a player's disk.
# Needs dist/win-unpacked from `npm run dist:win`. Takes about two minutes.
$ErrorActionPreference = 'Stop'
$running = '0.1.0-beta.90000'
$next = '0.1.0-beta.90001'
$root = Join-Path $env:RUNNER_TEMP 'temple-restart'
$updates = Join-Path $root '.temple-updates'
$jobs = foreach ($v in $running, $next) {
  Start-Process npx.cmd -ArgumentList "electron-builder --win dir --x64 -c.extraMetadata.version=$v -c.directories.output=`"$env:RUNNER_TEMP/build-$v`"" -PassThru -NoNewWindow
}
$jobs | Wait-Process
Copy-Item dist/win-unpacked $root -Recurse
New-Item -ItemType Directory $updates | Out-Null
foreach ($v in $running, $next) { Copy-Item "$env:RUNNER_TEMP/build-$v/win-unpacked" (Join-Path $updates $v) -Recurse }
Set-Content (Join-Path $updates 'current') $running -NoNewline
Set-Content (Join-Path $updates 'pending') $next -NoNewline
# Older versions pile up on a player's disk. The new version must delete all but the last one.
$old1 = '0.1.0-beta.89998'
$old2 = '0.1.0-beta.89999'
foreach ($v in $old1, $old2) { Copy-Item dist/win-unpacked (Join-Path $updates $v) -Recurse }
New-Item -ItemType Directory (Join-Path $updates 'mine') | Out-Null
$session = Join-Path $root 'data/session.json'
New-Item -ItemType Directory (Split-Path $session) | Out-Null
$saved = '{"schemaVersion":4,"board":{"rooms":[],"edges":[],"cards":["Smithy"],"badges":"kept","version":"1.0","strategy":"monster-snake","size":9},"history":[],"activeRoundId":null}'
Set-Content $session $saved -NoNewline

function Get-Mains {
  @(Get-CimInstance Win32_Process -Filter "Name='TempleCopilot.exe'" | Where-Object { $_.CommandLine -notmatch '--type=' })
}
function Wait-Until([scriptblock]$test, [int]$seconds, [string]$what) {
  $end = (Get-Date).AddSeconds($seconds)
  while (-not (& $test)) {
    if ((Get-Date) -gt $end) {
      Get-Mains | Format-List ExecutablePath, CommandLine | Out-Host
      Get-ChildItem $updates | Out-Host
      throw "Timed out: $what"
    }
    Start-Sleep -Milliseconds 500
  }
}
$newExe = Join-Path (Join-Path $updates $next) 'TempleCopilot.exe'
try {
  $began = Get-Date
  $old = Start-Process (Join-Path (Join-Path $updates $running) 'TempleCopilot.exe') -PassThru
  Wait-Until { (Get-Mains).ExecutablePath -contains $newExe } 150 'the new version to open'
  $waited = ((Get-Date) - $began).TotalSeconds
  if ($waited -lt 55) { throw "Restarted after $waited s, before the idle minute was over" }
  Wait-Until { (Get-Content (Join-Path $updates 'current')) -eq $next } 60 'the new version to confirm its start'
  Wait-Until { -not (Test-Path (Join-Path $updates $old1)) -and -not (Test-Path (Join-Path $updates $old2)) } 60 'old versions to be deleted'
  foreach ($kept in $running, $next, 'mine') {
    if (-not (Test-Path (Join-Path $updates $kept))) { throw "$kept was deleted" }
  }
  if (-not (Test-Path (Join-Path $root 'TempleCopilot.exe'))) { throw 'The original App was deleted' }
  if (Test-Path (Join-Path $updates 'pending')) { throw 'The update is still pending' }
  if (-not $old.HasExited) { throw 'The old version is still running' }
  $mains = Get-Mains
  if ($mains.Count -ne 1) { throw "Expected one App, found $($mains.Count)" }
  if ((Get-Content $session -Raw) -notmatch '"badges":\s*"kept"') { throw 'The session changed' }
  $note = Get-Content (Join-Path $updates 'restart.json') -Raw | ConvertFrom-Json
  if ($note.version -ne $next) { throw 'The restart was not noted' }
  "Restarted from $running into $next after $([int]$waited) s; session kept, old versions deleted."
} finally {
  Get-Process TempleCopilot -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$root*" } | Stop-Process -Force
}
