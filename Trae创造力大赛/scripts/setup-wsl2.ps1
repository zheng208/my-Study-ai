# WSL2 + Docker Desktop install script (run as Administrator)
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  WSL2 + Docker Desktop Installer" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# 1. Install WSL
Write-Host "`n[1/3] Installing WSL2..." -ForegroundColor Yellow
wsl --install --no-launch 2>&1

if ($LASTEXITCODE -ne 0) {
    Write-Host "  wsl --install failed, using dism fallback..."
    dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart
    dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart
}

Write-Host "  WSL command done"

# 2. Install Ubuntu
Write-Host "`n[2/3] Installing Ubuntu..." -ForegroundColor Yellow
$wslList = wsl -l -v 2>&1
if ($wslList -notmatch "Ubuntu") {
    wsl --install -d Ubuntu 2>&1
    Write-Host "  Ubuntu installed. Set username/password in popup."
} else {
    Write-Host "  Ubuntu already exists, skip"
}

# 3. Set WSL2 default
Write-Host "`n[3/3] Setting WSL2 as default..." -ForegroundColor Yellow
wsl --set-default-version 2

Write-Host "`n========================================" -ForegroundColor Green
Write-Host "  DONE!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "IMPORTANT:"
Write-Host "  1. Reboot if prompted"
Write-Host "  2. Open Docker Desktop after reboot"
Write-Host "  3. Wait for green tray icon"
Write-Host ""
Write-Host "Verify with:"
Write-Host "  wsl --list --verbose"
Write-Host "  docker version"

Read-Host "`nPress Enter to close"
