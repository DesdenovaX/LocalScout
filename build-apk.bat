@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "ROOT=%~dp0"
cd /d "%ROOT%"

set "BUILD_TYPE="
set "GRADLE_TASK="
set "APK_PATH="
set "ARCHS=arm64-v8a"
set "NO_PAUSE="
set "NO_INSTALL="
set "CLEAN_BUILD="
set "BUILD_TYPE_ARG="

:parse_args
if "%~1"=="" goto args_done
if /I "%~1"=="--help" goto usage
if /I "%~1"=="help" goto usage
if /I "%~1"=="/?" goto usage
if /I "%~1"=="--no-pause" set "NO_PAUSE=1"
if /I "%~1"=="--no-install" set "NO_INSTALL=1"
if /I "%~1"=="--clean" set "CLEAN_BUILD=1"
if /I "%~1"=="clean" set "CLEAN_BUILD=1"
if /I "%~1"=="all" set "ARCHS=armeabi-v7a,arm64-v8a,x86,x86_64"
if /I "%~1"=="x86_64" set "ARCHS=x86_64"
if /I "%~1"=="arm64-v8a" set "ARCHS=arm64-v8a"
if /I "%~1"=="preview" set "BUILD_TYPE_ARG=Preview"
if /I "%~1"=="--preview" set "BUILD_TYPE_ARG=Preview"
if /I "%~1"=="debug" set "BUILD_TYPE_ARG=Debug"
if /I "%~1"=="--debug" set "BUILD_TYPE_ARG=Debug"
shift /1
goto parse_args

:args_done
if defined BUILD_TYPE_ARG (
  set "BUILD_TYPE=%BUILD_TYPE_ARG%"
) else (
  call :choose_build_type
)
call :configure_build_type

echo.
echo ==========================================
echo  Local Scout APK Builder
echo ==========================================
echo Root: %ROOT%
echo Build: %BUILD_TYPE%
echo Architectures: %ARCHS%
if /I "%BUILD_TYPE%"=="Debug" (
  echo Note: Debug APK is for diagnostics. It is debuggable and may need Metro/USB for normal use.
) else (
  echo Note: Preview APK is the standalone testing build.
)
echo.

if not exist "%ROOT%package.json" (
  echo ERROR: package.json was not found. Run this file from the LocalScout root folder.
  goto fail
)

if not exist "%ROOT%android\gradlew.bat" (
  echo ERROR: android\gradlew.bat was not found.
  goto fail
)

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not available on PATH.
  goto fail
)

if not exist "%ROOT%node_modules" (
  echo node_modules was not found. Installing dependencies first...
  call npm install
  if errorlevel 1 goto fail
)

if /I "%BUILD_TYPE%"=="Debug" (
  set "NODE_ENV=development"
) else (
  set "NODE_ENV=production"
)
set "EXPO_NO_TELEMETRY=1"

echo.
echo Running TypeScript check...
call npm run typecheck
if errorlevel 1 goto fail

echo.
echo Building APK. This can take a long time...
pushd "%ROOT%android"
if defined CLEAN_BUILD (
  echo Cleaning stale native and generated build artifacts first...
  if exist "build\generated\autolinking" rmdir /S /Q "build\generated\autolinking"
  if exist "app-build\generated\autolinking" rmdir /S /Q "app-build\generated\autolinking"
  call gradlew.bat :app:clean --console=plain
  if errorlevel 1 (
    popd
    goto fail
  )
)
call gradlew.bat %GRADLE_TASK% -PreactNativeArchitectures=%ARCHS% --console=plain
set "BUILD_RESULT=%ERRORLEVEL%"
popd

if not "%BUILD_RESULT%"=="0" goto fail

if not exist "%APK_PATH%" (
  echo ERROR: Build finished, but APK was not found:
  echo %APK_PATH%
  goto fail
)

echo.
echo ==========================================
echo  APK created successfully
echo ==========================================
echo %APK_PATH%
for %%F in ("%APK_PATH%") do echo Size: %%~zF bytes
echo.

if defined NO_INSTALL goto done
call :find_adb
if not defined ADB_EXE (
  echo adb was not found. APK is ready, but automatic install is skipped.
  goto done
)

set "DEVICE_FOUND="
for /f "skip=1 tokens=1,2" %%A in ('"%ADB_EXE%" devices') do (
  if "%%B"=="device" set "DEVICE_FOUND=%%A"
)

if not defined DEVICE_FOUND (
  echo No authorized Android device is connected. APK is ready, but install is skipped.
  goto done
)

echo Connected device: %DEVICE_FOUND%
choice /C YN /N /M "Install this APK on the connected phone now? [Y/N] "
if errorlevel 2 goto done

echo.
echo Installing APK...
"%ADB_EXE%" install -r "%APK_PATH%"
if errorlevel 1 goto fail

echo.
echo Install completed.
goto done

:find_adb
where adb >nul 2>nul
if not errorlevel 1 (
  for /f "delims=" %%A in ('where adb 2^>nul') do (
    set "ADB_EXE=%%A"
    goto :eof
  )
)

if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" (
  set "ADB_EXE=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
)
goto :eof

:usage
echo.
echo Local Scout APK Builder
echo.
echo Usage:
echo   build-apk.bat
echo     Asks whether to build Preview or Debug for arm64-v8a and offers to install it.
echo.
echo   build-apk.bat preview
echo     Builds the standalone preview APK for arm64-v8a.
echo.
echo   build-apk.bat debug
echo     Builds the debuggable APK for diagnostics.
echo.
echo   build-apk.bat preview all
echo     Builds a larger multi-architecture preview APK.
echo.
echo   build-apk.bat preview x86_64 --no-install --no-pause
echo     Builds the optimized standalone APK for an x86_64 emulator.
echo.
echo   build-apk.bat debug all
echo     Builds a larger multi-architecture debug APK.
echo.
echo   build-apk.bat --no-pause
echo     Same as default, but does not pause before exit.
echo.
echo   build-apk.bat preview --no-install
echo     Builds the APK without offering to install it.
echo.
echo   build-apk.bat debug --clean
echo     Cleans stale native/generated artifacts before building. Use after a package rename.
echo.
echo Options can be combined, for example:
echo   build-apk.bat debug all --clean --no-pause
echo.
exit /b 0

:choose_build_type
echo.
echo Choose APK type:
echo   P = Preview  standalone testing APK
echo   D = Debug    debuggable APK for Codex/ADB diagnostics
echo.
choice /C PD /N /M "Build Preview or Debug? [P/D] "
if errorlevel 2 (
  set "BUILD_TYPE=Debug"
) else (
  set "BUILD_TYPE=Preview"
)
goto :eof

:configure_build_type
if /I "%BUILD_TYPE%"=="Debug" (
  set "GRADLE_TASK=:app:assembleDebug"
  set "APK_PATH=%ROOT%android\app-build\outputs\apk\debug\app-debug.apk"
  goto :eof
)
set "BUILD_TYPE=Preview"
set "GRADLE_TASK=:app:assemblePreview"
set "APK_PATH=%ROOT%android\app-build\outputs\apk\preview\app-preview.apk"
goto :eof

:fail
echo.
echo ==========================================
echo  Build failed
echo ==========================================
echo Check the error above. No new APK was installed.
echo.
if not defined NO_PAUSE pause
exit /b 1

:done
echo.
echo Done.
echo.
if not defined NO_PAUSE pause
exit /b 0
