// NAME: No Russia Songs для Spotify
// AUTHOR: Yehor + Claude
// DESCRIPTION: Автоматично пропускає треки російських виконавців і пісні російською мовою.
// VERSION: 0.4.0
//
// Правила (трек пропускається, якщо спрацювало хоч одне):
//   1. Ваш чорний список виконавців / треків (білий список має перевагу).
//   2. Назва треку чи альбому російською.
//   3. Опис виконавця на Spotify російською або згадує росію.
//   4. Бали походження ≥ 10 (чутливий режим — 7):
//        MusicBrainz країна RU +10 · Wikidata громадянство/походження RU +10, народження +4
//        топ-міста слухачів: перше російське +5, інші +3, Казахстан/Білорусь… +1, українські −3
//        російський лейбл +10 (одразу пропуск) · Discogs-профіль +8 · теґ Last.fm +4 · більшість схожих виконавців +3
//        українські ознаки дають мінус, тож одна хибна ознака не банить.
//   5. Текст пісні російською, або (якщо текст не український) згадує росію.
//
// Щоб трек не прозвучав і не зарахувався:
//   • наступні треки в черзі перевіряються наперед і, де можна, прибираються з черги;
//   • якщо рішення ще немає — трек стоїть на паузі без звуку, доки триває перевірка;
//   • усі джерела опитуються одночасно, текст і опис — найшвидші; поточний трек має пріоритет;
//   • пропуск стається за секунди, а Spotify зараховує прослуховування лише після 30 с.
//
// Меню: клік на аватарку (профіль) -> «No Russia Songs».
// ПКМ на виконавці або треку -> заблокувати / дозволити.
// Кнопка 🚫 біля плеєра -> заблокувати виконавця поточного треку й пропустити.

