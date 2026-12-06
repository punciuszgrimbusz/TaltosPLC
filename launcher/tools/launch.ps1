# TaltosPLC Studio indító: a Studio-t Edge vagy Chrome "alkalmazás" ablakban nyitja meg
# (saját profillal, így a projekt-visszaállítás és az USB-port engedély megmarad).
$ErrorActionPreference = 'Stop'
$toolsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $toolsDir
$html = Join-Path $root 'TaltosPLC_Studio.html'
if (-not (Test-Path $html)) {
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show("Nem találom: $html", 'TaltosPLC Studio') | Out-Null
  exit 1
}
$url = ([System.Uri]$html).AbsoluteUri
$prof = Join-Path $env:LOCALAPPDATA 'TaltosPLC\Studio'
$candidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$exe = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $exe) {
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show('Nem található Microsoft Edge vagy Google Chrome. Telepítsd valamelyiket, vagy használd az asztali (telepítős) változatot.', 'TaltosPLC Studio') | Out-Null
  exit 1
}
Start-Process -FilePath $exe -ArgumentList @("--app=$url", "--user-data-dir=`"$prof`"", '--window-size=1600,950', '--no-first-run', '--no-default-browser-check')
