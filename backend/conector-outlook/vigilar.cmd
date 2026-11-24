@echo off
rem Intellibacklog - VIGILANCIA de la carpeta 'Prueba correos': queda corriendo y envia cada correo nuevo a la plataforma.
rem Requiere Outlook clasico abierto en esta misma sesion de Windows. Para detenerla: ctrl+C o cerrar la ventana.
rem Configuracion: crea (una sola vez) el archivo config-local.cmd junto a este, con estas dos lineas:
rem     set "INGEST_URL=https://TU-PROYECTO.supabase.co/functions/v1/ingest-email"
rem     set "INGEST_TOKEN=el-valor-de-INGEST_TOKEN"
rem config-local.cmd contiene el token: no lo compartas ni lo subas a ningun sitio (esta excluido de Git).
setlocal EnableExtensions
chcp 65001 >nul
set "PYTHONIOENCODING=utf-8"
cd /d "%~dp0"
if exist "config-local.cmd" call "config-local.cmd"
if not defined INGEST_URL goto :sin_config
if not defined INGEST_TOKEN goto :sin_config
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
%PY% --version
%PY% conector.py --vigilar %*
echo.
echo La vigilancia se detuvo. Revisa el mensaje de arriba.
pause
exit /b 0
:sin_config
echo Falta la configuracion. Crea config-local.cmd junto a vigilar.cmd con INGEST_URL e INGEST_TOKEN (ver las instrucciones al inicio de vigilar.cmd).
pause
exit /b 1
:sin_python
echo No se encontro Python 3 (ni 'py' ni 'python'). Instalalo desde python.org marcando "Add python.exe to PATH" y ejecuta instalar.cmd.
pause
exit /b 1
