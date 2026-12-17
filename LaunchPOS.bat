@echo off
setlocal
title Rajainawa POS System

set "URL=https://rajainawa-resturant-pos.vercel.app"
if not "%~1"=="" set "URL=%~1"
set "CUSTOMER_X=1366"

set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" (
    echo Microsoft Edge was not found.
    pause
    exit /b 1
)

start "" "%EDGE%" --app="%URL%" --new-window --window-position=0,0 --window-size=1366,768 --kiosk-printing --no-first-run --user-data-dir="%LOCALAPPDATA%\RajainawaPOS\Cashier"
timeout /t 2 /nobreak >nul
start "" "%EDGE%" --app="%URL%/customer-display" --window-position=%CUSTOMER_X%,0 --window-size=1366,768 --no-first-run --user-data-dir="%LOCALAPPDATA%\RajainawaPOS\Cashier"
endlocal
