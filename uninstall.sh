#!/bin/bash
# No Russia Songs for Spotify — uninstall (macOS)
#   curl -fsSL https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main/uninstall.sh | bash
main() {
echo
printf '\033[36m%s\033[0m\n' "=== No Russia Songs для Spotify: видалення ==="
SP=""
if [ -x "$HOME/.spicetify/spicetify" ]; then SP="$HOME/.spicetify/spicetify"; else SP="$(command -v spicetify 2>/dev/null || true)"; fi
[ -n "$SP" ] || { echo "Spicetify не знайдено — схоже, нічого видаляти."; exit 0; }
osascript -e 'quit app "Spotify"' >/dev/null 2>&1; sleep 2; pkill -x Spotify >/dev/null 2>&1
"$SP" config extensions norussiasongs.js- >/dev/null 2>&1
rm -f "$HOME/.config/spicetify/Extensions/norussiasongs.js"
"$SP" restore
echo
printf '\033[32m%s\033[0m\n' "Готово. Spotify знову звичайний."
}
main "$@"
