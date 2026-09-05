@echo off
setlocal EnableExtensions

set "PORT=8081"
if not "%~1"=="" set "PORT=%~1"

echo Waiting for Metro on port %PORT%...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$hosts=@('localhost','127.0.0.1','[::1]'); $out=Join-Path $env:TEMP 'localscout-debug-android.bundle'; for($i=0; $i -lt 120; $i++){ foreach($h in $hosts){ $status='http://'+$h+':%PORT%/status'; $bundle='http://'+$h+':%PORT%/index.bundle?platform=android&dev=true&minify=false&modulesOnly=false&runModule=true'; try { $s=(Invoke-WebRequest -UseBasicParsing $status -TimeoutSec 2).Content; if($s -is [byte[]]){ $s=[Text.Encoding]::UTF8.GetString($s) }; if($s -like '*running*'){ Write-Host ('Metro is running at '+$status+'. Prewarming Android debug bundle...'); Invoke-WebRequest -UseBasicParsing $bundle -OutFile $out -TimeoutSec 180 | Out-Null; Write-Host 'Android debug bundle is warm.'; exit 0 } } catch {} }; Start-Sleep -Seconds 1 }; Write-Host 'Metro did not become ready in time.'; exit 1"
exit /b %ERRORLEVEL%
