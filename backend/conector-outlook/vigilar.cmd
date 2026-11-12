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
where python >nul 2>&1
if errorlevel 1 (
  echo No se encontro Python en el PATH. Instalalo desde python.org y marca "Add to PATH".
  pause
  exit /b 1
)
python conector.py --vigilar %*
echo.
echo La vigilancia se detuvo. Revisa el mensaje de arriba.
pause
exit /b 0
:sin_config
echo Falta la configuracion. Crea config-local.cmd junto a vigilar.cmd con INGEST_URL e INGEST_TOKEN (ver las instrucciones al inicio de vigilar.cmd).
pause
exit /b 1
