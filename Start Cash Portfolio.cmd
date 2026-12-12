@echo off
title MSClassic NX Portfolio
rem The app lives in the MSClassic hub (port 8770): open its page, then start the hub.
if /i not "%~1"=="/noopen" start "" http://localhost:8770/nx-portfolio/
call "%~dp0..\hub\Start MSClassic Hub.cmd" /noopen
