@echo off
setlocal
cd /d "%~dp0"
title VitalVolt - Demonstracao
set "PORT=3000"
set "DB_PATH=data/demo.db"
set "BASE_URL=http://localhost:3000"
set "NODE=%~dp0.vitalvolt-runtime\node.exe"

if not exist "%NODE%" (
    where node.exe >nul 2>&1
    if errorlevel 1 (
        echo Node.js indisponivel. Instale o Node.js LTS e abra este arquivo novamente.
        goto :failed
    )
    set "NODE=node.exe"
)

if not exist "node_modules\express\package.json" (
    echo Dependencias indisponiveis. Execute npm ci na pasta do projeto.
    goto :failed
)

call :check_panel
if not errorlevel 1 goto :open_browser

if not exist "%DB_PATH%" (
    "%NODE%" scripts\seed.js
    if errorlevel 1 goto :failed
)

start "VitalVolt - Servidor" "%NODE%" src\server.js
echo Aguardando o painel ficar pronto...
for /l %%i in (1,1,8) do (
    call :check_panel
    if not errorlevel 1 goto :start_simulator
    "%NODE%" -e "setTimeout(() => {}, 500)"
)
echo O painel nao respondeu. Verifique a janela do servidor e a porta 3000.
goto :failed

:start_simulator
start "VitalVolt - Simulador" "%NODE%" scripts\simulate.js --url "%BASE_URL%" --loop

:open_browser
start "" "%BASE_URL%"
exit /b 0

:check_panel
"%NODE%" -e "fetch(process.env.BASE_URL + '/api/auth/demo-accounts', { signal: AbortSignal.timeout(1000) }).then(r => r.json()).then(body => { if (typeof body.enabled !== 'boolean') process.exitCode = 1; }).catch(() => { process.exitCode = 1; });" >nul 2>&1
exit /b %errorlevel%

:failed
pause
exit /b 1
