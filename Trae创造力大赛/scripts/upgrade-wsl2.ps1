# Upgrade Ubuntu from WSL1 to WSL2 (run as Administrator)
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  WSL1 -> WSL2 Upgrade" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

Write-Host "`n[1/2] Converting Ubuntu to WSL2..." -ForegroundColor Yellow
wsl --set-version Ubuntu 2

Write-Host "`n[2/2] Setting default to WSL2..." -ForegroundColor Yellow
wsl --set-default-version 2

Write-Host "`nCurrent status:" -ForegroundColor Green
wsl -l -v

Write-Host "`nDONE! Wait for Docker Desktop tray icon to turn green."
Write-Host "Press Enter to close"
Read-Host
