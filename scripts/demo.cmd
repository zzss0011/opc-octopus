@echo off
rem OPC Octopus - local demo wrapper (works around the default PowerShell execution policy)
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0demo.ps1" %*
