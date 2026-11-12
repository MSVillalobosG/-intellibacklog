@echo off
rem Intellibacklog - CARGA LOCAL DE DEMOSTRACION: lee 'Prueba correos' y deja los correos como casos en la plataforma (modo demostracion).
rem Solo LEE Outlook y escribe ..\frontend\.ingesta-local\correos.json. No envia nada a Supabase ni modifica correos.
rem Uso:  cargar-demo.cmd                         (compara con el Excel del repositorio si existe)
rem       cargar-demo.cmd "C:\ruta\Backlog.xlsx"  (Excel con la hoja 'Base SN1'; entre comillas si tiene espacios)
rem       cargar-demo.cmd sin-excel               (sin comparar con Base SN1)
rem Para guardar la salida:  cargar-demo.cmd > carga.txt 2>&1
setlocal EnableExtensions
chcp 65001 >nul
set "PYTHONIOENCODING=utf-8"
cd /d "%~dp0"
rem --- Python: primero el lanzador 'py', si no 'python'. No se instala nada aqui.
set "PY="
where py >nul 2>&1
if errorlevel 1 goto :probar_python
py -3 --version >nul 2>&1
if errorlevel 1 goto :probar_python
set "PY=py -3"
goto :python_listo
:probar_python
where python >nul 2>&1
if errorlevel 1 goto :sin_python
rem El acceso directo de Microsoft Store (WindowsApps\python.exe) existe pero no es Python: se descarta si falla.
python --version >nul 2>&1
if errorlevel 1 goto :sin_python
set "PY=python"
:python_listo

rem --- Comprobaciones previas de Outlook (solo informan; no cambian nada).
net session >nul 2>&1
if not errorlevel 1 echo AVISO: este CMD esta abierto como ADMINISTRADOR. Si Outlook no lo esta, la conexion fallara: abre CMD normal.
tasklist /fi "imagename eq OUTLOOK.EXE" 2>nul | find /i "OUTLOOK.EXE" >nul
if errorlevel 1 echo AVISO: Outlook clasico (OUTLOOK.EXE) no esta abierto. Abrelo y espera a que termine de cargar.
tasklist /fi "imagename eq olk.exe" 2>nul | find /i "olk.exe" >nul
if not errorlevel 1 echo AVISO: esta abierto el NUEVO Outlook (olk.exe). No tiene COM: usa Outlook clasico.
echo.

rem --- Excel de Base SN1 (opcional). Sin bloques entre parentesis: las rutas pueden tener '(1)'.
set "EXCEL=%~1"
if /i "%EXCEL%"=="sin-excel" goto :sin_excel
if not "%EXCEL%"=="" goto :revisar_excel
if exist "%~dp0..\exel\Backlog Soporte Aplicaciones (1).xlsx" set "EXCEL=%~dp0..\exel\Backlog Soporte Aplicaciones (1).xlsx"
if "%EXCEL%"=="" goto :sin_excel
:revisar_excel
if not exist "%EXCEL%" goto :excel_no_existe
echo Base SN1: "%EXCEL%" (leerlo tarda alrededor de un minuto)
echo.
%PY% "%~dp0conector.py" --demo-local --limite 10 --desde-dias 30 --base-sn1 "%EXCEL%"
goto :fin

:sin_excel
echo Base SN1: sin comparar (no se indico Excel).
echo.
%PY% "%~dp0conector.py" --demo-local --limite 10 --desde-dias 30
goto :fin

:excel_no_existe
echo ERROR: no existe el archivo "%EXCEL%".
exit /b 1

:fin
set "RC=%errorlevel%"
echo.
if "%RC%"=="0" echo Carga local terminada. Recarga la plataforma en el navegador. No se envio nada a Supabase.
if not "%RC%"=="0" echo La carga no se completo (codigo %RC%). Revisa el mensaje de arriba.
exit /b %RC%

:sin_python
echo.
echo ERROR: no se encontro Python 3 en este equipo (ni 'py' ni 'python').
echo Instala Python 3.10 o superior desde https://www.python.org/downloads/windows/
echo marcando 'Add python.exe to PATH', cierra esta ventana y vuelve a ejecutar este archivo.
exit /b 1
