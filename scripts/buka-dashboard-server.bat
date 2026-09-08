@echo off
chcp 65001 >nul
title Dashboard Meme Coin Hunter (server)
echo Membuka terowongan SSH ke server 162.243.55.229 ...
echo Dashboard server akan tersedia di http://127.0.0.1:8790
echo (port 8790 dipakai agar tidak bentrok dengan bot laptop di 8787)
echo.
echo JANGAN tutup jendela ini selama dashboard dipakai. Tekan Ctrl+C untuk memutus.
echo.
start "" /min cmd /c "timeout /t 3 >nul && start "" http://127.0.0.1:8790"
ssh -i "%USERPROFILE%\.ssh\claude_key" -o ServerAliveInterval=30 -N -L 8790:127.0.0.1:8787 root@162.243.55.229
echo.
echo Terowongan terputus. Tekan tombol apa saja untuk menutup.
pause >nul
