@echo off
title Corsia Centrale
cd /d "%~dp0"
if not exist "data\products.json" (
  echo Primo avvio: scarico le offerte Lidl...
  node --use-system-ca scripts\update.mjs
)
start "" http://localhost:5173
node --use-system-ca server.mjs
pause
