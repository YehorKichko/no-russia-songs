# No Russia Songs — для Spotify

Автоматично пропускає треки російських виконавців і пісні російською мовою — навіть якщо назва гурту англійська, а трек без слів.

![preview](preview.png)

## Встановлення за 1 хвилину

**Перед початком:** Spotify має бути встановлений з сайту [spotify.com/download](https://www.spotify.com/download) (на Windows — не з Microsoft Store). Відкрийте його, увійдіть до облікового запису, побудьте хвилину й закрийте.

### 🪟 Windows
1. Натисніть **Пуск**, надрукуйте `PowerShell` і натисніть **Enter** (звичайним способом, не від імені адміністратора).
2. Скопіюйте цей рядок, вставте у вікно (правий клік) і натисніть **Enter**:
```powershell
iwr -useb https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main/install.ps1 | iex
```

### 🍎 macOS
1. Натисніть **Cmd + Пробіл**, надрукуйте `Terminal` і натисніть **Enter**.
2. Скопіюйте цей рядок, вставте у вікно (**Cmd + V**) і натисніть **Enter**:
```bash
curl -fsSL https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main/install.sh | bash
```
Якщо macOS попросить дозвіл — скрипт сам відкриє потрібні налаштування й підкаже, що увімкнути (Конфіденційність і безпека → Керування програмами → Термінал).

Скрипт сам закриє Spotify, поставить [Spicetify](https://spicetify.app), додасть розширення й відкриє Spotify знову. Щоразу ставиться найсвіжіша версія.

### Інші способи
- **Вже маєте Spicetify Marketplace?** Значок кошика в Spotify → **Extensions** → пошук «No Russia Songs» → **Install**.
- **Не хочете вводити команди?** [Завантажте інсталятор](https://github.com/YehorKichko/no-russia-songs/releases/latest/download/NoRussiaSongs-Spotify-installer.zip), розпакуйте й запустіть файл для своєї системи. Система попередить, що файл без цифрового підпису: Windows — «Докладніше» → «Усе одно запустити»; macOS — правий клік → «Відкрити».

## Як користуватися
- Кнопка з перекресленим колом біля плеєра — заблокувати виконавця поточного треку й пропустити.
- Правий клік на виконавці чи треку — заблокувати або завжди дозволяти.
- Клік на аватарку → **No Russia Songs** — налаштування, списки, ключі Discogs / Last.fm (необов'язково).

## Що перевіряє
- **Текст пісні** — російською або згадує росію.
- **Опис виконавця** у Spotify — російською або згадує росію.
- **Країну виконавця** — MusicBrainz і Wikidata (точно за Spotify ID).
- **Міста слухачів** і **лейбл** — для техно й електроніки, де є тільки ім'я артиста. Російський лейбл — пропуск однозначно.
- **Назву треку й альбому** — російська мова.
- Ваш власний **чорний і білий список**.

Поки трек перевіряється, він стоїть на паузі без звуку, тож нічого не чути і прослуховування не зараховується. Наступні 8 треків у черзі перевіряються наперед.

## Якщо щось пішло не так
- **Розширення зникло після оновлення Spotify** — просто виконайте команду встановлення ще раз.
- **Видалити й повернути звичайний Spotify:**
  - Windows: `iwr -useb https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main/uninstall.ps1 | iex`
  - macOS: `curl -fsSL https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main/uninstall.sh | bash`

Працює лише в програмі Spotify для комп'ютера (Windows, macOS). Неофіційне розширення, зі Spotify не пов'язане.

---

## English
A Spicetify extension that automatically skips Russian artists and Russian-language songs. It checks lyrics, the artist's Spotify bio, artist country (MusicBrainz, Wikidata by Spotify ID), top listener cities and the record label, plus your own block/allow lists. Tracks are held paused and muted while being checked, so nothing is heard and no play is counted.

**Install** (Spotify desktop from spotify.com, opened and logged in once):
- Windows (PowerShell, not as admin): `iwr -useb https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main/install.ps1 | iex`
- macOS (Terminal): `curl -fsSL https://raw.githubusercontent.com/YehorKichko/no-russia-songs/main/install.sh | bash`
- Or via Spicetify Marketplace → Extensions → "No Russia Songs".

Unofficial, not affiliated with Spotify.

## License
MIT
