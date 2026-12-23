# No Russia Songs — розширення для Spotify

Автоматично пропускає треки російських виконавців і пісні російською мовою — навіть якщо назва гурту англійська, а трек без слів.

![preview](preview.png)

## Що перевіряє
- **Текст пісні** — російською або згадує росію.
- **Опис виконавця** у Spotify — російською або згадує росію.
- **Країну виконавця** — MusicBrainz і Wikidata (точно за Spotify ID).
- **Міста слухачів** і **лейбл** — для техно й електроніки, де є тільки ім'я артиста.
- **Назву треку й альбому** — російська мова.
- Ваш власний **чорний і білий список**.

Трек, що перевіряється, стоїть на паузі без звуку, тож нічого не чути і прослуховування не зараховується. Наступні 8 треків у черзі перевіряються наперед.

## Встановлення
**Через Marketplace:** відкрийте Marketplace у Spotify (значок кошика) → Extensions → знайдіть «No Russia Songs» → Install.

**Вручну:** покладіть `norussiasongs.js` до теки `%appdata%\spicetify\Extensions` (Windows) або `~/.config/spicetify/Extensions` (macOS), потім:
```
spicetify config extensions norussiasongs.js
spicetify apply
```

## Як користуватися
- Кнопка з перекресленим колом біля плеєра — заблокувати виконавця поточного треку й пропустити.
- ПКМ на виконавці чи треку — заблокувати або завжди дозволяти.
- Клік на аватарку → «No Russia Songs» — налаштування, списки, ключі Discogs / Last.fm (необов'язково).

Працює лише в програмі Spotify для комп'ютера (Windows, macOS, Linux) зі Spicetify.

---

## English
A Spicetify extension that automatically skips Russian artists and Russian-language songs. It checks lyrics, the artist's Spotify bio, artist country (MusicBrainz, Wikidata by Spotify ID), top listener cities and the record label, plus your own block/allow lists. Tracks are held paused and muted while being checked, so nothing is heard and no play is counted. Upcoming tracks are checked in advance.

Install from the Spicetify Marketplace (Extensions → "No Russia Songs"), or copy `norussiasongs.js` into your Spicetify `Extensions` folder and run `spicetify config extensions norussiasongs.js` and `spicetify apply`.

Desktop Spotify only. Not affiliated with Spotify.

## License
MIT
