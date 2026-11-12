@echo off
rem Intellibacklog - quita el arranque automatico y detiene el conector que corre en segundo plano.
setlocal EnableExtensions
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Intellibacklog-conector.vbs" >nul 2>&1
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*conector.py*--vigilar*' -or $_.CommandLine -like '*vigilar-silencioso.cmd*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo Listo: el conector ya no arranca solo y se detuvo el que estaba en segundo plano.
pause
