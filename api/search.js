// Vercel Serverless Function: cari & ambil detail film/series/anime.
//   Film & series : TMDB  (butuh API key, simpan di Environment Variables Vercel)
//   Anime         : AniList (utama, tanpa key), Jikan/MyAnimeList (cadangan)
//
//   GET /api/search?q=judul               -> daftar hasil dari TMDB + Jikan
//   GET /api/search?src=movie|tv&id=123   -> detail satu judul TMDB (studio, tahun selesai, dll.)
//
// Environment Variable: TMDB_API_KEY  (boleh berisi API Key v3 ATAU "API Read Access Token" v4)

const TMDB = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p/";

const GENRE_MAP = {
  "science fiction": ["Sci-Fi"],
  "sci-fi & fantasy": ["Sci-Fi", "Fantasy"],
  "action & adventure": ["Action", "Adventure"],
  "war & politics": ["War"],
  kids: ["Family"],
  documentary: ["Documentary"],
  "tv movie": [],
  "award winning": [],
  "avant garde": [],
  erotica: [],
  hentai: [],
};

function mapGenres(names) {
  const out = [];
  (names || []).forEach((n) => {
    const m = GENRE_MAP[String(n).toLowerCase()];
    (m === undefined ? [n] : m).forEach((g) => {
      if (g && out.indexOf(g) < 0) out.push(g);
    });
  });
  return out.slice(0, 6);
}

const yr = (s) => (s && /^\d{4}/.test(s) ? parseInt(s.slice(0, 4), 10) : null);

function parseDuration(s) {
  if (!s) return null;
  const h = /(\d+)\s*hr/.exec(s),
    m = /(\d+)\s*min/.exec(s);
  const t = (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0);
  return t || null;
}

async function tmdb(path, params) {
  const key = process.env.TMDB_API_KEY || process.env.TMDB_READ_TOKEN || "";
  if (!key) {
    const e = new Error("TMDB belum dikonfigurasi");
    e.code = "no_key";
    throw e;
  }
  const url = new URL(TMDB + path);
  Object.keys(params || {}).forEach((k) => url.searchParams.set(k, params[k]));
  const headers = { accept: "application/json" };
  if (key.length > 60) headers.Authorization = "Bearer " + key; // token v4
  else url.searchParams.set("api_key", key); // key v3
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) {
    const e = new Error("TMDB " + r.status);
    e.code = r.status === 401 ? "bad_key" : "upstream";
    throw e;
  }
  return r.json();
}

async function searchTmdb(q) {
  const j = await tmdb("/search/multi", { query: q, language: "en-US", include_adult: "false", page: "1" });
  return (j.results || [])
    .filter((r) => r.media_type === "movie" || r.media_type === "tv")
    // anime Jepang sudah dicakup Jikan; hindari duplikat
    .filter((r) => !(r.original_language === "ja" && (r.genre_ids || []).indexOf(16) >= 0))
    .slice(0, 6)
    .map((r) => ({
      src: "tmdb",
      kind: r.media_type,
      id: r.id,
      title: r.title || r.name || "",
      type: r.media_type === "tv" ? "Series" : "Movie",
      year: yr(r.release_date || r.first_air_date),
      poster: r.poster_path ? IMG + "w500" + r.poster_path : "",
      thumb: r.poster_path ? IMG + "w92" + r.poster_path : "",
    }));
}

const AL_QUERY =
  "query($q:String){Page(perPage:6){media(search:$q,type:ANIME,isAdult:false,sort:[SEARCH_MATCH,POPULARITY_DESC]){id title{romaji english}format status startDate{year}endDate{year}seasonYear episodes duration genres studios(isMain:true){nodes{name}}coverImage{large medium}}}}";
const AL_FORMAT = { MOVIE: "Movie", TV: "TV", TV_SHORT: "Short", OVA: "OVA", ONA: "ONA", SPECIAL: "Special", MUSIC: "Music" };

