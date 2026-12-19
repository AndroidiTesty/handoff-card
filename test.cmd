@echo off
rem Runs all unit tests: test.cmd  (Node 18+ from PATH; falls back to the team's portable Node if there is none)
pushd "%~dp0"
set "NODE=node"
where node >nul 2>nul || set "NODE=%~dp0..\..\..\..\..\tools\node22\node-v22.23.5-win-x64\node.exe"
"%NODE%" --test "test/*.test.js"
set RC=%ERRORLEVEL%
popd
exit /b %RC%
