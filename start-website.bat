@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get the LTS version from https://nodejs.org & pause & exit /b 1)
if not exist .env (copy .env.example .env >nul & echo A file called .env was made. Fill in your MySQL details in Notepad, save it, then close Notepad. & start /wait notepad .env)
if not exist node_modules call npm install || (pause & exit /b 1)
call npm run setup || (pause & exit /b 1)
start "" http://localhost:8000/admin
node server.js
pause