(function NoRussiaSongs() {
  const S = window.Spicetify;
  if (!S || !S.Player || !S.Player.addEventListener || !S.LocalStorage || !S.ContextMenu || !S.Menu || !S.showNotification) {
    setTimeout(NoRussiaSongs, 300);
    return;
  }

  // ───────────────────────── Сховище ─────────────────────────
  const KEY = "norussiasongs:v1";
  const LABEL_RULES_VERSION = 2;
  try {
    // перенесення даних зі старої назви
    const old = S.LocalStorage.get("bezrusni:v1");
    if (old && !S.LocalStorage.get(KEY)) S.LocalStorage.set(KEY, old);
  } catch (e) {
    /* */
  }
  const DAY = 24 * 60 * 60 * 1000;
  const defaults = () => ({
    blockArtists: {}, // id -> назва
    allowArtists: {},
    blockTracks: {},
    allowTracks: {},
    cache: {}, // країна: artistId -> { v: "ru" | "other" | "unknown", t, name }
    bioCache: {}, // опис: artistId -> { r: причина | "", t }
    trackCache: {}, // готове рішення: trackId -> { r: причина | "", t }
    areaCache: {},
    wdCache: {}, // Wikidata: artistId -> { s, why, t }
    ovCache: {}, // сторінка виконавця в Spotify: artistId -> { bio, cities, related, t }
    labelCache: {}, // назва лейблу -> { s, why, t }
    albumLabel: {}, // albumId -> { l, t }
    discogsCache: {},
    lastfmCache: {},
    keys: { discogs: "", lastfm: "" },
    settings: {
      enabled: true,
      checkTitle: true,
      checkCountry: true,
      checkWikidata: true,
      checkCities: true,
      checkLabel: true,
      checkRelated: true,
      sensitive: false, // поріг 7 замість 10
      checkBio: true,
      checkLyrics: true,
      checkMentions: true,
      muteWhileChecking: true,
      strictCyrillic: false,
      notify: true,
    },
    stats: { skipped: 0, removed: 0 },
  });

  let db = load();
  if (db.labelRulesVersion !== LABEL_RULES_VERSION) {
    db.labelCache = {};
    db.trackCache = {};
    db.labelRulesVersion = LABEL_RULES_VERSION;
  }
  function load() {
    try {
      const raw = S.LocalStorage.get(KEY);
      if (!raw) return defaults();
      const d = JSON.parse(raw);
      const base = defaults();
      return {
        ...base,
        ...d,
        keys: { ...base.keys, ...(d.keys || {}) },
        settings: { ...base.settings, ...(d.settings || {}) },
        stats: { ...base.stats, ...(d.stats || {}) },
      };
    } catch (e) {
      return defaults();
    }
  }
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      prune(db.trackCache, 5000);
      prune(db.bioCache, 3000);
      prune(db.cache, 5000);
      prune(db.wdCache, 5000);
      prune(db.ovCache, 3000);
      prune(db.labelCache, 3000);
      prune(db.albumLabel, 5000);
      prune(db.discogsCache, 3000);
      prune(db.lastfmCache, 3000);
      try {
        S.LocalStorage.set(KEY, JSON.stringify(db));
      } catch (e) {
        console.warn("[No Russia Songs] не вдалося зберегти", e);
      }
    }, 200);
  }
  function prune(obj, max) {
    const keys = Object.keys(obj);
    if (keys.length <= max) return;
    keys.sort((a, b) => (obj[a].t || 0) - (obj[b].t || 0));
    for (const k of keys.slice(0, keys.length - max)) delete obj[k];
  }
  // Будь-яка зміна списків скасовує готові рішення по треках
  function listsChanged() {
    db.trackCache = {};
    save();
  }

  const log = (...a) => console.log("%c[No Russia Songs]", "color:#ffd500", ...a);
  const notify = (msg, isError) => db.settings.notify && S.showNotification(msg, !!isError);
  const idOf = (uri) => (uri || "").split(":").pop();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ───────────────────────── Мова ─────────────────────────
  const HAS_CYR = /[а-яёіїєґў]/i;
  const RU_LETTERS = /[ыэъё]/i;
  const UA_LETTERS = /[іїєґ]/i;
  const BY_LETTERS = /[ў]/i;
  // Слова, що є тільки в російській
  const RU_WORDS = new Set([
    "что", "чтобы", "это", "эта", "этот", "тебя", "меня", "себя", "тебе", "мне", "только", "когда",
    "если", "нет", "любовь", "любви", "она", "они", "где", "сердце", "ночь", "город", "вот", "как",
    "мой", "моя", "твой", "твоя", "был", "была", "было", "будет", "снег", "свет", "лето", "весна",
    "осень", "одна", "всегда", "никогда", "сегодня", "завтра", "вчера", "очень", "хорошо",
    "ещё", "еще", "уже", "здесь", "теперь", "надо", "можно", "нельзя", "пусть", "давай",
    "глаза", "жизнь", "время", "родина", "россия", "москва", "песня", "девочка",
    "мальчик", "папа", "друзья", "звезда", "звёзды", "звезды", "небеса", "дождь", "любимый",
    "любимая", "навсегда", "больше", "меньше", "почему", "потому", "зачем", "кто", "тот",
    "и", "ты", "мы", "вы", "он", "с", "но", "бы", "или",
  ]);
  // Короткі слова — слабка ознака, потрібно щонайменше дві
  const WEAK_WORDS = new Set(["папа", "кто", "тот", "время", "и", "ты", "мы", "вы", "он", "с", "но", "бы", "или"]);
  // Слова, що є тільки в українській
  const UA_WORDS = new Set([
    "що", "щоб", "це", "ця", "цей", "тебе", "мене", "собі", "мені", "тобі", "тільки", "лише", "коли",
    "якщо", "немає", "нема", "кохання", "вона", "вони", "де", "серце", "ніч", "місто", "ось", "як",
    "мій", "моя", "твій", "твоя", "був", "була", "було", "буде", "сніг", "світ", "світло", "літо",
    "завжди", "ніколи", "сьогодні", "завтра", "вчора", "дуже", "добре", "ще", "вже", "тут", "тепер",
    "треба", "можна", "нехай", "хай", "давай", "люди", "очі", "руки", "життя", "час", "пісня",
    "і", "й", "та", "або", "чи", "ми", "ви", "він", "з", "із", "зі", "але", "б", "би", "хто", "той",
  ]);

  function tokens(text) {
    return (text || "").toLowerCase().replace(/[^а-яёіїєґ'’\s-]/g, " ").split(/\s+/).filter(Boolean);
  }

  // Коротка назва треку / альбому
  function textLang(text) {
    if (!text || !HAS_CYR.test(text)) return "latin";
    if (BY_LETTERS.test(text)) return "other";
    const hasUa = UA_LETTERS.test(text);
    const hasRu = RU_LETTERS.test(text);
    if (hasUa && !hasRu) return "ua";
    if (hasRu && !hasUa) return "ru";
    if (hasRu && hasUa) return "ua";
    let strong = 0;
    let weak = 0;
    for (const w of tokens(text)) {
      if (RU_WORDS.has(w) && !UA_WORDS.has(w)) WEAK_WORDS.has(w) ? weak++ : strong++;
    }
    if (strong >= 1 || weak >= 2) return "ru";
    return "cyr";
  }

  // Довгий текст (пісня, опис): рахуємо бали обох мов
  function longLang(text) {
    if (!text) return "none";
    const letters = (text.match(/[a-zа-яёіїєґ]/gi) || []).length;
    const cyr = (text.match(/[а-яёіїєґў]/gi) || []).length;
    if (!letters) return "none";
    if (cyr / letters < 0.3) return "latin";
    if ((text.match(/ў/gi) || []).length >= 2) return "other";
    let ru = (text.match(/[ыэъё]/gi) || []).length * 2;
    let ua = (text.match(/[іїєґ]/gi) || []).length * 2;
    for (const w of tokens(text)) {
      if (RU_WORDS.has(w) && !UA_WORDS.has(w)) ru++;
      if (UA_WORDS.has(w) && !RU_WORDS.has(w)) ua++;
    }
    if (ru >= 4 && ru > ua * 2) return "ru";
    if (ua >= 4 && ua > ru * 2) return "ua";
    return "mixed";
  }

  // Згадки росії. «росі» без закінчення не ловимо — це й «роса» (на росі).
  const RU_MENTION =
    /\b(russia|russian|russians|moscow|st\.?\s?petersburg|saint[\s-]petersburg|kremlin|siberia)\b|росі[яїюєй]|росією|російськ|росси[яию]|русск|москв|московськ|московск|петербург|кремл|сибір|сибир|рашн|раша/i;
  // Якщо поруч згадано Україну — це найчастіше антивоєнний чи український контекст
  const UA_CONTEXT = /\b(ukrain\w*|kyiv|kiev|kharkiv|lviv|odesa|odessa)\b|україн|киї?в|київ|харків|львів|одес/i;

  function mentionsRussia(text) {
    if (!text || !RU_MENTION.test(text)) return false;
    return !UA_CONTEXT.test(text);
  }

  // ───────────────────────── Мережа ─────────────────────────
  const MB = "https://musicbrainz.org/ws/2/";
  // Черга запитів з пріоритетом: поточний трек іде першим, перевірки наперед — потім.
  // ctx = { bg: true|false }; якщо фоновий запит знадобився поточному треку — він підвищується.
  let lastCall = 0;
  const mbQueue = [];
  const mbByPath = new Map();
  let mbRunning = false;
  async function mbRequest(path) {
    const res = await fetch(MB + path, { headers: { Accept: "application/json" } });
    if (res.status === 404) return null;
    if (res.status === 503) {
      await sleep(2000);
      lastCall = Date.now();
      const again = await fetch(MB + path, { headers: { Accept: "application/json" } });
      if (!again.ok) throw new Error("MusicBrainz " + again.status);
      return again.json();
    }
    if (!res.ok) throw new Error("MusicBrainz " + res.status);
    return res.json();
  }
  async function mbPump() {
    if (mbRunning) return;
    mbRunning = true;
    while (mbQueue.length) {
      let i = mbQueue.findIndex((e) => e.ctxs.some((c) => !c.bg));
      if (i < 0) i = 0;
      const e = mbQueue.splice(i, 1)[0];
      const wait = Math.max(0, lastCall + 1100 - Date.now());
      if (wait) await sleep(wait);
      lastCall = Date.now();
      try {
        e.res(await mbRequest(e.path));
      } catch (err) {
        e.rej(err);
      }
      mbByPath.delete(e.path);
    }
    mbRunning = false;
  }
  function mbFetch(path, ctx = FG) {
    let e = mbByPath.get(path);
    if (e) {
      e.ctxs.push(ctx);
      return e.promise;
    }
    e = { path, ctxs: [ctx] };
    e.promise = new Promise((res, rej) => {
      e.res = res;
      e.rej = rej;
    });
    mbByPath.set(path, e);
    mbQueue.push(e);
    mbPump();
    return e.promise;
  }
  const FG = { bg: false };

  const norm = (s) => (s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]/gu, "");

  async function areaCountry(area, depth = 0, ctx = FG) {
    if (!area) return "";
    const codes = area["iso-3166-1-codes"];
    if (codes && codes.length) return codes[0];
    if (db.areaCache[area.id] !== undefined) return db.areaCache[area.id];
    if (depth > 4) return "";
    const full = await mbFetch(`area/${area.id}?inc=area-rels&fmt=json`, ctx);
    let code = "";
    if (full) {
      if (full["iso-3166-1-codes"] && full["iso-3166-1-codes"].length) {
        code = full["iso-3166-1-codes"][0];
      } else {
        const parent = (full.relations || []).find((r) => r.type === "part of" && r.direction === "backward" && r.area);
        if (parent) code = await areaCountry(parent.area, depth + 1, ctx);
      }
    }
    db.areaCache[area.id] = code;
    save();
    return code;
  }

  // Країна виконавця
  const inflight = new Map();
  function artistVerdict(id, name, ctx = FG) {
    const c = db.cache[id];
    if (c) {
      const ttl = c.v === "unknown" ? 3 * DAY : 30 * DAY;
      if (Date.now() - c.t < ttl) return Promise.resolve(c.v);
    }
    if (inflight.has(id)) {
      if (!ctx.bg) inflight.get(id).ctx.bg = false;
      return inflight.get(id);
    }
    const my = { bg: ctx.bg };
    const p = (async () => {
      let artist = null;
      const link = await mbFetch(
        `url?resource=${encodeURIComponent("https://open.spotify.com/artist/" + id)}&inc=artist-rels&fmt=json`,
        my
      );
      const rel = link && (link.relations || []).find((r) => r.artist);
      if (rel) artist = await mbFetch(`artist/${rel.artist.id}?fmt=json`, my);
      if (!artist && name) {
        const q = encodeURIComponent(`artist:"${name.replace(/"/g, "")}"`);
        const s = await mbFetch(`artist/?query=${q}&limit=5&fmt=json`, my);
        const exact = ((s && s.artists) || []).filter((a) => a.score >= 95 && norm(a.name) === norm(name));
        if (exact.length === 1) artist = exact[0];
      }
      let v = "unknown";
      let code = "";
      if (artist) {
        code = artist.country || "";
        if (!code) code = await areaCountry(artist.area, 0, my);
        if (!code && artist["begin-area"]) code = await areaCountry(artist["begin-area"], 0, my);
        v = code === "RU" ? "ru" : code ? "other" : "unknown";
      }
      db.cache[id] = { v, code, t: Date.now(), name };
      save();
      log(`країна: ${name} → ${v}`);
      return v;
    })()
      .catch((e) => {
        log("помилка перевірки країни", name, e);
        return "unknown";
      })
      .finally(() => inflight.delete(id));
    p.ctx = my;
    inflight.set(id, p);
    return p;
  }

  // ───────────────────────── Сторінка виконавця в Spotify ─────────────────────────
  // Звідти беремо опис, топ-5 міст слухачів і «Фанатам також подобається».
  const stripHtml = (s) => (s || "").replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ");
  const ovInflight = new Map();
  function artistOverview(id) {
    const c = db.ovCache[id];
    if (c && Date.now() - c.t < 30 * DAY) return Promise.resolve(c);
    if (ovInflight.has(id)) return ovInflight.get(id);
    const p = (async () => {
      const G = S.GraphQL;
      if (!G || !G.Request || !G.Definitions || !G.Definitions.queryArtistOverview) return null;
      const r = await G.Request(G.Definitions.queryArtistOverview, {
        uri: "spotify:artist:" + id,
        locale: "",
        includePrerelease: false,
      });
      const a = r && r.data && r.data.artistUnion;
      if (!a) return null;
      const bio = stripHtml((a.profile && a.profile.biography && a.profile.biography.text) || "");
      const cityItems = (a.stats && a.stats.topCities && a.stats.topCities.items) || [];
      const cities = cityItems.map((c) => ({ city: c.city || "", country: (c.country || "").toUpperCase() }));
      const relItems =
        (a.relatedContent && a.relatedContent.relatedArtists && a.relatedContent.relatedArtists.items) || [];
      const related = relItems.map((x) => idOf(x.uri || x.id)).filter(Boolean).slice(0, 20);
      const out = { bio, cities, related, t: Date.now() };
      db.ovCache[id] = out;
      save();
      return out;
    })()
      .catch((e) => {
        log("помилка сторінки виконавця", id, e);
        return null;
      })
      .finally(() => ovInflight.delete(id));
    ovInflight.set(id, p);
    return p;
  }

  // Опис виконавця — окреме жорстке правило (одразу бан)
  async function bioVerdict(id, name) {
    const ov = await artistOverview(id);
    if (!ov || !ov.bio) return "";
    if (longLang(ov.bio) === "ru") return `опис виконавця російською: ${name}`;
    if (db.settings.checkMentions && mentionsRussia(ov.bio)) return `в описі виконавця згадано росію: ${name}`;
    return "";
  }

  // ───────────────────────── Бальна система ─────────────────────────
  // Кожне джерело дає бали «за росію» (+) або «проти» (−).
  // Трек пропускається, якщо сума ≥ порогу (10, у чутливому режимі 7).
  const threshold = () => (db.settings.sensitive ? 7 : 10);

  const RU_CITIES = new Set(
    [
      "moscow", "saint petersburg", "st petersburg", "novosibirsk", "yekaterinburg", "kazan", "nizhny novgorod",
      "chelyabinsk", "samara", "omsk", "rostov-on-don", "ufa", "krasnoyarsk", "voronezh", "perm", "volgograd",
      "krasnodar", "saratov", "tyumen", "tolyatti", "izhevsk", "barnaul", "irkutsk", "khabarovsk", "vladivostok",
      "yaroslavl", "tomsk", "orenburg", "kemerovo", "ryazan", "penza", "kaliningrad", "sochi", "tula",
      "москва", "санкт-петербург", "новосибирск", "екатеринбург", "казань",
    ].map(norm)
  );
  const UA_CITIES = new Set(
    ["kyiv", "kiev", "lviv", "kharkiv", "odesa", "odessa", "dnipro", "zaporizhzhia", "vinnytsia", "ivano-frankivsk",
     "ternopil", "lutsk", "uzhhorod", "chernivtsi", "poltava", "rivne", "khmelnytskyi", "zhytomyr", "sumy",
     "chernihiv", "cherkasy", "mykolaiv", "kropyvnytskyi", "київ", "львів", "харків", "одеса", "дніпро"].map(norm)
  );
  // Країни, де нині найбільше слухачів російської музики в Spotify (сам Spotify в росії не працює з 2022)
  const NEAR_RU = new Set(["KZ", "BY", "UZ", "KG", "TJ", "AM", "AZ"]);

  function citiesScore(cities) {
    let s = 0;
    const why = [];
    cities.slice(0, 5).forEach((c, i) => {
      const n = norm(c.city);
      if (c.country === "RU" || RU_CITIES.has(n)) {
        s += i === 0 ? 5 : 3;
        why.push(c.city);
      } else if (c.country === "UA" || UA_CITIES.has(n)) {
        s -= 3;
      } else if (NEAR_RU.has(c.country)) {
        s += 1;
      }
    });
    return { s, why: why.length ? `міста слухачів: ${why.join(", ")}` : "" };
  }

  // Wikidata — пряма прив'язка за Spotify ID (властивість P1902)
  const WD_RU = "http://www.wikidata.org/entity/Q159";
  const WD_UA = "http://www.wikidata.org/entity/Q212";
  const wdInflight = new Map();
  function wikidataScore(id) {
    const c = db.wdCache[id];
    if (c && Date.now() - c.t < 30 * DAY) return Promise.resolve(c);
    if (wdInflight.has(id)) return wdInflight.get(id);
    const p = (async () => {
      const q = `SELECT ?p ?c WHERE {
        ?a wdt:P1902 "${id.replace(/[^A-Za-z0-9]/g, "")}".
        { ?a wdt:P27 ?c. BIND("cit" AS ?p) } UNION
        { ?a wdt:P495 ?c. BIND("origin" AS ?p) } UNION
        { ?a wdt:P740/wdt:P17 ?c. BIND("formed" AS ?p) } UNION
        { ?a wdt:P19/wdt:P17 ?c. BIND("born" AS ?p) }
      }`;
      const res = await fetch("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q), {
        headers: { Accept: "application/sparql-results+json" },
      });
      if (!res.ok) throw new Error("Wikidata " + res.status);
      const rows = ((await res.json()).results || {}).bindings || [];
      const has = (kinds, country) => rows.some((r) => kinds.includes(r.p.value) && r.c.value === country);
      let s = 0;
      let why = "";
      if (has(["cit", "origin", "formed"], WD_RU)) {
        s = 10;
        why = "Wikidata: громадянство / походження — росія";
      } else if (has(["born"], WD_RU)) {
        s = 4;
        why = "Wikidata: народився в росії";
      }
      if (has(["cit", "origin", "formed"], WD_UA)) {
        s -= 8;
        why = why ? why + " (але й Україна)" : "";
      }
      const out = { s, why, t: Date.now() };
      db.wdCache[id] = out;
      save();
      return out;
    })()
      .catch((e) => {
        log("помилка Wikidata", id, e);
        return { s: 0, why: "" };
      })
      .finally(() => wdInflight.delete(id));
    wdInflight.set(id, p);
    return p;
  }

  // Discogs — опис діджея / продюсера (потрібен безкоштовний токен)
  let discogsChain = Promise.resolve();
  function discogsFetch(url) {
    const run = async () => {
      await sleep(1100);
      const sep = url.includes("?") ? "&" : "?";
      const res = await fetch(`${url}${sep}token=${encodeURIComponent(db.keys.discogs)}`);
      if (!res.ok) throw new Error("Discogs " + res.status);
      return res.json();
    };
    const p = discogsChain.then(run, run);
    discogsChain = p.catch(() => {});
    return p;
  }
  async function discogsScore(id, name) {
    if (!db.keys.discogs || !name) return { s: 0, why: "" };
    const c = db.discogsCache[id];
    if (c && Date.now() - c.t < 30 * DAY) return c;
    try {
      const s = await discogsFetch(
        `https://api.discogs.com/database/search?type=artist&per_page=5&q=${encodeURIComponent(name)}`
      );
      const exact = ((s && s.results) || []).filter((r) => norm(r.title.replace(/\s*\(\d+\)$/, "")) === norm(name));
      let out = { s: 0, why: "", t: Date.now() };
      if (exact.length === 1) {
        const a = await discogsFetch(exact[0].resource_url);
        const prof = (a && a.profile) || "";
        if (longLang(prof) === "ru") out = { s: 8, why: "Discogs: профіль російською", t: Date.now() };
        else if (mentionsRussia(prof)) out = { s: 8, why: "Discogs: профіль згадує росію", t: Date.now() };
        else if (UA_CONTEXT.test(prof)) out = { s: -5, why: "", t: Date.now() };
      }
      db.discogsCache[id] = out;
      save();
      return out;
    } catch (e) {
      log("помилка Discogs", name, e);
      return { s: 0, why: "" };
    }
  }

  // Last.fm — теґи слухачів (потрібен безкоштовний API-ключ)
  async function lastfmScore(id, name) {
    if (!db.keys.lastfm || !name) return { s: 0, why: "" };
    const c = db.lastfmCache[id];
    if (c && Date.now() - c.t < 30 * DAY) return c;
    try {
      const res = await fetch(
        `https://ws.audioscrobbler.com/2.0/?method=artist.gettoptags&format=json&autocorrect=0&api_key=${encodeURIComponent(
          db.keys.lastfm
        )}&artist=${encodeURIComponent(name)}`
      );
      if (!res.ok) throw new Error("Last.fm " + res.status);
      const tags = ((((await res.json()) || {}).toptags || {}).tag || []).filter((t) => +t.count >= 10);
      let s = 0;
      const ru = tags.find((t) => /russia|russian|рус|росі/i.test(t.name));
      if (ru) s += 4;
      if (tags.some((t) => /ukrain|україн/i.test(t.name))) s -= 4;
      const out = { s, why: ru ? `Last.fm: теґ «${ru.name}»` : "", t: Date.now() };
      db.lastfmCache[id] = out;
      save();
      return out;
    } catch (e) {
      log("помилка Last.fm", name, e);
      return { s: 0, why: "" };
    }
  }

  // «Фанатам також подобається»: скільки з них уже відомі як російські
  function relatedScore(related) {
    let known = 0;
    let ru = 0;
    for (const rid of related || []) {
      if (db.allowArtists[rid]) {
        known++;
        continue;
      }
      if (db.blockArtists[rid] || (db.cache[rid] && db.cache[rid].v === "ru") || (db.wdCache[rid] && db.wdCache[rid].s >= 10)) {
        known++;
        ru++;
      } else if (db.cache[rid] && db.cache[rid].v === "other") {
        known++;
      }
    }
    if (known >= 3 && ru / known >= 0.5) return { s: 3, why: `схожі виконавці: ${ru} з ${known} російські` };
    return { s: 0, why: "" };
  }

  // Лейбл альбому
  async function albumLabel(albumUri) {
    const aid = idOf(albumUri);
    if (!aid) return "";
    const c = db.albumLabel[aid];
    if (c) return c.l;
    const G = S.GraphQL;
    if (!G || !G.Request || !G.Definitions || !G.Definitions.getAlbum) return "";
    try {
      const r = await G.Request(G.Definitions.getAlbum, { uri: albumUri, locale: "", offset: 0, limit: 1 });
      const u = r && r.data && r.data.albumUnion;
      const l = (u && (u.label || (u.copyright && u.copyright.items && u.copyright.items[0] && u.copyright.items[0].text))) || "";
      const clean = l.replace(/^[℗©]\s*(\d{4}\s*)?/, "").trim();
      db.albumLabel[aid] = { l: clean, t: Date.now() };
      save();
      return clean;
    } catch (e) {
      return "";
    }
  }
  async function labelScore(albumUri, ctx = FG) {
    if (!db.settings.checkLabel || !albumUri) return { s: 0, why: "" };
    const label = await albumLabel(albumUri);
    if (!label) return { s: 0, why: "" };
    const key = norm(label);
    const c = db.labelCache[key];
    if (c && Date.now() - c.t < 60 * DAY) return c;
    let out = { s: 0, why: "", t: Date.now() };
    if (textLang(label) === "ru" || mentionsRussia(label)) {
      out = { s: 10, why: `лейбл «${label}»`, t: Date.now() };
    } else if (db.settings.checkCountry) {
      try {
        const q = encodeURIComponent(`label:"${label.replace(/"/g, "")}"`);
        const res = await mbFetch(`label/?query=${q}&limit=5&fmt=json`, ctx);
        const exact = ((res && res.labels) || []).filter((l) => l.score >= 95 && norm(l.name) === key);
        if (exact.length === 1) {
          let code = exact[0].country || "";
          if (!code) code = await areaCountry(exact[0].area, 0, ctx);
          if (code === "RU") out = { s: 10, why: `російський лейбл «${label}»`, t: Date.now() };
          else if (code === "UA") out = { s: -3, why: "", t: Date.now() };
        }
      } catch (e) {
        /* без лейблу */
      }
    }
    db.labelCache[key] = out;
    save();
    return out;
  }

  // Підсумок для одного виконавця
  async function artistScore(a, ctx = FG) {
    const parts = [];
    const add = (r) => r && r.s && parts.push(r);
    const jobs = [];
    if (db.settings.checkCountry)
      jobs.push(
        artistVerdict(a.id, a.name, ctx).then((v) => {
          if (v === "ru") add({ s: 10, why: "MusicBrainz: країна — росія" });
          else if (v === "other") add({ s: -5, why: "" });
        })
      );
    if (db.settings.checkWikidata) jobs.push(wikidataScore(a.id).then(add));
    if (db.settings.checkCities || db.settings.checkRelated)
      jobs.push(
        artistOverview(a.id).then((ov) => {
          if (!ov) return;
          if (db.settings.checkCities) add(citiesScore(ov.cities));
          if (db.settings.checkRelated) add(relatedScore(ov.related));
        })
      );
    jobs.push(discogsScore(a.id, a.name).then(add));
    jobs.push(lastfmScore(a.id, a.name).then(add));
    await Promise.all(jobs);
    const s = parts.reduce((x, p) => x + p.s, 0);
    return { s, why: parts.filter((p) => p.s > 0 && p.why).map((p) => `${p.why} +${p.s}`) };
  }

  // Текст пісні: спершу Spotify, далі відкрита база LRCLIB
  async function fetchLyrics(t) {
    try {
      if (S.CosmosAsync && S.CosmosAsync.get) {
        const r = await S.CosmosAsync.get(
          `https://spclient.wg.spotify.com/color-lyrics/v2/track/${t.id}?format=json&vocalRemoval=false&market=from_token`,
          null,
          { "app-platform": "WebPlayer" }
        );
        const lines = r && r.lyrics && r.lyrics.lines;
        if (lines && lines.length) return lines.map((l) => l.words || "").join("\n");
      }
    } catch (e) {
      /* у Spotify тексту немає — пробуємо далі */
    }
    try {
      const a = t.artists[0] ? t.artists[0].name : "";
      const res = await fetch(
        `https://lrclib.net/api/search?track_name=${encodeURIComponent(t.title)}&artist_name=${encodeURIComponent(a)}`
      );
      if (res.ok) {
        const list = await res.json();
        const hit = (list || []).find((x) => x.plainLyrics);
        if (hit) return hit.plainLyrics;
      }
    } catch (e) {
      /* немає тексту */
    }
    return "";
  }

  // ───────────────────────── Дані треку ─────────────────────────
  function trackInfo(item) {
    if (!item) return null;
    const m = item.metadata || {};
    let artists = [];
    if (Array.isArray(item.artists) && item.artists.length) {
      artists = item.artists.map((a) => ({ id: idOf(a.uri), name: a.name || "" }));
    } else {
      for (let i = 0; i < 20; i++) {
        const k = i === 0 ? "" : ":" + i;
        const uri = m["artist_uri" + k];
        if (!uri) break;
        artists.push({ id: idOf(uri), name: m["artist_name" + k] || "" });
      }
    }
    return {
      uri: item.uri || "",
      uid: item.uid || "",
      id: idOf(item.uri),
      title: item.name || m.title || "",
      album: (item.album && item.album.name) || m.album_title || "",
      albumUri: (item.album && item.album.uri) || m.album_uri || "",
      artists: artists.filter((a) => a.id),
    };
  }

  // Миттєві перевірки. Повертає причину, "allow" або null
  function quickCheck(t) {
    if (db.allowTracks[t.id]) return "allow";
    if (db.blockTracks[t.id]) return "трек у чорному списку";
    const blocked = t.artists.find((a) => db.blockArtists[a.id]);
    if (blocked) return `виконавець у чорному списку: ${blocked.name}`;
    if (db.settings.checkTitle) {
      if (textLang(t.title) === "ru") return "російська назва";
      if (textLang(t.album) === "ru" && textLang(t.title) !== "ua") return "російська назва альбому";
      if (db.settings.checkMentions && mentionsRussia(`${t.title} ${t.album}`)) return "назва згадує росію";
    }
    return null;
  }

  function cachedDecision(t) {
    const q = quickCheck(t);
    if (q === "allow") return "";
    if (q) return q;
    const c = db.trackCache[t.id];
    if (c && Date.now() - c.t < (c.r ? 90 : 7) * DAY) return c.r;
    return undefined; // невідомо — треба перевіряти
  }

  // Повна перевірка: країна → опис → текст. Результат кешується.
  const trackInflight = new Map();
  // Перший «так» з кількох паралельних перевірок; "" — якщо всі сказали «ні»
  function firstTruthy(promises) {
    return new Promise((resolve) => {
      let left = promises.length;
      if (!left) return resolve("");
      const done = () => --left === 0 && resolve("");
      for (const p of promises) p.then((v) => (v ? resolve(v) : done()), done);
    });
  }

  function lyricsReason(lyr) {
    const lang = longLang(lyr);
    if (lang === "ru") return "текст пісні російською";
    if (db.settings.checkMentions && lang !== "ua" && mentionsRussia(lyr)) return "текст пісні згадує росію";
    return "";
  }

  // Повна перевірка. Усі джерела стартують одночасно; перше вирішальне — і все.
  // bg = true для перевірок наперед: вони не заважають поточному треку.
  function fullCheck(t, bg = false) {
    const pre = cachedDecision(t);
    if (pre !== undefined) return Promise.resolve(pre);
    if (trackInflight.has(t.id)) {
      const running = trackInflight.get(t.id);
      if (!bg) running.ctx.bg = false; // тепер це поточний трек — підвищуємо пріоритет
      return running;
    }
    const ctx = { bg };
    let scoreInfo = null;
    const p = (async () => {
      const artists = t.artists.filter((a) => !db.allowArtists[a.id]);
      const checks = [];
      // Швидкі: опис виконавця і текст пісні (секунда-дві)
      if (db.settings.checkBio && artists.length) {
        checks.push(Promise.all(artists.map((a) => bioVerdict(a.id, a.name))).then((b) => b.find(Boolean) || ""));
      }
      if (db.settings.checkLyrics) checks.push(fetchLyrics(t).then(lyricsReason));
      // Повільніші: бали походження і лейбл
      checks.push(
        Promise.all([Promise.all(artists.map((a) => artistScore(a, ctx))), labelScore(t.albumUri, ctx)]).then(
          ([scores, label]) => {
            if (label.s >= 10) return label.why; // російський лейбл — однозначно
            let best = { s: 0, why: [] };
            let bestName = "";
            scores.forEach((sc, i) => {
              if (sc.s > best.s || !bestName) {
                best = sc;
                bestName = artists[i].name;
              }
            });
            const total = (artists.length ? best.s : 0) + label.s;
            const why = [...best.why, ...(label.s > 0 && label.why ? [`${label.why} +${label.s}`] : [])];
            scoreInfo = { total, anyNegative: scores.some((sc) => sc.s < 0) };
            log(`бали «${t.title}»: ${total} (${why.join("; ") || "немає ознак"})`);
            return total >= threshold() ? `ймовірно росія (${total} б.): ${bestName} — ${why.join("; ")}` : "";
          }
        )
      );
      const reason = await firstTruthy(checks);
      if (reason) return reason;
      // Суворий режим: кирилична назва без жодних доказів «проти»
      if (
        db.settings.strictCyrillic &&
        textLang(t.title) === "cyr" &&
        scoreInfo &&
        scoreInfo.total >= 0 &&
        !scoreInfo.anyNegative
      ) {
        return "кирилична назва, походження неясне (суворий режим)";
      }
      return "";
    })()
      .then((r) => {
        db.trackCache[t.id] = { r, t: Date.now() };
        save();
        return r;
      })
      .catch((e) => {
        log("помилка перевірки треку", t.title, e);
        return "";
      })
      .finally(() => trackInflight.delete(t.id));
    p.ctx = ctx;
    trackInflight.set(t.id, p);
    return p;
  }

  // ───────────────────────── Пауза й тиша ─────────────────────────
  // Поки трек перевіряється, він стоїть на паузі й без звуку: нічого не чути і нічого не зараховується.
  let weMuted = false;
  let wePaused = false;
  function hold() {
    if (!db.settings.muteWhileChecking) return;
    try {
      if (S.Player.getMute && S.Player.setMute && !S.Player.getMute()) {
        S.Player.setMute(true);
        weMuted = true;
      }
    } catch (e) {
      /* */
    }
    try {
      if (S.Player.isPlaying && S.Player.isPlaying()) {
        S.Player.pause();
        wePaused = true;
      }
    } catch (e) {
      /* */
    }
  }
  function release() {
    if (wePaused) {
      wePaused = false;
      try {
        S.Player.play();
      } catch (e) {
        /* */
      }
    }
    if (weMuted) {
      weMuted = false;
      // невелика затримка, щоб не було клацання на старті треку
      setTimeout(() => {
        try {
          S.Player.setMute(false);
        } catch (e) {
          /* */
        }
      }, 150);
    }
  }

  // ───────────────────────── Плеєр ─────────────────────────
  let token = 0;
  const currentUri = () => S.Player.data && S.Player.data.item && S.Player.data.item.uri;

  function skip(t, reason) {
    db.stats.skipped++;
    save();
    log(`пропуск «${t.title}» — ${reason}`);
    notify(`⏭ Пропущено «${t.title}» — ${reason}`);
    S.Player.next(); // пауза й тиша лишаються до рішення про наступний трек
  }

  async function onSongChange() {
    const my = ++token;
    if (!db.settings.enabled) return release();
    const t = trackInfo(S.Player.data && S.Player.data.item);
    if (!t || !t.uri.startsWith("spotify:track:")) return release();

    const known = cachedDecision(t);
    if (known !== undefined) {
      if (known) {
        hold();
        return skip(t, known);
      }
      release();
      return prefetchQueue();
    }

    // Рішення ще немає — пауза, тиша, перевірка
    hold();
    const check = fullCheck(t);
    const reason = await Promise.race([check, sleep(6000).then(() => null)]);
    if (my !== token || currentUri() !== t.uri) return;
    if (reason) return skip(t, reason);
    release();
    if (reason === null) {
      // перевірка затяглася: граємо, але якщо вердикт з'явиться за 20 с — пропускаємо
      const late = await Promise.race([check, sleep(20000).then(() => "")]);
      if (late && my === token && currentUri() === t.uri) {
        hold();
        skip(t, late);
      }
    }
    prefetchQueue();
  }

  // Перевіряємо наступні треки наперед і прибираємо заблоковані з черги
  let prefetching = false;
  async function prefetchQueue() {
    if (prefetching) return;
    prefetching = true;
    try {
      const next = ((S.Queue && S.Queue.nextTracks) || []).slice(0, 8);
      for (const n of next) {
        const t = trackInfo(n.contextTrack || n);
        if (!t || !t.uri.startsWith("spotify:track:")) continue;
        if (!t.uid && n.contextTrack && n.contextTrack.uid) t.uid = n.contextTrack.uid;
        const reason = await fullCheck(t, true);
        if (reason) await removeFromQueue(t, reason);
      }
    } catch (e) {
      /* черга недоступна */
    } finally {
      prefetching = false;
    }
  }

  async function removeFromQueue(t, reason) {
    const api = S.Platform && S.Platform.PlayerAPI;
    if (!api || !api.removeFromQueue || !t.uid) return;
    try {
      await api.removeFromQueue([{ uri: t.uri, uid: t.uid }]);
      db.stats.removed++;
      save();
      log(`прибрано з черги «${t.title}» — ${reason}`);
    } catch (e) {
      /* Spotify не дозволив — трек пропуститься в момент старту */
    }
  }

  S.Player.addEventListener("songchange", onSongChange);

  // ───────────────────────── Контекстне меню (ПКМ) ─────────────────────────
  const isArtist = (uris) => uris.length === 1 && uris[0].startsWith("spotify:artist:");
  const isTrack = (uris) => uris.length === 1 && uris[0].startsWith("spotify:track:");
  const artistName = (id) =>
    db.blockArtists[id] || db.allowArtists[id] || (db.cache[id] && db.cache[id].name) || id;

  const CM = S.ContextMenu.Item;
  const menu = (label, fn, when) => new CM(label, fn, when).register();

  menu(
    "🚫 No Russia Songs: заблокувати виконавця",
    ([uri]) => {
      const id = idOf(uri);
      db.blockArtists[id] = artistName(id);
      delete db.allowArtists[id];
      listsChanged();
      notify("Виконавця заблоковано");
    },
    (uris) => isArtist(uris) && !db.blockArtists[idOf(uris[0])]
  );
  menu(
    "↩️ No Russia Songs: розблокувати виконавця",
    ([uri]) => {
      delete db.blockArtists[idOf(uri)];
      listsChanged();
      notify("Виконавця розблоковано");
    },
    (uris) => isArtist(uris) && !!db.blockArtists[idOf(uris[0])]
  );
  menu(
    "✅ No Russia Songs: завжди дозволяти виконавця",
    ([uri]) => {
      const id = idOf(uri);
      db.allowArtists[id] = artistName(id);
      delete db.blockArtists[id];
      listsChanged();
      notify("Виконавця додано до білого списку");
    },
    (uris) => isArtist(uris) && !db.allowArtists[idOf(uris[0])]
  );
  menu(
    "↩️ No Russia Songs: прибрати з білого списку",
    ([uri]) => {
      delete db.allowArtists[idOf(uri)];
      listsChanged();
      notify("Прибрано з білого списку");
    },
    (uris) => isArtist(uris) && !!db.allowArtists[idOf(uris[0])]
  );
  menu(
    "🚫 No Russia Songs: заблокувати трек",
    ([uri]) => {
      const id = idOf(uri);
      db.blockTracks[id] = id;
      delete db.allowTracks[id];
      listsChanged();
      notify("Трек заблоковано");
    },
    (uris) => isTrack(uris) && !db.blockTracks[idOf(uris[0])]
  );
  menu(
    "✅ No Russia Songs: дозволити цей трек",
    ([uri]) => {
      const id = idOf(uri);
      db.allowTracks[id] = id;
      delete db.blockTracks[id];
      listsChanged();
      notify("Трек дозволено");
    },
    (uris) => isTrack(uris) && !db.allowTracks[idOf(uris[0])]
  );

  // ───────────────────────── Кнопка біля плеєра ─────────────────────────
  function blockCurrent() {
    const t = trackInfo(S.Player.data && S.Player.data.item);
    if (!t || !t.artists.length) return notify("Немає даних про виконавця", true);
    const a = t.artists[0];
    db.blockArtists[a.id] = a.name;
    delete db.allowArtists[a.id];
    listsChanged();
    notify(`🚫 Заблоковано: ${a.name}`);
    hold();
    S.Player.next();
  }
  try {
    if (S.Playbar && S.Playbar.Button) {
      new S.Playbar.Button(
        "No Russia Songs: заблокувати виконавця й пропустити",
        `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8zm3.6-3.3 7.7 7.7a5 5 0 0 1-7.7-7.7z"/></svg>`,
        blockCurrent
      );
    }
  } catch (e) {
    log("кнопку плеєра не додано", e);
  }

  // ───────────────────────── Меню налаштувань ─────────────────────────
  function listHtml(title, obj) {
    const entries = Object.entries(obj);
    const rows = entries.length
      ? entries.map(([, name]) => `<li>${String(name).replace(/</g, "&lt;")}</li>`).join("")
      : "<li><i>порожньо</i></li>";
    return `<h3 style="margin:12px 0 4px">${title} (${entries.length})</h3><ul style="margin:0;padding-left:20px">${rows}</ul>`;
  }

  function showLists() {
    const ruCached = {};
    for (const [id, c] of Object.entries(db.cache)) if (c.v === "ru") ruCached[id] = c.name || id;
    S.PopupModal.display({
      title: "No Russia Songs",
      content:
        `<div style="font-size:14px;line-height:1.5">` +
        `<p>Пропущено треків: <b>${db.stats.skipped}</b> · прибрано з черги наперед: <b>${db.stats.removed}</b></p>` +
        listHtml("Чорний список виконавців", db.blockArtists) +
        listHtml("Білий список виконавців", db.allowArtists) +
        listHtml("Знайдено автоматично (країна — росія)", ruCached) +
        `<p style="margin-top:12px;opacity:.7">Заблоковані треки: ${Object.keys(db.blockTracks).length}, дозволені треки: ${Object.keys(db.allowTracks).length}</p>` +
        `</div>`,
      isLarge: true,
    });
  }

  function showKeys() {
    const box = document.createElement("div");
    box.style.cssText = "font-size:14px;line-height:1.5;display:grid;gap:10px";
    const field = (label, key, hint) => {
      const wrap = document.createElement("label");
      wrap.style.cssText = "display:grid;gap:4px";
      wrap.innerHTML = `<b>${label}</b><span style="opacity:.7">${hint}</span>`;
      const input = document.createElement("input");
      input.type = "password";
      input.value = db.keys[key] || "";
      input.style.cssText = "padding:8px;border-radius:4px;border:1px solid #555;background:#121212;color:#fff";
      input.addEventListener("change", () => {
        db.keys[key] = input.value.trim();
        if (key === "discogs") db.discogsCache = {};
        if (key === "lastfm") db.lastfmCache = {};
        db.trackCache = {};
        save();
        notify("Ключ збережено");
      });
      wrap.appendChild(input);
      box.appendChild(wrap);
    };
    field("Discogs token", "discogs", "discogs.com → Settings → Developers → Generate new token");
    field("Last.fm API key", "lastfm", "last.fm/api/account/create → API key");
    S.PopupModal.display({ title: "No Russia Songs — ключі", content: box });
  }

  function toggle(label, key) {
    return new S.Menu.Item(label, db.settings[key], (self) => {
      db.settings[key] = !db.settings[key];
      self.setState(db.settings[key]);
      if (key !== "notify" && key !== "muteWhileChecking") db.trackCache = {};
      save();
    });
  }

  try {
    new S.Menu.SubMenu("No Russia Songs", [
      toggle("Увімкнено", "enabled"),
      toggle("Перевіряти назву", "checkTitle"),
      toggle("Країна: MusicBrainz", "checkCountry"),
      toggle("Країна: Wikidata", "checkWikidata"),
      toggle("Міста слухачів", "checkCities"),
      toggle("Лейбл", "checkLabel"),
      toggle("Схожі виконавці", "checkRelated"),
      toggle("Чутливий поріг (7 балів замість 10)", "sensitive"),
      toggle("Перевіряти опис виконавця", "checkBio"),
      toggle("Перевіряти текст пісні", "checkLyrics"),
      toggle("Ловити згадки росії", "checkMentions"),
      toggle("Пауза й тиша під час перевірки", "muteWhileChecking"),
      toggle("Суворий режим для кирилиці", "strictCyrillic"),
      toggle("Сповіщення", "notify"),
      new S.Menu.Item("Показати списки", false, showLists),
      new S.Menu.Item("Ключі Discogs / Last.fm", false, showKeys),
      new S.Menu.Item("Очистити кеш перевірок", false, () => {
        for (const k of ["cache", "areaCache", "bioCache", "trackCache", "wdCache", "ovCache", "labelCache", "albumLabel", "discogsCache", "lastfmCache"]) db[k] = {};
        save();
        notify("Кеш очищено");
      }),
    ]).register();
  } catch (e) {
    log("меню не додано", e);
  }

  log("запущено");
  onSongChange();
})();
