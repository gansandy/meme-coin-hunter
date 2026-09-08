# Daftarkan Meme Coin Hunter agar jalan otomatis saat login Windows.
# Jalankan dari PowerShell: powershell -ExecutionPolicy Bypass -File "scripts\install-autostart.ps1"

$root = Split-Path -Parent $PSScriptRoot
$startBat = Join-Path $root "scripts\start.bat"

$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$startBat`"" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName "MemeCoinHunter" -Action $action -Trigger $trigger -Settings $settings -Description "Bot pemburu meme coin (paper trading)" -Force

Write-Host "Selesai. Bot akan otomatis jalan tiap kali login Windows."
Write-Host "Hapus dengan: Unregister-ScheduledTask -TaskName MemeCoinHunter"
