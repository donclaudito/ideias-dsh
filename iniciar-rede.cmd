@echo off
chcp 65001 >nul
title Ideias - rede local
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js nao encontrado. Instale em https://nodejs.org e tente de novo.
  echo.
  pause
  exit /b 1
)
echo.
echo  Abrindo o app para a rede local.
echo  O celular precisa estar no mesmo Wi-Fi deste computador.
echo.
node servidor.mjs --lan %*
if errorlevel 1 pause
