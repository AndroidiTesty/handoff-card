@echo off
rem Runs all unit tests: test.cmd  (needs Node 18 or newer on PATH)
pushd "%~dp0"
where node >nul 2>nul || (echo Node 18 or newer is needed on PATH: https://nodejs.org/ & popd & exit /b 1)
node --test "test/*.test.js"
set RC=%ERRORLEVEL%
popd
exit /b %RC%
