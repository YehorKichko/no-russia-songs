# No Russia Songs for Spotify — installer for Windows
# Usage (PowerShell, NOT as administrator):
#   iwr -useb https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main/install.ps1 | iex

& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
  try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

  $Repo = 'https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main'
  function Say([string]$m, [string]$c = 'White') { Write-Host $m -ForegroundColor $c }
  function Fail([string]$m) { throw [System.Exception]::new("NRS:$m") }

  try {
    Say ''
    Say '=== No Russia Songs для Spotify: встановлення ===' 'Cyan'
    Say ''

    $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if ($isAdmin) {
      Fail "PowerShell запущено від імені адміністратора, а Spicetify так не працює.`nЗакрийте це вікно, відкрийте PowerShell звичайним способом (Пуск → PowerShell → Enter) і вставте команду ще раз."
    }

    $spotifyDir = Join-Path $env:APPDATA 'Spotify'
    if (-not (Test-Path (Join-Path $spotifyDir 'Spotify.exe'))) {
      if (Get-AppxPackage -Name '*Spotify*' -ErrorAction SilentlyContinue) {
        Fail "Встановлено Spotify з Microsoft Store — ця версія не підходить.`nВидаліть її (Параметри → Програми → Spotify → Видалити),`nпоставте Spotify з сайту spotify.com/download і вставте команду ще раз."
      }
      Fail "Spotify не знайдено.`nПоставте його з сайту spotify.com/download, увійдіть до облікового запису й вставте команду ще раз."
    }
    if (-not (Test-Path (Join-Path $spotifyDir 'prefs'))) {
      Fail "Спершу відкрийте Spotify, увійдіть до облікового запису й побудьте в ньому хвилину.`nПотім закрийте Spotify і вставте команду ще раз."
    }

    Say '1/4  Закриваю Spotify...'
    Get-Process -Name Spotify -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2

    Say '2/4  Перевіряю Spicetify...'
    $spice = Join-Path $env:LOCALAPPDATA 'spicetify\spicetify.exe'
    if (-not (Test-Path $spice)) {
      $cmd = Get-Command spicetify -ErrorAction SilentlyContinue
      if ($cmd) { $spice = $cmd.Source }
    }
    if (-not (Test-Path $spice)) {
      Say '     Завантажую Spicetify...'
      try {
        $rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/spicetify/cli/releases/latest' -UseBasicParsing
        $ver = $rel.tag_name -replace '^v', ''
        $arch = switch ($env:PROCESSOR_ARCHITECTURE) { 'AMD64' { 'x64' } 'ARM64' { 'arm64' } default { 'x32' } }
        $zip = Join-Path ([IO.Path]::GetTempPath()) 'spicetify.zip'
        Invoke-WebRequest -Uri "https://github.com/spicetify/cli/releases/download/v$ver/spicetify-$ver-windows-$arch.zip" -OutFile $zip -UseBasicParsing
        $spiceDir = Join-Path $env:LOCALAPPDATA 'spicetify'
        New-Item -ItemType Directory -Force -Path $spiceDir | Out-Null
        Expand-Archive -Path $zip -DestinationPath $spiceDir -Force
        Remove-Item $zip -Force -ErrorAction SilentlyContinue
        $userPath = [Environment]::GetEnvironmentVariable('PATH', 'User')
        if ($userPath -notlike "*$spiceDir*") { [Environment]::SetEnvironmentVariable('PATH', "$userPath;$spiceDir", 'User') }
        $spice = Join-Path $spiceDir 'spicetify.exe'
      } catch {
        Fail "Не вдалося завантажити Spicetify. Перевірте інтернет і спробуйте ще раз.`n$($_.Exception.Message)"
      }
    }
    function Spice { $ErrorActionPreference = 'Continue'; (& $spice @args 2>&1 | Out-String) }

    Say '3/4  Завантажую розширення...'
    $extDir = Join-Path $env:APPDATA 'spicetify\Extensions'
    New-Item -ItemType Directory -Force -Path $extDir | Out-Null
    try {
      Invoke-WebRequest -Uri "$Repo/norussiasongs.js" -OutFile (Join-Path $extDir 'norussiasongs.js') -UseBasicParsing
    } catch {
      Fail "Не вдалося завантажити розширення з GitHub. Перевірте інтернет і спробуйте ще раз."
    }
    foreach ($old in 'norussiasongs.js.txt', 'bezrusni.js') { Remove-Item (Join-Path $extDir $old) -Force -ErrorAction SilentlyContinue }
    Spice config extensions bezrusni.js- | Out-Null
    Spice config extensions norussiasongs.js- | Out-Null
    Spice config extensions norussiasongs.js | Out-Null

    Say '4/4  Застосовую до Spotify...'
    $o = Spice backup apply
    if ($o -match 'error') {
      $o = Spice restore backup apply
      if ($o -match 'error') {
        Write-Host $o
        Fail "Не вдалося застосувати зміни. Можливо, Spotify щойно оновився, а Spicetify ще ні — спробуйте за день-два."
      }
    }

    Say ''
    Say 'Готово! Spotify зараз відкриється.' 'Green'
    Say 'Біля плеєра зʼявиться кнопка з перекресленим колом, а в меню аватарки — «No Russia Songs».' 'Green'
    Say 'Якщо після оновлення Spotify розширення зникне — просто вставте цю команду ще раз.'
    Say ''
  } catch {
    $msg = $_.Exception.Message
    Say ''
    if ($msg.StartsWith('NRS:')) { Say $msg.Substring(4) 'Red' } else { Say "Помилка: $msg" 'Red' }
    Say ''
  }
}
