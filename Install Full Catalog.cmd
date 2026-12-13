@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PATH=%PATH%;%USERPROFILE%\.bun\bin"
where bun >nul 2>nul || goto setup
if not exist node_modules\ goto setup
bun apps\api\src\domains\ingest\install-cli.ts
set "result=%ERRORLEVEL%"
goto finish
:setup
echo Complete the native app setup in README.md, then open this installer again.
set "result=1"
:finish
pause
exit /b %result%
