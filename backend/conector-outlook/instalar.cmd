@echo off
rem Intellibacklog - instala las dependencias del conector de Outlook (pywin32). Solo CMD, sin usar otra consola.
rem Uso:  instalar.cmd
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
echo === Intellibacklog: instalacion del conector de Outlook ===
echo Carpeta: "%~dp0"
echo.
rem --- Python: primero el lanzador 'py', si no 'python'. No se instala nada aqui.
rem Si config-local.cmd define PY (por ejemplo  set "PY=py -3.13" ), se usa ese Python y no se busca otro.
if exist "config-local.cmd" call "config-local.cmd"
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
rem El acceso directo de Microsoft Store (WindowsApps\python.exe) existe pero no es Python: se descarta si falla.
python --version >nul 2>&1
if errorlevel 1 goto :sin_python
set "PY=python"
:python_listo
echo Python encontrado:
%PY% --version
echo.
echo Se instalara desde PyPI (internet) para tu usuario de Windows, sin permisos de administrador:
type "%~dp0requirements.txt"
echo.
echo No se instala ningun otro programa. Pulsa una tecla para continuar o cierra la ventana para cancelar.
pause >nul
%PY% -m pip install --user --disable-pip-version-check -r "%~dp0requirements.txt"
if errorlevel 1 goto :fallo_pip
echo.
echo Comprobando que pywin32 carga correctamente...
%PY% -c "import win32com.client; print('pywin32 OK')"
if errorlevel 1 goto :fallo_import
echo.
echo INSTALACION CORRECTA. Siguiente paso:  diagnostico.cmd
exit /b 0

:fallo_pip
echo.
echo ERROR: pip no pudo instalar las dependencias. Si estas en la red corporativa, puede ser el proxy:
echo revisa el mensaje de arriba y consulta con soporte para habilitar el acceso a pypi.org.
exit /b 1

:fallo_import
echo.
echo ERROR: pywin32 se instalo pero no carga. Cierra esta ventana, abre una nueva de CMD y vuelve a ejecutar instalar.cmd.
exit /b 1

:sin_python
echo.
echo ERROR: no se encontro Python 3 en este equipo (ni 'py' ni 'python').
echo Instala Python 3.10 o superior desde https://www.python.org/downloads/windows/
echo marcando 'Add python.exe to PATH', cierra esta ventana y vuelve a ejecutar este archivo.
exit /b 1
