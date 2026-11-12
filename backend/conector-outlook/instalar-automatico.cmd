@echo off
rem Intellibacklog - hace que el conector arranque SOLO, sin ventana, cada vez que inicias sesion en Windows.
rem No pide permisos de administrador: pone un acceso en tu carpeta de Inicio. Requiere config-local.cmd en esta carpeta.
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
if not exist "config-local.cmd" goto :sin_config
set "INICIO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
> "%INICIO%\Intellibacklog-conector.vbs" echo CreateObject("WScript.Shell").Run "wscript.exe ""%~dp0vigilar-oculto.vbs""", 0, False
start "" wscript.exe "%~dp0vigilar-oculto.vbs"
echo.
echo Listo. El conector ya esta corriendo en segundo plano y arrancara solo cada vez que inicies sesion.
echo Registro: %~dp0vigilancia.log  (se ve con:  type vigilancia.log)
echo Para quitarlo: desinstalar-automatico.cmd
pause
exit /b 0
:sin_config
echo Falta config-local.cmd junto a este archivo (con INGEST_URL e INGEST_TOKEN). Crealo primero; ver el README.
pause
exit /b 1
