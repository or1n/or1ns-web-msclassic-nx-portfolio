@echo off
title MSClassic Cash Portfolio
cd /d "%~dp0"
if /i not "%~1"=="/noopen" start "" http://localhost:8766
node server.mjs
pause

