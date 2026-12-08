@echo off
rem Telemark training (fork): updates the game, then starts it and opens it in the browser.
rem Close this window to stop the game.
title Telemark training
cd /d "%~dp0"
git pull --ff-only
call pnpm install --frozen-lockfile
call pnpm dev --open
pause
