# No Russia Songs for Spotify — uninstall (Windows)
#   iwr -useb https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main/uninstall.ps1 | iex
& {
  try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
  Write-Host ''
  Write-Host '=== No Russia Songs для Spotify: видалення ===' -ForegroundColor Cyan
  $spice = Join-Path $env:LOCALAPPDATA 'spicetify\spicetify.exe'
  if (-not (Test-Path $spice)) { $c = Get-Command spicetify -ErrorAction SilentlyContinue; if ($c) { $spice = $c.Source } }
  if (-not (Test-Path $spice)) { Write-Host 'Spicetify не знайдено — схоже, нічого видаляти.' -ForegroundColor Yellow; return }
  Get-Process -Name Spotify -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
  & $spice config extensions norussiasongs.js- 2>&1 | Out-Null
  Remove-Item (Join-Path $env:APPDATA 'spicetify\Extensions\norussiasongs.js') -Force -ErrorAction SilentlyContinue
  & $spice restore 2>&1 | Out-Host
  Write-Host ''
  Write-Host 'Готово. Spotify знову звичайний.' -ForegroundColor Green
}
