# ITV-ScrapeDaemon — watchdog auto-reparateur (idempotent, < 2 s si tout va bien)
# Appele par le Planificateur de taches toutes les 10 min + au demarrage de session.
# Garantit : Chrome debug (9222) vivant + daemon scrape-jobs vivant.
$ErrorActionPreference = 'SilentlyContinue'
$logFile = 'D:\itvision\data\daemon-watchdog.log'
if (-not (Test-Path 'D:\itvision\data')) { New-Item -ItemType Directory -Path 'D:\itvision\data' | Out-Null }
function Log($msg) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg" | Out-File -Append -FilePath $logFile -Encoding utf8 }

# 1. Chrome debug vivant ?
$chromeUp = $false
try { $null = Invoke-RestMethod -Uri 'http://localhost:9222/json/version' -TimeoutSec 4; $chromeUp = $true } catch {}
if (-not $chromeUp) {
  Start-Process 'chrome.exe' -ArgumentList "--remote-debugging-port=9222 --user-data-dir=`"$env:USERPROFILE\chrome-1688`""
  Log 'chrome debug relance (port 9222 ne repondait pas)'
  Start-Sleep -Seconds 5
}

# 2. Daemon vivant ? (un node.exe avec daemon.js dans sa ligne de commande)
$daemon = Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -match 'daemon\.js' } |
  Select-Object -First 1
if (-not $daemon) {
  Start-Process 'node.exe' -ArgumentList 'scripts\1688\daemon.js' -WorkingDirectory 'D:\itvision' -WindowStyle Hidden
  Log 'daemon scrape-jobs relance (aucun process node daemon.js)'
}
# Sinon : rien — le daemon tourne, sortie silencieuse et rapide.
