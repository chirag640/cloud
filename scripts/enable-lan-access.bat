@echo off
title HomeVault iPhone LAN Access Setup
echo Requesting Administrator privileges...
powershell -Command "Start-Process powershell -Verb RunAs -ArgumentList '-NoExit -ExecutionPolicy Bypass -File \"%~dp0enable-lan-access.ps1\"'"
