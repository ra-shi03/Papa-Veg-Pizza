@echo off
setlocal

rem Stop any old tunnel that is still using port 1080
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":1080 .*LISTENING"') do taskkill /f /pid %%p >nul 2>&1

rem Start the tunnel. Type the server password in the new window and leave it open.
start "PetPooja tunnel - keep open" cmd /k ssh -D 1080 -N -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes root@187.127.155.17

rem Wait until the tunnel is ready (up to 2 minutes), then open Chrome
echo Waiting for the tunnel. Enter the password in the other window...
set /a tries=0
:wait
netstat -ano | findstr /r /c:":1080 .*LISTENING" >nul && goto ready
set /a tries+=1
if %tries% geq 120 (
  echo Tunnel did not start. Check the password and try again.
  pause
  exit /b 1
)
timeout /t 1 >nul
goto wait

:ready
set "CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
start "" "%CHROME%" --proxy-server="socks5://127.0.0.1:1080" --user-data-dir="C:\temp\chrome-petpooja" https://api.ipify.org
