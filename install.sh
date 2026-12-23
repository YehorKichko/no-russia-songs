#!/bin/bash
# No Russia Songs for Spotify — installer for macOS
# Usage (Terminal):
#   curl -fsSL https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main/install.sh | bash

main() {
REPO="https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main"
say() { printf '%s\n' "$1"; }
ok() { printf '\033[32m%s\033[0m\n' "$1"; }
fail() { printf '\n\033[31m%s\033[0m\n\n' "$1"; exit 1; }

echo
printf '\033[36m%s\033[0m\n\n' "=== No Russia Songs для Spotify: встановлення ==="

[ "$(uname -s)" = "Darwin" ] || fail "Цей скрипт для macOS. Для Windows дивіться інструкцію на github.com/YehorKichko/no-russia-songs"

APP="/Applications/Spotify.app"
[ -d "$APP" ] || APP="$HOME/Applications/Spotify.app"
[ -d "$APP" ] || fail "Spotify не знайдено. Поставте його з сайту spotify.com/download, увійдіть до облікового запису й вставте команду ще раз."
[ -d "$HOME/Library/Application Support/Spotify" ] || fail "Спершу відкрийте Spotify, увійдіть до облікового запису й побудьте в ньому хвилину. Потім закрийте Spotify і вставте команду ще раз."

say "1/4  Закриваю Spotify..."
osascript -e 'quit app "Spotify"' >/dev/null 2>&1
sleep 2
pkill -x Spotify >/dev/null 2>&1
sleep 1

say "2/4  Перевіряю Spicetify..."
SP=""
if [ -x "$HOME/.spicetify/spicetify" ]; then SP="$HOME/.spicetify/spicetify"; else SP="$(command -v spicetify 2>/dev/null || true)"; fi
if [ -z "$SP" ]; then
  say "     Завантажую Spicetify..."
  case "$(uname -m)" in arm64) T=darwin-arm64 ;; *) T=darwin-amd64 ;; esac
  tag=$(curl -LsH 'Accept: application/json' https://github.com/spicetify/cli/releases/latest)
  tag=${tag%\,\"update_url*}; tag=${tag##*tag_name\":\"}; tag=${tag%\"}; tag=${tag#v}
  [ -n "$tag" ] || fail "Не вдалося дізнатися версію Spicetify. Перевірте інтернет і спробуйте ще раз."
  mkdir -p "$HOME/.spicetify"
  curl -fsSL "https://github.com/spicetify/cli/releases/download/v$tag/spicetify-$tag-$T.tar.gz" | tar xz -C "$HOME/.spicetify" \
    || fail "Не вдалося завантажити Spicetify. Перевірте інтернет і спробуйте ще раз."
  chmod +x "$HOME/.spicetify/spicetify"
  for rc in "$HOME/.zshrc" "$HOME/.bash_profile"; do
    grep -q '.spicetify' "$rc" 2>/dev/null || echo 'export PATH=$PATH:$HOME/.spicetify' >> "$rc"
  done
  SP="$HOME/.spicetify/spicetify"
fi

say "3/4  Завантажую розширення..."
EXT="$HOME/.config/spicetify/Extensions"
mkdir -p "$EXT"
curl -fsSL "$REPO/norussiasongs.js" -o "$EXT/norussiasongs.js" \
  || fail "Не вдалося завантажити розширення з GitHub. Перевірте інтернет і спробуйте ще раз."
rm -f "$EXT/norussiasongs.js.txt" "$EXT/bezrusni.js"
"$SP" config extensions bezrusni.js- >/dev/null 2>&1
"$SP" config extensions norussiasongs.js- >/dev/null 2>&1
"$SP" config extensions norussiasongs.js >/dev/null 2>&1

say "4/4  Застосовую до Spotify..."
out=$("$SP" backup apply 2>&1)
if printf '%s' "$out" | grep -qiE 'App Management|operation not permitted|Cannot write'; then
  open "x-apple.systempreferences:com.apple.preference.security?Privacy_AppBundles" >/dev/null 2>&1
  fail "macOS не дозволяє Терміналу змінювати Spotify.
Зараз відкриються Системні параметри → Конфіденційність і безпека → Керування програмами.
1) Увімкніть там «Термінал» (якщо його нема — «+» → Програми → Утиліти → Термінал).
2) Повністю закрийте Термінал (Cmd+Q).
3) Відкрийте Термінал знову й вставте команду ще раз."
fi
if printf '%s' "$out" | grep -qi 'error'; then
  out=$("$SP" restore backup apply 2>&1)
  if printf '%s' "$out" | grep -qi 'error'; then
    printf '%s\n' "$out"
    fail "Не вдалося застосувати зміни. Можливо, Spotify щойно оновився, а Spicetify ще ні — спробуйте за день-два."
  fi
fi

echo
ok "Готово! Spotify зараз відкриється."
ok "Біля плеєра зʼявиться кнопка з перекресленим колом, а в меню аватарки — «No Russia Songs»."
say "Якщо після оновлення Spotify розширення зникне — просто вставте цю команду ще раз."
echo
}
main "$@"
