@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "ROOT=%~dp0"
cd /d "%ROOT%"

set "PORT=8081"
set "HOST=localhost"
set "CLEAR_CACHE="
set "NO_PAUSE="
set "STOP_EXISTING="

:parse_args
if "%~1"=="" goto :args_done
if /I "%~1"=="--help" goto :usage
if /I "%~1"=="help" goto :usage
if /I "%~1"=="/?" goto :usage
if /I "%~1"=="--clear" set "CLEAR_CACHE=1"
if /I "%~1"=="clear" set "CLEAR_CACHE=1"
if /I "%~1"=="--lan" set "HOST=lan"
if /I "%~1"=="lan" set "HOST=lan"
if /I "%~1"=="--localhost" set "HOST=localhost"
if /I "%~1"=="localhost" set "HOST=localhost"
if /I "%~1"=="--stop-existing" set "STOP_EXISTING=1"
if /I "%~1"=="stop-existing" set "STOP_EXISTING=1"
if /I "%~1"=="--no-pause" set "NO_PAUSE=1"
shift /1
goto :parse_args

:args_done
echo.
echo ==========================================
echo  Local Scout Debug Server
echo ==========================================
echo Root: %ROOT%
echo Host: %HOST%
echo Port: %PORT%
if defined CLEAR_CACHE (
  echo Cache: clear before start
) else (
  echo Cache: reuse existing Metro cache
)
echo.

if not exist "%ROOT%package.json" (
  echo ERROR: package.json was not found. Run this file from the LocalScout root folder.
  goto :fail
)

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not available on PATH.
  goto :fail
)

if exist "%ROOT%scripts\metro-cache-guard.cjs" (
  node "%ROOT%scripts\metro-cache-guard.cjs"
  if errorlevel 1 (
    echo WARNING: Metro cache validation failed. Startup will continue.
  )
)

if not exist "%ROOT%node_modules" (
  echo node_modules was not found. Installing dependencies first...
  call npm install
  if errorlevel 1 goto :fail
)

call :setup_adb_reverse
if errorlevel 1 goto :fail

call :check_metro_status
if not errorlevel 1 (
  echo Existing Metro server is already running at http://127.0.0.1:%PORT%.
  call :start_prewarm
  goto :ready_done
)

call :handle_existing_port
if errorlevel 1 goto :fail

call :setup_adb_reverse
if errorlevel 1 goto :fail

set "EXPO_NO_TELEMETRY=1"
set "NODE_OPTIONS=--dns-result-order=ipv4first %NODE_OPTIONS%"
set "CMD=npx expo start --dev-client --host %HOST% --port %PORT%"
if defined CLEAR_CACHE set "CMD=%CMD% --clear"

call :start_prewarm

echo.
echo Starting Metro. Keep this window open while testing the debug APK.
echo Command: %CMD%
echo.
call %CMD%
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" goto :fail
goto :done

:setup_adb_reverse
set "ADB_EXE="
where adb >nul 2>nul
if not errorlevel 1 (
  for /f "delims=" %%A in ('where adb 2^>nul') do (
    set "ADB_EXE=%%A"
    goto :adb_found
  )
)

if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" (
  set "ADB_EXE=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
)

:adb_found
if not defined ADB_EXE (
  echo adb was not found. Skipping USB reverse setup.
  exit /b 0
)

"%ADB_EXE%" start-server >nul 2>nul
set "DEVICE_FOUND="
for /l %%I in (1,1,20) do (
  for /f "skip=1 tokens=1,2" %%A in ('"%ADB_EXE%" devices 2^>nul') do (
    if "%%B"=="device" set "DEVICE_FOUND=%%A"
  )
  if defined DEVICE_FOUND goto :device_ready
  ping -n 2 127.0.0.1 >nul
)

echo No authorized Android device is connected. Metro can still start, but the debug APK needs:
echo   adb reverse tcp:%PORT% tcp:%PORT%
exit /b 0

:device_ready
echo Connected device: !DEVICE_FOUND!
"%ADB_EXE%" reverse --remove tcp:%PORT% >nul 2>nul
"%ADB_EXE%" reverse tcp:%PORT% tcp:%PORT% >nul 2>nul
if errorlevel 1 (
  echo ERROR: adb reverse failed for tcp:%PORT%.
  exit /b 1
)

set "REVERSE_READY="
for /f "tokens=*" %%R in ('"%ADB_EXE%" reverse --list 2^>nul') do (
  echo %%R | findstr /C:"tcp:%PORT% tcp:%PORT%" >nul
  if not errorlevel 1 set "REVERSE_READY=1"
)

if not defined REVERSE_READY (
  echo ERROR: adb reverse did not verify for tcp:%PORT%.
  exit /b 1
)

echo USB reverse verified: phone tcp:%PORT% -^> laptop tcp:%PORT%
exit /b 0

:check_metro_status
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { $c=(Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:%PORT%/status' -TimeoutSec 2).Content; if($c -is [byte[]]){ $c=[Text.Encoding]::UTF8.GetString($c) }; if($c -like '*running*'){ exit 0 } } catch {}; exit 1" >nul 2>nul
exit /b %ERRORLEVEL%

:handle_existing_port
set "PORT_OWNER="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%PORT% .*LISTENING"') do (
  set "PORT_OWNER=%%P"
)

if not defined PORT_OWNER exit /b 0

echo Port %PORT% is already being used by process %PORT_OWNER%, but it is not Metro.
if defined STOP_EXISTING goto :stop_existing_port
if defined NO_PAUSE goto :stop_existing_port

choice /C YN /N /M "Stop the existing server on this port? [Y/N] "
if errorlevel 2 (
  echo Keeping the existing server. Start canceled.
  exit /b 1
)

:stop_existing_port
taskkill /PID %PORT_OWNER% /F >nul 2>nul
if errorlevel 1 (
  echo ERROR: Could not stop process %PORT_OWNER%.
  exit /b 1
)
ping -n 3 127.0.0.1 >nul
exit /b 0

:start_prewarm
echo Android debug bundle prewarm queued.
start "Local Scout bundle prewarm" /MIN "%ROOT%prewarm-debug-bundle.bat" %PORT%
exit /b 0

:usage
echo.
echo Local Scout Debug Server
echo.
echo Usage:
echo   start-debug-server.bat
echo     Starts Expo/Metro for the debug APK on port 8081 using USB localhost mode.
echo.
echo   start-debug-server.bat --clear
echo     Starts Expo/Metro after clearing the Metro cache.
echo.
echo   start-debug-server.bat --localhost
echo     Uses Expo localhost host mode. This is the default and is best with USB reverse.
echo.
echo   start-debug-server.bat --lan
echo     Uses LAN host mode instead of USB localhost mode.
echo.
echo   start-debug-server.bat --stop-existing
echo     Stops an existing process on port 8081 before starting Metro.
echo.
echo   start-debug-server.bat --clear --no-pause
echo     Options can be combined.
echo.
exit /b 0

:fail
echo.
echo ==========================================
echo  Debug server failed
echo ==========================================
echo Check the message above.
echo.
if not defined NO_PAUSE pause
exit /b 1

:done
echo.
echo Debug server stopped.
echo.
if not defined NO_PAUSE pause
exit /b 0

:ready_done
echo.
echo Debug server is ready.
echo Keep the existing Metro window open while testing the debug APK.
echo.
if not defined NO_PAUSE pause
exit /b 0
