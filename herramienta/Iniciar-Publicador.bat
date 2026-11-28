@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Asi Funciona Publicador (demo para TikTok)
echo Pega las credenciales del Sandbox desde developers.tiktok.com (no se guardan en ningun archivo).
set /p TIKTOK_CLIENT_KEY=Client key: 
set /p TIKTOK_CLIENT_SECRET=Client secret: 
set TIKTOK_TOKENS=%~dp0tiktok-tokens.json
cls
echo Publicador listo en http://localhost:8765  (cierra esta ventana para apagarlo)
start "" http://localhost:8765
python publicador_web.py
pause
