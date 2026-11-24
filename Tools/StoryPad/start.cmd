@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
node server.mjs %*
if errorlevel 1 (
  echo.
  echo StoryPad exited with an error. Press any key to close.
  pause >nul
)
endlocal
