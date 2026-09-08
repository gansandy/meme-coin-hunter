@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title Meme Coin Hunter (LAPTOP)
echo.
echo  ===================================================================
echo   PERHATIAN: sejak 3 Sep 2026 bot PRODUKSI berjalan DI SERVER
echo   162.243.55.229 (layanan systemd "memecoinhunter").
echo   Menjalankan bot di laptop BERSAMAAN akan mengganggu Telegram
echo   (satu token) dan kuota GMGN (satu kunci).
echo   Jalankan di laptop HANYA bila layanan di server sudah dimatikan.
echo  ===================================================================
echo.
set /p JAWAB=Ketik YA lalu Enter untuk tetap menjalankan bot di laptop:
if /i not "%JAWAB%"=="YA" (
  echo Dibatalkan. Dashboard server: http://162.243.55.229:8787
  pause
  exit /b 0
)
echo Meme Coin Hunter berjalan di LAPTOP. JANGAN tutup jendela ini.
echo Dashboard: http://127.0.0.1:8787
echo Tekan Ctrl+C dua kali untuk berhenti.
:loop
call npm start
echo.
echo Bot berhenti (crash/error). Restart otomatis dalam 5 detik... Tutup jendela ini untuk batal.
timeout /t 5 /nobreak >nul
goto loop
