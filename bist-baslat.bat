@echo off
REM BIST Portfoy Takip - cift tikla calistir.
REM Diger programlarla cakismayan ozel port (3888) kullanir.
setlocal enabledelayedexpansion
chcp 65001 >nul
cd /d "%~dp0"
set PORT=3888

echo ===================================================
echo           BIST PORTFOY TAKIP BASLATICI
echo ===================================================
echo.

REM Zaten calisiyorsa ve gercekten BIST uygulamasiysa sadece tarayiciyi ac
curl -s http://localhost:%PORT%/api/health 2>nul | findstr /i "bist-portfoy" >nul 2>&1
if !errorlevel! equ 0 (
  echo [OK] BIST Portfoy Takip zaten calisiyor. Tarayici aciliyor...
  goto :browser
)

REM Bagimliliklar eksikse kur
if not exist "node_modules" (
  echo [1/3] Ilk kurulum: paketler yukleniyor, biraz surebilir...
  call npm.cmd install
  if !errorlevel! neq 0 (
    echo Paket kurulumu basarisiz. Interneti kontrol edip tekrar deneyin.
    pause
    exit /b 1
  )
) else (
  echo [1/3] Paketler hazir.
)

REM .env yoksa ornekten olustur
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo [2/3] .env olusturuldu. AI ozellikleri icin GEMINI_API_KEY yazmayi unutmayin.
) else (
  echo [2/3] Ayarlar hazir.
)

REM Sunucuyu ayri (kucultulmus) pencerede baslat
echo [3/3] Sunucu baslatiliyor (Port: %PORT%)...
start "BIST Portfoy Takip" /min cmd /c "set PORT=%PORT%&& npx.cmd tsx server.ts"

REM Acilmasini bekle (en fazla ~40 sn)
echo Sunucunun hazir olmasi bekleniyor...
for /L %%i in (1,1,40) do (
  curl -s http://localhost:%PORT%/api/health 2>nul | findstr /i "bist-portfoy" >nul 2>&1
  if !errorlevel! equ 0 goto :browser
  ping 127.0.0.1 -n 2 >nul
)

echo.
echo Sunucu acilamadi. Gorev cubugundaki "BIST Portfoy Takip" penceresindeki hataya bakin.
pause
exit /b 1

:browser
if not defined SKIP_BROWSER (
  start "" "http://localhost:%PORT%/"
)
echo.
echo ===================================================
echo [BASARILI] BIST Portfoy Takip calisiyor:
echo   http://localhost:%PORT%/
echo ===================================================
echo Kapatmak icin gorev cubugundaki "BIST Portfoy Takip" penceresini kapatabilirsiniz.
echo.
ping 127.0.0.1 -n 4 >nul
endlocal
