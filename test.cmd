@echo off
rem Runs all unit tests with the portable Node (no global install): test.cmd
pushd "%~dp0"
"..\..\..\..\..\tools\node22\node-v22.23.5-win-x64\node.exe" --test "test/*.test.js"
set RC=%ERRORLEVEL%
popd
exit /b %RC%
