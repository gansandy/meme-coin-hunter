@echo off
chcp 65001 >nul
cd /d "%~dp0.."
echo.
echo === Meme Coin Hunter: Setup ===
echo.
if not exist "node_modules" (
  echo Menginstal dependensi ^(sekali saja, butuh internet^)...
  call npm install
  if errorlevel 1 (
    echo GAGAL install. Pastikan internet nyala, lalu jalankan lagi.
    pause
    exit /b 1
  )
)
call npm run setup
pause
