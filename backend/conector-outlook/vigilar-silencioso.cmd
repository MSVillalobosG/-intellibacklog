@echo off
rem Intellibacklog - vigilancia SIN ventana (la lanza vigilar-oculto.vbs al iniciar sesion). Escribe en vigilancia.log.
rem Si el programa se cae por un error inesperado, se reinicia a los 60 s. Si el token es rechazado (codigo 4) no insiste.
setlocal EnableExtensions
chcp 65001 >nul
set "PYTHONIOENCODING=utf-8"
cd /d "%~dp0"
if exist "config-local.cmd" call "config-local.cmd"
if not defined INGEST_URL exit /b 1
if not defined INGEST_TOKEN exit /b 1
:inicio
python conector.py --vigilar --log vigilancia.log
if %ERRORLEVEL% EQU 4 exit /b 4
timeout /t 60 /nobreak >nul
goto :inicio
