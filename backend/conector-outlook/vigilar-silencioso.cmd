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
rem --- Python: el mismo que usa instalar.cmd (primero el lanzador 'py -3', si no 'python'), para que pywin32 este instalado
rem     en ese mismo Python aunque se haya cambiado de version. Se descarta el acceso directo de Microsoft Store si no responde.
rem Si config-local.cmd define PY (por ejemplo  set "PY=py -3.13" ), se usa ese Python y no se busca otro.
if defined PY goto :python_listo
where py >nul 2>&1
if errorlevel 1 goto :probar_python
py -3 --version >nul 2>&1
if errorlevel 1 goto :probar_python
set "PY=py -3"
goto :python_listo
:probar_python
where python >nul 2>&1
if errorlevel 1 goto :sin_python
python --version >nul 2>&1
if errorlevel 1 goto :sin_python
set "PY=python"
:python_listo
:inicio
%PY% conector.py --vigilar --log vigilancia.log
if %ERRORLEVEL% EQU 4 exit /b 4
timeout /t 60 /nobreak >nul
goto :inicio
:sin_python
exit /b 1
