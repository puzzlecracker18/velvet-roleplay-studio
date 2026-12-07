@echo off
pushd %~dp0
if not exist node_modules (
    echo Installing dependencies...
    call npm install
)
if not exist dist (
    echo Building UI...
    call npm run build
)
echo Starting Velvet Roleplay Studio on http://127.0.0.1:3847 ...
start /b "" cmd /c "ping -n 3 127.0.0.1 >nul && start http://127.0.0.1:3847"
call npm start
pause
popd
