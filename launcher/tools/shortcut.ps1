# Asztali parancsikon létrehozása a TaltosPLC Studio indítóhoz
$toolsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop 'TaltosPLC Studio.lnk'
$sh = New-Object -ComObject WScript.Shell
$s = $sh.CreateShortcut($lnk)
$s.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$s.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $toolsDir 'launch.ps1') + '"'
$s.WorkingDirectory = Split-Path -Parent $toolsDir
$s.IconLocation = (Join-Path $toolsDir 'icon.ico') + ',0'
$s.Description = 'TaltosPLC Studio'
$s.WindowStyle = 7
$s.Save()
Write-Host "Kész: $lnk"
