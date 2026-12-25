@echo off
title MSClassic NX Portfolio
rem The app lives in the MSClassic hub (port 8770): start the hub; it opens the page once it answers.
set "PAGE=nx-portfolio"
if /i "%~1"=="/noopen" set "PAGE=/noopen"
call "%~dp0..\hub\Start MSClassic Hub.cmd" %PAGE%