function mapAniList(j) {
  const ms = (((j || {}).data || {}).Page || {}).media || [];
  return ms.map((x) => {
    const film = x.format === "MOVIE",
      ongoing = !film && (x.status === "RELEASING" || x.status === "HIATUS"),
      finished = x.status === "FINISHED" || x.status === "CANCELLED",
      from = (x.startDate && x.startDate.year) || x.seasonYear || null,
      to = (x.endDate && x.endDate.year) || null,
      cv = x.coverImage || {};
    return {
      src: "anilist",
      kind: "anime",
      id: x.id,
      title: (x.title && (x.title.english || x.title.romaji)) || "",
      type: "Anime",
      sub: AL_FORMAT[x.format] || "",
      year: from,
      yearEnd: !film && finished && to ? to : null,
      ongoing,
      genres: mapGenres(x.genres || []),
      studio: (x.studios && x.studios.nodes && x.studios.nodes[0] && x.studios.nodes[0].name) || "",
      poster: cv.large || cv.medium || "",
      thumb: cv.medium || cv.large || "",
      episodes: x.episodes || null,
      runtime: x.duration || null,
    };
  });
}

async function searchAniList(q, budget) {
  try {
    const r = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ query: AL_QUERY, variables: { q } }),
      signal: AbortSignal.timeout(budget),
    });
    if (!r.ok) throw new Error("AniList HTTP " + r.status);
    const j = await r.json();
    if (j.errors) throw new Error("AniList error");
    return mapAniList(j);
  } catch (e) {
    throw e && e.name === "TimeoutError" ? new Error("AniList timeout") : e;
  }
}

function mapJikan(j) {
  return (j.data || []).map((x) => {
    const p = (x.aired && x.aired.prop) || {},
      from = (p.from && p.from.year) || x.year || null,
      to = (p.to && p.to.year) || null,
      film = x.type === "Movie",
      jpg = (x.images && x.images.jpg) || {};
    return {
      src: "jikan",
      kind: "anime",
      id: x.mal_id,
      title: x.title_english || x.title || "",
      type: "Anime",
      sub: x.type || "",
      year: from,
      yearEnd: !film && !x.airing && to ? to : null,
      ongoing: !film && !!x.airing,
      genres: mapGenres((x.genres || []).map((g) => g.name)),
      studio: (x.studios && x.studios[0] && x.studios[0].name) || "",
      poster: jpg.large_image_url || jpg.image_url || "",
      thumb: jpg.small_image_url || jpg.image_url || "",
      episodes: x.episodes || null,
      runtime: film ? parseDuration(x.duration) : null,
    };
  });
}

async function searchJikan(q, budget) {
  const url = "https://api.jikan.moe/v4/anime?" + new URLSearchParams({ q, limit: "6", sfw: "true" });
  const headers = { accept: "application/json", "user-agent": "KarcisFilm/1.0 (+https://karcis-film.vercel.app)" };
  const t0 = Date.now();
  let last;
  for (let i = 0; i < 2; i++) {
    const left = budget - (Date.now() - t0);
    if (left < 1200) break;
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(left) });
      if (r.ok) return mapJikan(await r.json());
      last = new Error("Jikan HTTP " + r.status);
      if (r.status !== 429 && r.status < 500) break; // bukan gangguan sementara: jangan diulang
    } catch (e) {
      last = new Error("Jikan " + (e && e.name === "TimeoutError" ? "timeout" : (e && e.message) || "error"));
      break;
    }
    await new Promise((res) => setTimeout(res, 600));
  }
  throw last || new Error("Jikan timeout");
}

async function searchAnime(q, budget) {
  const t0 = Date.now(),
    errs = [];
  try {
    return await searchAniList(q, Math.round(budget * 0.55));
  } catch (e) {
    errs.push((e && e.message) || "AniList error");
  }
  const left = budget - (Date.now() - t0);
  if (left >= 1200) {
    try {
      return await searchJikan(q, left);
    } catch (e) {
      errs.push((e && e.message) || "Jikan error");
    }
  }
  throw new Error(errs.join("; "));
}

