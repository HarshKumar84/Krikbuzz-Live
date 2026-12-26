@echo off
cd /d "%~dp0"
where npm >nul 2>&1 || (echo Install Node.js 24 and reopen this file. & pause & exit /b 1)
if not exist .env copy .env.example .env
echo Check that MongoDB is running or edit MONGODB_URI in .env.
if not exist node_modules call npm ci
if errorlevel 1 goto end
call npm run dev
:end
pause
