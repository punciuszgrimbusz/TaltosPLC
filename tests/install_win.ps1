# A Windows-telepítők próbája tiszta gépen: ablakos indítás, csendes telepítés, a telepített program indítása, frissítés (telepítés a meglévőre), eltávolítás.
# Futtatás (csak Windows): pwsh tests/install_win.ps1 [-Studio telepito.exe] [-Gyar telepito.exe]
param([string]$Studio, [string]$Gyar)
$ErrorActionPreference = 'Stop'
$bad = 0
function Newest($dir) { (Get-ChildItem "$PSScriptRoot/../desktop/$dir/*-telepito.exe" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName }
function WaitFor($sec, $cond) { $t = Get-Date; while (((Get-Date) - $t).TotalSeconds -lt $sec) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 300 }; return $false }
function Silent($exe) {
  $p = Start-Process $exe '/S' -PassThru; $null = $p.Handle
  if (-not $p.WaitForExit(180000)) { $p.Kill(); throw 'a csendes telepítés 3 perc alatt sem ért véget' }
  if ($p.ExitCode -ne 0) { throw ('a csendes telepítés hibakódja 0x{0:X8}' -f $p.ExitCode) }
}
function Try-Installer($name, $exe, $folder, $app, $assoc) {
  $dir = "$env:LOCALAPPDATA\Programs\$folder"
  # Az ablakos indításnál szigorú memóriaellenőrzés (page heap): a túlolvasás így mindig leáll, nem csak szerencsétlen memóriakiosztásnál (0.13.0: 0xC0000005).
  # A csendes telepítésnél nem: ott a kicsomagolás közben az új telepítőt is leállítja (0xC0000421), feltehetően egy külső NSIS-bővítmény miatt. Rendszergazdai jog kell hozzá.
  $key = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\' + (Split-Path $exe -Leaf)
  try {
    New-Item $key -Force | Out-Null; Set-ItemProperty $key GlobalFlag 0x02000000 -Type DWord; Set-ItemProperty $key PageHeapFlags 3 -Type DWord
    if (Test-Path $dir) { throw "a próba tiszta gépet kér, de már létezik: $dir" }
    # ablakos indítás: a telepítőnek ablakot kell nyitnia, és nem állhat le magától
    $p = Start-Process $exe -PassThru; $null = $p.Handle
    $win = WaitFor 40 { $p.Refresh(); $p.HasExited -or $p.MainWindowHandle -ne 0 }
    if ($p.HasExited) { throw ('a telepítő ablak nélkül leállt, hibakód 0x{0:X8}' -f $p.ExitCode) }
    $p.Kill(); $p.WaitForExit(); if (-not $win) { throw 'a telepítő 40 s alatt sem nyitott ablakot' }
    Remove-Item $key -Recurse -Force
    Silent $exe
    if (-not (Test-Path "$dir\$app.exe")) { throw "a telepítés után nincs meg: $dir\$app.exe" }
    foreach ($e in $assoc) { if (-not (Test-Path "HKCU:\Software\Classes\.$e")) { throw "a .$e fájltípus nincs a programhoz társítva" } }
    $a = Start-Process "$dir\$app.exe" -PassThru; $null = $a.Handle
    if (-not (WaitFor 60 { $a.Refresh(); $a.HasExited -or $a.MainWindowHandle -ne 0 }) -or $a.HasExited) { throw 'a telepített program nem nyitott ablakot' }
    $a.Kill($true); $a.WaitForExit(); Start-Sleep 2
    Silent $exe
    if (-not (Test-Path "$dir\$app.exe")) { throw 'a meglévőre telepítés után hiányzik a program' }
    Start-Process "$dir\Uninstall $app.exe" '/S' -Wait
    if (-not (WaitFor 60 { -not (Test-Path "$dir\$app.exe") })) { throw 'az eltávolítás után is ott maradt a program' }
    Write-Host "  ok  ${name}: telepítő ablaka, csendes telepítés, indítás, frissítés, eltávolítás"
  } catch { Write-Host "  HIBA  ${name}: $_"; $script:bad++ }
  finally { Remove-Item $key -Recurse -Force -ErrorAction SilentlyContinue }
}
if (-not $Studio) { $Studio = Newest 'dist' }
if (-not $Gyar) { $Gyar = Newest 'dist-gyar' }
Try-Installer 'Táltos Gyár' $Gyar 'Taltos Gyar' 'Taltos Gyar' @('tgyar', 'tfal')
Try-Installer 'TaltosPLC Studio' $Studio 'TaltosPLC Studio' 'TaltosPLC Studio' @()
if ($bad) { exit 1 }
Write-Host 'Telepítők: minden rendben.'