async function detailTmdb(kind, id) {
  const d = await tmdb("/" + kind + "/" + id, { language: "en-US" });
  const first = (a) => (a && a[0] && a[0].name) || "";
  const base = {
    title: d.title || d.name || "",
    genres: mapGenres((d.genres || []).map((g) => g.name)),
    poster: d.poster_path ? IMG + "w500" + d.poster_path : "",
  };
  if (kind === "movie") {
    return Object.assign(base, {
      type: "Movie",
      year: yr(d.release_date),
      studio: first(d.production_companies),
      runtime: d.runtime || null,
    });
  }
  const running = ["Returning Series", "In Production", "Planned", "Pilot"].indexOf(d.status) >= 0;
  return Object.assign(base, {
    type: "Series",
    year: yr(d.first_air_date),
    ongoing: running,
    yearEnd: running ? null : yr(d.last_air_date),
    studio: first(d.production_companies) || first(d.networks),
    episodes: d.number_of_episodes || null,
    runtime: (d.episode_run_time && d.episode_run_time[0]) || null,
  });
}

function send(res, code, body, cache) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (cache) res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.end(JSON.stringify(body));
}

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
  const query = req.query || Object.fromEntries(new URL(req.url, "http://x").searchParams);
  try {
    // detail satu judul TMDB
    if (query.src && query.id) {
      if (!/^(movie|tv)$/.test(query.src) || !/^\d{1,9}$/.test(String(query.id))) return send(res, 400, { error: "Parameter tidak valid" });
      return send(res, 200, { item: await detailTmdb(query.src, query.id) }, true);
    }
    // pencarian
    const q = String(query.q || "").trim().slice(0, 100);
    if (q.length < 2) return send(res, 200, { results: [], warnings: [] });
    const part = String(query.s || "");
    const tmdbWarn = (e) => (e && e.code === "no_key" ? "tmdb_no_key" : e && e.code === "bad_key" ? "tmdb_bad_key" : "tmdb_error");
    // Mode terpisah: film/series dan anime dicari lewat permintaan sendiri-sendiri
    if (part === "tmdb") {
      try {
        return send(res, 200, { results: await searchTmdb(q), warnings: [] }, true);
      } catch (e) {
        return send(res, 200, { results: [], warnings: [tmdbWarn(e)], detail: { tmdb: (e && e.message) || "error" } });
      }
    }
    if (part === "anime") {
      try {
        return send(res, 200, { results: await searchAnime(q, 8500), warnings: [] }, true);
      } catch (e) {
        return send(res, 200, { results: [], warnings: ["anime_error"], detail: { anime: (e && e.message) || "error" } });
      }
    }
    // Mode gabungan (tanpa parameter s): tetap tersedia
    const [t, a] = await Promise.allSettled([searchTmdb(q), searchAnime(q, 4000)]);
    const warnings = [];
    if (t.status === "rejected") warnings.push(tmdbWarn(t.reason));
    const detail = {};
    if (a.status === "rejected") {
      warnings.push("anime_error");
      detail.anime = (a.reason && a.reason.message) || "error";
    }
    if (t.status === "rejected") detail.tmdb = (t.reason && t.reason.message) || "error";
    if (t.status === "rejected" && a.status === "rejected") return send(res, 502, { error: "Layanan data film tidak bisa dihubungi", warnings, detail });
    const tm = t.status === "fulfilled" ? t.value : [],
      an = a.status === "fulfilled" ? a.value : [];
    // urutan: kategori yang lebih relevan dulu; sederhana: TMDB 4 teratas, lalu anime, lalu sisanya
    const results = tm.slice(0, 4).concat(an.slice(0, 4), tm.slice(4), an.slice(4)).slice(0, 8);
    return send(res, 200, warnings.length ? { results, warnings, detail } : { results, warnings }, warnings.length === 0);
  } catch (e) {
    const code = e && e.code === "no_key" ? 503 : 502;
    return send(res, code, { error: e && e.code === "no_key" ? "TMDB_API_KEY belum diatur" : "Gagal mengambil data" });
  }
};
