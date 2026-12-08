@echo off
title Corsia Centrale - aggiornamento
cd /d "%~dp0"
node --use-system-ca scripts\update.mjs
pause
