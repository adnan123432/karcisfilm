(function () {
    const SUPABASE_URL = "https://ydhedhvvcxekpqpusyhg.supabase.co";
  const SUPABASE_KEY = "sb_publishable_Mwl3Vtvsa49fgBgOl8ip8w_FhRtYjFI";

  const supabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
  );

  let currentUser = null;
  let viewOnly = false,
    userName = "",
    offline = false,
    offlineUid = null,
    syncedSnap = null,
    needPublicSync = false,
    pub = null,
    pubTimer = null,
    autoMeta = null,
    acTimer = 0,
    acSeq = 0,
    acCtl = null,
    acItems = [],
    acIdx = -1;
  const colorCache = new Map();
  const KEY = "karcis-film-v1",
    PK = "karcis-prefs";
  const LABEL = { watching: "Sedang ditonton", watched: "Sudah ditonton", plan: "Ingin ditonton" };
  const TYPES = ["Anime", "Series", "Movie"];
  let typeF = "";
  let fg = [],
    films = [],
    tab = "watching",
    genreF = "",
    view = "grid",
    editId = null,
    rate = 0,
    status = "watching",
    confirmId = null,
    posterData = "",
    anim = true,
    toastT = 0;
  const $ = (id) => document.getElementById(id);
  const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
  function esc(s) {
    return String(s == null ? "" : s).replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  }
  function hue(t) {
    let h = 0;
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 360;
    return h;
  }
  function today() {
    const d = new Date();
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }
  function fmtDate(s) {
    if (!s) return "";
    const d = new Date(s + "T00:00:00");
    return isNaN(d)
      ? s
      : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  }
  function yearLabel(f) {
    if (!f || !f.year) return "";
    if (f.ongoing) return f.year + "\u2013Sekarang";
    if (f.yearEnd && Number(f.yearEnd) !== Number(f.year)) return f.year + "\u2013" + f.yearEnd;
    return String(f.year);
  }
  function trailer(f) {
    return (
      "https://www.youtube.com/results?search_query=" +
      encodeURIComponent(f.title + " " + (f.year || "") + " trailer")
    );
  }
  function toast(m, act) {
    const t = $("toast"),
      b = $("toastAct");
    $("toastMsg").textContent = m;
    clearTimeout(toastT);
    if (act) {
      b.hidden = false;
      b.textContent = act.label;
      b.onclick = () => {
        clearTimeout(toastT);
        t.classList.remove("on");
        act.fn();
      };
      t.classList.add("has-act");
    } else {
      b.hidden = true;
      b.onclick = null;
      t.classList.remove("has-act");
    }
    t.classList.add("on");
    toastT = setTimeout(() => t.classList.remove("on"), act ? 6000 : 2200);
  }
  function savePrefs() {
    try {
      localStorage.setItem(
        PK,
        JSON.stringify({ t: document.documentElement.dataset.theme || "", v: view }),
      );
    } catch (e) {}
  }
  function load() {
    try {
      const p = JSON.parse(localStorage.getItem(PK) || "{}");
      if (p.t) document.documentElement.dataset.theme = p.t;
      if (p.v) view = p.v;
    } catch (e) {}
    try {
      const r = localStorage.getItem(KEY);
      if (r) {
        films = JSON.parse(r);
        // Konversi rating lama (skala 1-5) ke skala baru (0-10), satu kali saja.
        if (!localStorage.getItem("karcis-rating-v2")) {
          films.forEach((f) => {
            if (Number(f.rating) > 0 && Number(f.rating) <= 5) {
              f.rating = Number((Number(f.rating) * 2).toFixed(1));
            }
          });
          localStorage.setItem("karcis-rating-v2", "1");
          localStorage.setItem(KEY, JSON.stringify(films));
        }
        return;
      }
    } catch (e) {}
    films = [
      {
        id: 1,
        title: "Inception",
        year: 2010,
        studio: "Warner Bros. Pictures",
        genre: "Fiksi ilmiah",
        status: "watched",
        rating: 5,
        date: "2024-03-12",
        note: "Contoh data. Ending-nya masih bikin berdebat.",
        progress: "",
        added: 3,
      },
      {
        id: 2,
        title: "Spirited Away",
        year: 2001,
        studio: "Studio Ghibli",
        genre: "Animasi",
        status: "watched",
        rating: 5,
        date: "2024-06-02",
        note: "",
        progress: "",
        added: 2,
      },
      {
        id: 3,
        title: "Parasite",
        year: 2019,
        studio: "Barunson E&A",
        genre: "Thriller",
        status: "watching",
        rating: 0,
        date: "",
        note: "",
        progress: "Menit ke-45",
        pct: 40,
        added: 1,
      },
    ];
  }
  
// ---- Perubahan offline: simpan di perangkat, gabungkan saat online ----
function pendKey(uid) {
  return "karcis-pending-" + uid;
}
function readPending(uid) {
  try {
    const r = localStorage.getItem(pendKey(uid));
    return r ? JSON.parse(r) : null;
  } catch (e) {
    return null;
  }
}
function markPending() {
  const uid = currentUser ? currentUser.id : offlineUid;
  if (!uid) return;
  try {
    // simpan kondisi terakhir yang sudah sinkron sebagai pembanding (hanya sekali)
    if (!localStorage.getItem(pendKey(uid)))
      localStorage.setItem(pendKey(uid), JSON.stringify({ base: syncedSnap ? JSON.parse(syncedSnap) : [], at: Date.now() }));
  } catch (e) {}
  document.body.classList.add("has-pending");
}
function clearPending(uid) {
  try {
    localStorage.removeItem(pendKey(uid));
  } catch (e) {}
  document.body.classList.remove("has-pending");
}
// Gabung tiga arah per ID: base (terakhir sinkron), local (perubahan di perangkat ini), cloud (kondisi server)
function mergeFilms(base, local, cloud) {
  const idx = (a) => {
    const m = new Map();
    (Array.isArray(a) ? a : []).forEach((f) => m.set(f.id, f));
    return m;
  };
  const B = idx(base),
    L = idx(local),
    C = idx(cloud),
    same = (x, y) => JSON.stringify(x) === JSON.stringify(y),
    out = [],
    ids = Array.from(L.keys()).concat(Array.from(C.keys()).filter((k) => !L.has(k)));
  ids.forEach((id) => {
    const b = B.get(id),
      l = L.get(id),
      c = C.get(id);
    if (l) {
      if (!b || !same(l, b)) out.push(l); // baru dibuat / diubah di perangkat ini: versi perangkat menang
      else if (c) out.push(c); // tidak diubah di sini: ikut versi server
      // tidak ada di server (dihapus dari perangkat lain): ikut terhapus
    } else if (c) {
      if (b && same(b, c)) return; // dihapus di sini, server tidak berubah: tetap terhapus
      out.push(c); // baru dari perangkat lain, atau diubah di sana: pertahankan (hindari kehilangan data)
    }
  });
  return out;
}
async function syncPending(uid, cloud, local) {
  const pend = readPending(uid);
  if (!pend) return null;
  const merged = mergeFilms(pend.base, local, cloud);
  let error;
  try {
    ({ error } = await supabase.from("film_library").upsert({ user_id: uid, films: merged }));
  } catch (e) {
    error = e;
  }
  if (error) return { ok: false };
  clearPending(uid);
  syncedSnap = JSON.stringify(merged);
  try {
    localStorage.setItem(KEY + "-" + uid, JSON.stringify(merged));
  } catch (e) {}
  needPublicSync = true;
  return { ok: true, films: merged };
}
async function retrySync() {
  if (!currentUser || !readPending(currentUser.id)) return;
  const { data, error } = await supabase.from("film_library").select("films").eq("user_id", currentUser.id).maybeSingle();
  if (error) return;
  const r = await syncPending(currentUser.id, Array.isArray(data && data.films) ? data.films : [], films);
  if (r && r.ok) {
    films = r.films;
    render();
    syncPublic();
    toast("Perubahan offline disinkronkan");
  }
}

async function saveCloud() {
  if (offline) {
    markPending();
    setTimeout(() => toast("Tersimpan di perangkat. Akan disinkronkan saat online."), 700);
    return;
  }
  if (!currentUser) return;

  let error;
  try {
    ({ error } = await supabase.from("film_library").upsert({ user_id: currentUser.id, films: films }));
  } catch (e) {
    error = e;
  }

  if (error) {
    if (isNetErr(error)) {
      markPending();
      toast("Belum ada koneksi. Perubahan tersimpan di perangkat dan disinkronkan nanti.");
    } else {
      console.error(error);
      toast("Gagal menyimpan ke database: " + error.message);
    }
  } else {
    clearPending(currentUser.id);
    syncedSnap = JSON.stringify(films);
    syncPublic();
  }
}

function save() {
  try {
    const uid = currentUser ? currentUser.id : offlineUid;
    if (uid) localStorage.setItem(KEY + "-" + uid, JSON.stringify(films));
  } catch (e) {
    console.error(e);
  }

  saveCloud();
}


  const shown = {};
  function count(id, val, dec) {
    const el = $(id);
    if (val == null) {
      el.textContent = "–";
      shown[id] = 0;
      return;
    }
    const from = shown[id] || 0,
      t0 = performance.now();
    shown[id] = val;
    if (reduce || from === val) {
      el.textContent = dec ? val.toFixed(1) : val;
      return;
    }
    (function step(t) {
      const p = Math.min(1, (t - t0) / 800),
        e = 1 - Math.pow(1 - p, 3),
        v = from + (val - from) * e;
      el.textContent = dec ? v.toFixed(1) : Math.round(v);
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }
  function tabsUI(c) {
    document.querySelectorAll(".tab").forEach((b) => {
      const on = b.dataset.t === tab;
      b.setAttribute("aria-selected", on);
      b.querySelector("i").textContent = c[b.dataset.t];
      if (on) {
        const i = $("ind");
        i.style.width = b.offsetWidth + "px";
        i.style.transform = "translateX(" + b.offsetLeft + "px)";
      }
    });
  }
  function feat() {
    const f = films.filter((x) => x.status === "watching").sort((a, b) => b.added - a.added)[0];
    if (!f) {
      $("feat").innerHTML =
        '<div class="emptyfeat"><div><b>Belum ada yang sedang ditonton</b><p class="hint">Mulai film baru atau pilih dari daftar ingin ditonton.</p></div></div>';
      setPageTint(null);
      return;
    }
    const st = f.poster
      ? "background:radial-gradient(circle at 100% 0%,hsl(var(--ph,250) 85% 55% / .38),transparent 55%),linear-gradient(90deg,hsl(var(--ph,250) 50% 10% / .93),hsl(var(--ph,250) 55% 18% / .55)),url('" +
        esc(f.poster) +
        "') center/cover"
      : "--h:" + hue(f.title);
    const p = f.pct || 0;
    $("feat").innerHTML =
      '<div class="featured' +
      (anim ? " in" : "") +
      '" style="' +
      st +
      '"><svg class="reel" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="50" cy="50" r="9" fill="currentColor"/><circle cx="50" cy="24" r="9" fill="currentColor"/><circle cx="50" cy="76" r="9" fill="currentColor"/><circle cx="24" cy="50" r="9" fill="currentColor"/><circle cx="76" cy="50" r="9" fill="currentColor"/></svg><span class="live">Sedang kamu tonton</span><h2>' +
      esc(f.title) +
      "</h2><p>" +
      esc(f.studio || "Produksi belum diisi") +
      (f.year ? ", " + esc(yearLabel(f)) : "") +
      (gl(f).length ? " — " + esc(gl(f).join(", ")) : "") +
      "</p>" +
      (p || f.progress
        ? '<div class="pbar" role="progressbar" aria-valuenow="' +
          p +
          '" aria-valuemin="0" aria-valuemax="100"><i style="width:' +
          p +
          '%"></i></div><p><b>' +
          (p ? p + "% " : "") +
          esc(f.progress) +
          "</b></p>"
        : "") +
      '<div class="acts"><a class="btn small primary" target="_blank" rel="noopener" href="' +
      trailer(f) +
      '">Tonton trailer</a><button class="btn small" data-a="done" data-id="' +
      f.id +
      '">Tandai selesai</button><button class="btn small" data-a="edit" data-id="' +
      f.id +
      '">Ubah</button></div></div>';
    tintFeat(f);
  }
  function chips() {
    const m = {};
    films.forEach((f) =>
      gl(f).forEach((x) => {
        m[x] = (m[x] || 0) + 1;
      }),
    );
    const g = Object.keys(m).sort((a, b) => m[b] - m[a]);
    if (genreF && !m[genreF]) genreF = "";
    $("chips").innerHTML = g.length
      ? ['<button class="chip" data-g="" aria-pressed="' + !genreF + '">Semua genre</button>']
          .concat(
            g.map(
              (x) =>
                '<button class="chip" data-g="' +
                esc(x) +
                '" aria-pressed="' +
                (genreF === x) +
                '">' +
                esc(x) +
                " " +
                m[x] +
                "</button>",
            ),
          )
          .join("")
      : "";
  }
  function categoryUI() {
    const counts = { Anime: 0, Series: 0, Movie: 0 };
    films.forEach((f) => {
      const type = TYPES.includes(f.type) ? f.type : "Movie";
      counts[type]++;
    });

    const total = films.length;
    const options = [
      { value: "", label: "Semua", count: total },
      { value: "Anime", label: "Anime", count: counts.Anime },
      { value: "Series", label: "Series", count: counts.Series },
      { value: "Movie", label: "Movie", count: counts.Movie },
    ];

    $("categoryFilter").innerHTML =
      '<span class="category-title">Jelajahi koleksi <small>Pilih jenis tontonan</small></span>' +
      options.map((item) =>
        '<button type="button" class="category-chip" data-type="' +
        item.value +
        '" aria-pressed="' +
        (typeF === item.value) +
        '">' +
        item.label +
        '<span class="category-count">' + item.count + '</span>' +
        '</button>'
      ).join("");
  }

  function card(f, i) {
    const tl = trailer(f);
    let acts = "";
    if (viewOnly) {
      acts = '<a class="btn small" target="_blank" rel="noopener" href="' + tl + '">Trailer</a>';
    } else {
      if (f.status === "watching")
        acts +=
          '<button class="btn small primary grow" data-a="done" data-id="' + f.id + '" aria-label="Tandai selesai: ' + esc(f.title) + '">\u2713 Selesai</button>';
      else if (f.status === "plan")
        acts +=
          '<button class="btn small primary grow" data-a="start" data-id="' + f.id + '" aria-label="Mulai menonton: ' + esc(f.title) + '">\u25b6 Mulai</button>';
      else
        acts +=
          '<button class="btn small primary grow" data-a="share" data-id="' + f.id + '" aria-label="Bagikan: ' + esc(f.title) + '">Bagikan</button>';
      acts +=
        '<div class="cmenu-wrap"><button type="button" class="btn small more" data-a="more" data-id="' + f.id +
        '" aria-label="Aksi lainnya: ' + esc(f.title) + '" aria-haspopup="true" aria-expanded="false">\u22ef</button>' +
        '<div class="cmenu">' +
        '<button type="button" data-a="detail" data-id="' + f.id + '">Lihat detail</button>' +
        '<button type="button" data-a="edit" data-id="' + f.id + '">Ubah</button>' +
        '<a target="_blank" rel="noopener" href="' + tl + '">Trailer</a>' +
        '<button type="button" class="danger" data-a="del" data-id="' + f.id + '">Hapus</button>' +
        "</div></div>";
    }
    return (
      '<li class="card' +
      (anim ? " in" : "") +
      '" style="--i:' +
      Math.min(i, 14) +
      '" data-fid="' + f.id + '" data-s="' +
      f.status +
      '"><div class="poster" style="--h:' +
      hue(f.title) +
      '"><div class="pi"' +
      (f.poster ? " style=\"background:url('" + esc(f.poster) + "') center/cover\"" : "") +
      "></div>" +
      (f.rating
        ? '<span class="rate" aria-label="Rating ' + f.rating + ' dari 10">★ ' + Number(f.rating).toFixed(1) + "</span>"
        : "") +
      (f.poster ? "<b></b>" : "<b>" + esc(f.title.charAt(0).toUpperCase()) + "</b>") +
      "<small>" +
      esc(yearLabel(f)) +
      '</small></div><div class="info"><h3><button type="button" class="ttl" data-a="detail" data-id="' + f.id + '">' +
      esc(f.title) +
      '</button></h3><p class="meta">' +
      (f.studio ? esc(f.studio) : "Produksi belum diisi") +
      "</p>" +
      '<div class="tags"><span class="tag type-tag">' + esc(TYPES.includes(f.type) ? f.type : "Movie") + '</span>' +
      gl(f)
        .map((x) => '<span class="tag">' + esc(x) + "</span>")
        .join("") +
      (f.date ? '<span class="tag">' + fmtDate(f.date) + "</span>" : "") +
      "</div>" +
      (f.status === "watching"
        ? (f.pct ? '<div class="pbar"><i style="width:' + f.pct + '%"></i></div>' : "") +
          (f.progress ? '<p class="prog">' + esc(f.progress) + "</p>" : "")
        : "") +
      (f.note ? '<p class="note">' + esc(f.note) + "</p>" : "") +
      '<div class="acts">' + acts + "</div></div></li>"
    );
  }
    function render() {
    const c = { watching: 0, watched: 0, plan: 0 };
    let sum = 0,
      nr = 0,
      yr = 0;
    const y = String(new Date().getFullYear());
    films.forEach((f) => {
      c[f.status]++;
      if (f.status === "watched") {
        if (f.rating) {
          sum += f.rating;
          nr++;
        }
        if ((f.date || "").slice(0, 4) === y) yr++;
      }
    });
    count("n1", c.watched);
    count("n2", yr);
    count("n3", nr ? sum / nr : null, 1);
    $("n2l").textContent = "Selesai tahun " + y;
    feat();
    chips();
    categoryUI();
    filterUI();
    tabsUI(c);
    const q = $("q").value.trim().toLowerCase(),
      s = $("sort").value;
    const arr = films.filter(
      (f) =>
        f.status === tab &&
        (!typeF || (TYPES.includes(f.type) ? f.type : "Movie") === typeF) &&
        (!genreF || gl(f).includes(genreF)) &&
        (!q || (f.title + " " + f.studio + " " + gl(f).join(" ")).toLowerCase().includes(q)),
    );
    arr.sort((a, b) =>
      s === "title"
        ? a.title.localeCompare(b.title)
        : s === "year"
          ? (b.year || 0) - (a.year || 0)
          : s === "rating"
            ? (b.rating || 0) - (a.rating || 0)
            : b.added - a.added,
    );
    const L = $("list");
    L.className = "list" + (view === "list" ? " lv" : "");
    document
      .querySelectorAll("#view button")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === view));
    L.removeAttribute("aria-busy");
    L.innerHTML = arr.length ? arr.map(card).join("") : emptyHTML(!!(q || genreF || typeF), c);
    anim = false;
  }
  const SUG = [
    "Action",
    "Adult",
    "Adventure",
    "Animation",
    "Biography",
    "Crime",
    "Comedy",
    "Drama",
    "Documentery",
    "Fantasy",
    "Family",
    "Film-Noir",
    "Game-Show",
    "Horror",
    "Mystery",
    "News",
    "Romance",
    "Survival",
    "Sci-Fi",
    "Thriller",
    "War",
  ];
  function gl(f) {
    return (
      f.genres ||
      (f.genre
        ? String(f.genre)
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean)
        : [])
    );
  }
  function addG(v) {
    String(v || "")
      .split(",")
      .forEach((x) => {
        x = x.trim();
        if (x && fg.length < 6 && !fg.some((y) => y.toLowerCase() === x.toLowerCase())) fg.push(x);
      });
    drawG();
  }
  function drawG() {
    $("gsel").innerHTML = fg
      .map(
        (g, i) =>
          '<button type="button" class="chip sel" data-rm="' +
          i +
          '" aria-label="Hapus genre ' +
          esc(g) +
          '">' +
          esc(g) +
          " ×</button>",
      )
      .join("");
    $("gsug").innerHTML = SUG.filter((g) => !fg.some((y) => y.toLowerCase() === g.toLowerCase()))
      .map(
        (g) =>
          '<button type="button" class="chip" data-add="' + esc(g) + '">+ ' + esc(g) + "</button>",
      )
      .join("");
  }
  function drawStars() {
    $("stars").innerHTML = [1, 2, 3, 4, 5]
      .map(
        (i) =>
          '<button type="button" data-r="' +
          i +
          '" class="' +
          (i <= rate / 2 ? "on" : "") +
          '" aria-label="' +
          i * 2 +
          ' dari 10">★</button>',
      )
      .join("");
  }
  function syncForm() {
    $("lProg").style.display = status === "watching" ? "" : "none";
    $("lRate").style.display = $("lDate").style.display = status === "watched" ? "" : "none";
    document
      .querySelectorAll("#fStatus button")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === status));
  }
  function syncYear() {
    const t = $("fType").value,
      range = t === "Series" || t === "Anime",
      on = $("fOngoing").checked;
    $("lYearEnd").style.display = range ? "" : "none";
    $("lOngoing").style.display = range ? "" : "none";
    $("yearRow").style.gridTemplateColumns = range ? "" : "1fr";
    $("lYearT").textContent = range ? "Tahun mulai" : "Tahun terbit";
    $("fYearEnd").disabled = on;
    if (on) $("fYearEnd").value = "";
    $("yearHint").textContent =
      t === "Series"
        ? "Series: isi tahun mulai dan tahun selesai, atau centang \u201cMasih tayang\u201d."
        : t === "Anime"
          ? "Anime film: isi satu tahun saja. Anime series: isi tahun mulai dan selesai."
          : "";
  }
  $("fType").addEventListener("change", syncYear);
  $("fOngoing").addEventListener("change", syncYear);
  function openForm(f) {
    editId = f ? f.id : null;
    $("ft").textContent = f ? "Ubah film" : "Tambah film";
    $("fTitle").value = f ? f.title : "";
    $("fType").value = f && TYPES.includes(f.type) ? f.type : "Movie";
    $("fYear").value = f && f.year ? f.year : "";
    $("fYearEnd").value = f && f.yearEnd ? f.yearEnd : "";
    $("fOngoing").checked = !!(f && f.ongoing);
    fg = f ? gl(f).slice() : [];
    $("fGenre").value = "";
    $("fStudio").value = f ? f.studio : "";
    $("fProg").value = f ? f.progress : "";
    $("fPct").value = f && f.pct ? f.pct : 0;
    $("pctv").textContent = $("fPct").value + "%";
    $("fDate").value = f ? f.date : "";
    $("fNote").value = f ? f.note : "";
    posterData = f && f.poster ? f.poster : "";
    $("fPoster").value = "";
    $("fUrl").value = posterData.indexOf("http") === 0 ? posterData : "";
    $("pv").textContent = posterData ? "Poster tersimpan. Pilih file baru untuk menggantinya." : "";
    status = f ? f.status : tab;
    rate = f ? Number(f.rating) || 0 : 0;
    $("fRating").value = rate ? rate.toFixed(1) : "";
    $("err").textContent = "";
    $("fMore").open = !!f;
    $("fMoreHint").textContent = "Tahun, genre, produksi, poster, catatan";
    autoMeta = null;
    acClose();
    $("acMsg").textContent = "Ketik judul untuk mengisi data dan poster secara otomatis.";
    drawStars();
    drawG();
    syncForm();
    syncYear();
    $("bg").classList.add("open");
    $("add").style.display = "none";
    setTimeout(() => $("fTitle").focus(), 50);
  }
  function showErr(msg) {
    $("err").textContent = msg;
    if (msg && !/^Judul/.test(msg)) $("fMore").open = true;
  }
  function closeForm() {
    acClose();
    $("bg").classList.remove("open");
    $("add").style.display = "";
  }
  $("add").onclick = () => openForm(null);
  $("cancel").onclick = closeForm;
  $("fGenre").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addG($("fGenre").value);
      $("fGenre").value = "";
    } else if (e.key === "Backspace" && !$("fGenre").value && fg.length) {
      fg.pop();
      drawG();
    }
  });
  $("fGenre").addEventListener("blur", () => {
    if ($("fGenre").value.trim()) {
      addG($("fGenre").value);
      $("fGenre").value = "";
    }
  });
  $("gsel").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) {
      fg.splice(+b.dataset.rm, 1);
      drawG();
    }
  });
  $("gsug").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) addG(b.dataset.add);
  });
  $("bg").addEventListener("click", (e) => {
    if (e.target === $("bg")) closeForm();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeForm();
      closeFilter();
      closeDetail();
      setMenu(false);
      closeCardMenus();
    }
  });
  $("fPct").oninput = () => {
    $("pctv").textContent = $("fPct").value + "%";
  };
  function fromImg(im) {
    const w = 320,
      h = Math.round((im.height * w) / im.width),
      c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d").drawImage(im, 0, 0, w, h);
    posterData = c.toDataURL("image/jpeg", 0.78);
    $("pv").textContent = "Poster siap disimpan.";
  }
    function useBlob(b) {
    const r = new FileReader();
    r.onload = () => {
      const im = new Image();
      im.onload = () => fromImg(im);
      im.onerror = () => {
        $("pv").textContent = "File tidak bisa dibaca sebagai gambar.";
      };
      im.src = r.result;
    };
    r.readAsDataURL(b);
  }
  function useUrl(u) {
    $("pv").textContent = "Memuat gambar...";
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => {
      try {
        fromImg(im);
      } catch (e) {
        posterData = u;
        $("pv").textContent = "Poster disimpan sebagai tautan.";
      }
    };
    im.onerror = () => {
      posterData = u;
      $("pv").textContent = "Poster disimpan sebagai tautan (perlu internet agar tampil).";
    };
    im.src = u;
  }
  $("fPoster").onchange = function () {
    if (this.files[0]) useBlob(this.files[0]);
  };
  let ut = 0;
  $("fUrl").addEventListener("input", () => {
    clearTimeout(ut);
    ut = setTimeout(() => {
      const v = $("fUrl").value.trim();
      if (/^https?:\/\/\S+$/i.test(v)) useUrl(v);
    }, 600);
  });
  document.addEventListener("paste", (e) => {
    if (!$("bg").classList.contains("open") || !e.clipboardData) return;
    for (const it of e.clipboardData.items) {
      if (it.type.indexOf("image") === 0) {
        const b = it.getAsFile();
        if (b) {
          e.preventDefault();
          $("fUrl").value = "";
          useBlob(b);
          return;
        }
      }
    }
  });
  $("fStatus").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    status = b.dataset.v;
    if (status === "watched" && !$("fDate").value) $("fDate").value = today();
    syncForm();
  });
  $("stars").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const v = +b.dataset.r * 2;
    rate = rate === v ? 0 : v;
    $("fRating").value = rate ? rate.toFixed(1) : "";
    drawStars();
  });
  $("fRating").addEventListener("input", () => {
    const value = $("fRating").value;
    rate = value === "" ? 0 : Math.min(10, Math.max(0, Number(value) || 0));
    drawStars();
  });
  $("save").onclick = () => {
    addG($("fGenre").value);
    $("fGenre").value = "";
    const t = $("fTitle").value.trim(),
      y = parseInt($("fYear").value, 10),
      type = $("fType").value,
      range = type === "Series" || type === "Anime",
      ongoing = range && $("fOngoing").checked,
      ye = range && !ongoing ? parseInt($("fYearEnd").value, 10) : NaN;
    if (!t) {
      showErr("Judul film wajib diisi.");
      $("fTitle").focus();
      return;
    }
    if ($("fYear").value && (isNaN(y) || y < 1888 || y > 2100)) {
      showErr((range ? "Tahun mulai" : "Tahun terbit") + " harus antara 1888 dan 2100.");
      return;
    }
    if (range && !ongoing && $("fYearEnd").value && (isNaN(ye) || ye < 1888 || ye > 2100)) {
      showErr("Tahun selesai harus antara 1888 dan 2100.");
      return;
    }
    if (range && (ongoing || !isNaN(ye)) && !y) {
      showErr("Isi tahun mulai terlebih dahulu.");
      return;
    }
    if (!isNaN(ye) && ye < y) {
      showErr("Tahun selesai tidak boleh lebih awal dari tahun mulai.");
      return;
    }
    if (type === "Series" && y && !ongoing && isNaN(ye)) {
      showErr("Series: isi tahun selesai, atau centang \u201cMasih tayang\u201d.");
      return;
    }
    const d = {
      title: t,
      type: $("fType").value,
      year: y || "",
      yearEnd: !isNaN(ye) ? ye : "",
      ongoing: !!ongoing,
      studio: $("fStudio").value.trim(),
      genre: fg.join(", "),
      genres: fg.slice(),
      status,
      poster: posterData,
      rating: status === "watched" ? Number(rate.toFixed(1)) : 0,
      date: status === "watched" ? $("fDate").value : "",
      progress: status === "watching" ? $("fProg").value.trim() : "",
      pct: status === "watching" ? +$("fPct").value : 0,
      note: $("fNote").value.trim(),
    };
    if (autoMeta) Object.assign(d, autoMeta);
    if (editId) {
      films = films.map((f) => (f.id === editId ? Object.assign({}, f, d) : f));
    } else {
      d.id = Date.now();
      d.added = Date.now();
      films.push(d);
    }
    tab = status;
    anim = true;
    save();
    closeForm();
    render();
    toast(editId ? "Perubahan disimpan" : "Film ditambahkan");
  };
  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest(".tab");
    if (b) {
      tab = b.dataset.t;
      confirmId = null;
      anim = true;
      render();
    }
  });
  $("categoryFilter").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-type]");
    if (b) {
      typeF = b.dataset.type;
      anim = true;
      render();
    }
  });
  $("chips").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (b) {
      genreF = b.dataset.g;
      anim = true;
      render();
    }
  });
  $("view").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) {
      view = b.dataset.v;
      anim = true;
      savePrefs();
      render();
    }
  });
  $("q").oninput = render;
  $("sort").onchange = () => {
    anim = true;
    render();
  };
  function themeUI() {
    const t = document.documentElement.dataset.theme || "";
    document.querySelectorAll("#themeSeg button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.th === t));
  }
  $("themeSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.th) document.documentElement.dataset.theme = b.dataset.th;
    else delete document.documentElement.dataset.theme;
    savePrefs();
    themeUI();
  });
  function setMenu(on) {
    $("menu").hidden = !on;
    $("menuBtn").setAttribute("aria-expanded", on ? "true" : "false");
    if (on) themeUI();
  }
  $("menuBtn").onclick = () => setMenu($("menu").hidden);
  $("menu").addEventListener("click", (e) => {
    if (e.target.closest(".menu-item")) setMenu(false);
  });
  document.addEventListener("click", (e) => {
    if (!$("menu").hidden && !e.target.closest(".menu-wrap")) setMenu(false);
  });
  $("navHome").onclick = () => window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  /* ============ FILTER, DETAIL, MENU KARTU ============ */
  function anySheetOpen() {
    return !!document.querySelector(".bg.open");
  }
  function openFilter() {
    $("fbg").classList.add("open");
    $("add").style.display = "none";
  }
  function closeFilter() {
    if (!$("fbg").classList.contains("open")) return;
    $("fbg").classList.remove("open");
    if (!anySheetOpen()) $("add").style.display = "";
  }
  $("openFilter").onclick = openFilter;
  $("fClose").onclick = closeFilter;
  $("fDone").onclick = closeFilter;
  $("fbg").addEventListener("click", (e) => {
    if (e.target === $("fbg")) closeFilter();
  });
  function resetFilters() {
    typeF = "";
    genreF = "";
    $("sort").value = "new";
    anim = true;
    render();
  }
  $("fReset").onclick = resetFilters;
  function filterUI() {
    const n = (typeF ? 1 : 0) + (genreF ? 1 : 0) + ($("sort").value !== "new" ? 1 : 0);
    $("fBadge").hidden = !n;
    $("fBadge").textContent = n;
    $("fReset").hidden = !n;
    const c = [];
    if (typeF) c.push(["type", typeF]);
    if (genreF) c.push(["genre", genreF]);
    $("activeF").innerHTML = c
      .map(
        (x) =>
          '<button type="button" class="afchip" data-clear="' + x[0] + '" aria-label="Hapus filter ' + esc(x[1]) + '">' +
          esc(x[1]) + ' <span aria-hidden="true">\u00d7</span></button>',
      )
      .join("");
  }
  $("activeF").addEventListener("click", (e) => {
    const b = e.target.closest("[data-clear]");
    if (!b) return;
    if (b.dataset.clear === "type") typeF = "";
    else genreF = "";
    anim = true;
    render();
  });

  const EMPTY = {
    watching: ["Belum ada yang sedang ditonton", "Mulai film baru, atau pilih dari daftar ingin ditonton."],
    watched: ["Belum ada riwayat tontonan", "Tandai film yang sudah selesai untuk menyimpan rating dan catatanmu."],
    plan: ["Daftar tontonan masih kosong", "Catat film yang ingin kamu tonton nanti."],
  };
  function emptyHTML(filtered, c) {
    const ic =
      '<span class="e-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 9h18M8 5v4M16 5v4"/></svg></span>';
    if (filtered)
      return (
        '<li class="empty">' + ic + "<b>Tidak ada yang cocok</b><p>Coba ubah kata kunci atau filter yang aktif.</p>" +
        (viewOnly ? "" : '<button type="button" class="btn small" data-a="resetf">Reset pencarian &amp; filter</button>') +
        "</li>"
      );
    if (viewOnly)
      return '<li class="empty">' + ic + "<b>Belum ada tontonan di sini</b><p>Daftar &ldquo;" + esc(LABEL[tab]) + "&rdquo; masih kosong.</p></li>";
    const m = EMPTY[tab];
    let cta = '<button type="button" class="btn primary small" data-a="addnew">+ Tambah film</button>';
    if (tab === "watching" && c && c.plan)
      cta += ' <button type="button" class="btn small" data-a="gotoplan">Lihat daftar ingin ditonton</button>';
    return '<li class="empty">' + ic + "<b>" + m[0] + "</b><p>" + m[1] + "</p><div class=\"acts\">" + cta + "</div></li>";
  }

  function closeCardMenus() {
    document.querySelectorAll(".card.menu-open").forEach((c) => {
      c.classList.remove("menu-open");
      const m = c.querySelector(".more");
      if (m) m.setAttribute("aria-expanded", "false");
    });
  }
  function toggleCardMenu(btn) {
    const li = btn.closest(".card"),
      was = li.classList.contains("menu-open");
    closeCardMenus();
    if (!was) {
      li.classList.add("menu-open");
      btn.setAttribute("aria-expanded", "true");
    }
  }
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".cmenu-wrap")) closeCardMenus();
  });

  function openDetail(f) {
    if (!f) return;
    const st = f.status,
      fact = (l, v) => '<div class="fact"><span>' + l + "</span><b>" + esc(v) + "</b></div>";
    let facts = "";
    if (f.rating) facts += fact("Rating", "\u2605 " + Number(f.rating).toFixed(1) + " / 10");
    if (f.date) facts += fact("Selesai ditonton", fmtDate(f.date));
    if (st === "watching" && (f.pct || f.progress))
      facts += fact("Progres", (f.pct ? f.pct + "%" : "") + (f.pct && f.progress ? " \u00b7 " : "") + (f.progress || ""));
    let primary = "";
    if (!viewOnly) {
      if (st === "watching") primary = '<button class="btn primary" data-a="done" data-id="' + f.id + '">Tandai selesai</button>';
      else if (st === "plan") primary = '<button class="btn primary" data-a="start" data-id="' + f.id + '">Mulai menonton</button>';
      else primary = '<button class="btn primary" data-a="share" data-id="' + f.id + '">Bagikan</button>';
    }
    $("dBody").innerHTML =
      '<div class="d-poster" style="--h:' + hue(f.title) + ";" +
      (f.poster ? "background:url('" + esc(f.poster) + "') center top/cover;" : "") +
      '"><button type="button" class="d-x" data-a="close" aria-label="Tutup">\u00d7</button></div>' +
      '<div class="d-body"><span class="d-status" data-s="' + st + '">' + esc(LABEL[st] || "") + "</span>" +
      '<h2 id="dt">' + esc(f.title) + "</h2>" +
      '<p class="meta">' + esc([f.studio, yearLabel(f)].filter(Boolean).join(" \u00b7 ") || "Produksi belum diisi") + "</p>" +
      '<div class="tags"><span class="tag type-tag">' + esc(TYPES.includes(f.type) ? f.type : "Movie") + "</span>" +
      gl(f).map((x) => '<span class="tag">' + esc(x) + "</span>").join("") + "</div>" +
      (facts ? '<div class="d-facts">' + facts + "</div>" : "") +
      (f.note ? '<p class="note">' + esc(f.note) + "</p>" : "") +
      '<div class="acts">' + primary +
      (viewOnly ? "" : '<button class="btn" data-a="edit" data-id="' + f.id + '">Ubah</button>') +
      '<a class="btn" target="_blank" rel="noopener" href="' + trailer(f) + '">Trailer</a>' +
      (viewOnly ? "" : '<button class="btn danger" data-a="del" data-id="' + f.id + '">Hapus</button>') +
      "</div></div>";
    $("dbg").classList.add("open");
    $("add").style.display = "none";
    $("dBody").querySelector(".d-x").focus();
  }
  function closeDetail() {
    if (!$("dbg").classList.contains("open")) return;
    $("dbg").classList.remove("open");
    if (!anySheetOpen()) $("add").style.display = "";
  }
  $("dbg").addEventListener("click", (e) => {
    if (e.target === $("dbg")) closeDetail();
  });
  $("dBody").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    closeDetail();
    if (b.dataset.a !== "close") onAct(e);
  });

  function undoDel(f) {
    if (!f || films.some((x) => x.id === f.id)) return;
    films.push(f);
    save();
    anim = false;
    render();
    toast("Film dikembalikan");
  }
  function onAct(e) {
    const b = e.target.closest("button");
    if (!b) return;
    const a = b.dataset.a;
    if (a === "addnew") {
      openForm(null);
      return;
    }
    if (a === "resetf") {
      $("q").value = "";
      resetFilters();
      return;
    }
    if (a === "gotoplan") {
      tab = "plan";
      anim = true;
      render();
      return;
    }
    if (a === "more") {
      toggleCardMenu(b);
      return;
    }
    const id = +b.dataset.id,
      f = films.find((x) => x.id === id);
    if (!f) return;
    closeCardMenus();
    if (a === "detail") {
      openDetail(f);
      return;
    } else if (a === "del") {
      films = films.filter((x) => x.id !== id);
      confirmId = null;
      save();
      toast("Film dihapus", { label: "Urungkan", fn: () => undoDel(f) });
    } else if (a === "edit") {
      openForm(f);
      return;
    } else if (a === "share") {
      openShare(f);
      return;
    } else if (a === "done") {
      f.status = "watched";
      f.date = today();
      f.pct = 0;
      tab = "watched";
      save();
      anim = true;
      render();
      openForm(f);
      return;
    } else if (a === "start") {
      f.status = "watching";
      tab = "watching";
      anim = true;
      save();
      toast("Selamat menonton!");
    } else return;
    render();
  }
  $("list").addEventListener("click", (e) => {
    if (e.target.closest("button, a")) {
      onAct(e);
      return;
    }
    const li = e.target.closest(".card[data-fid]");
    if (li && e.target.closest(".poster, .info")) {
      closeCardMenus();
      openDetail(films.find((x) => x.id === +li.dataset.fid));
    }
  });
  $("feat").addEventListener("click", onAct);

  /* ============ STATISTIK ============ */
  let statsY = "all";
  const MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const TCOL = { Movie: "var(--accent)", Series: "var(--accent2)", Anime: "var(--cyan)" };
  function tType(f) {
    return TYPES.includes(f.type) ? f.type : "Movie";
  }
  function fDate(f) {
    return f.date || "";
  }
  function barChart(labels, vals) {
    const mx = Math.max.apply(null, vals.concat(1));
    return (
      '<div class="bc">' +
      vals
        .map(
          (v, i) =>
            '<div class="bcol"><span class="bv">' +
            (v || "") +
            '</span><div class="bt"><i style="height:' +
            (v ? Math.max(4, (v / mx) * 100) : 0) +
            '%"></i></div><span class="bl">' +
            esc(labels[i]) +
            "</span></div>",
        )
        .join("") +
      "</div>"
    );
  }
  function hbars(rows) {
    const mx = Math.max.apply(null, rows.map((r) => r.n).concat(1));
    return rows
      .map(
        (r) =>
          '<div class="hb"><span class="hl" title="' +
          esc(r.l) +
          '">' +
          esc(r.l) +
          '</span><span class="hbar"><i style="width:' +
          (r.n / mx) * 100 +
          '%"></i></span><span class="hv">' +
          r.n +
          " film" +
          (r.avg ? " · ★ " + r.avg.toFixed(1) : "") +
          "</span></div>",
      )
      .join("");
  }
  function groupBy(list, keysOf) {
    const m = {};
    list.forEach((f) =>
      keysOf(f).forEach((k) => {
        const o = m[k] || (m[k] = { l: k, n: 0, sum: 0, rn: 0 });
        o.n++;
        if (f.rating > 0) {
          o.sum += Number(f.rating);
          o.rn++;
        }
      }),
    );
    return Object.keys(m)
      .map((k) => Object.assign(m[k], { avg: m[k].rn ? m[k].sum / m[k].rn : 0 }))
      .sort((a, b) => b.n - a.n || b.avg - a.avg || a.l.localeCompare(b.l));
  }
  function renderStats() {
    const all = films.filter((f) => f.status === "watched");
    const years = Array.from(new Set(all.map((f) => fDate(f).slice(0, 4)).filter(Boolean)))
      .sort()
      .reverse();
    if (statsY !== "all" && years.indexOf(statsY) < 0) statsY = "all";
    $("statsYears").innerHTML = ["all"]
      .concat(years)
      .map(
        (y) =>
          '<button type="button" class="ychip" data-y="' +
          y +
          '" aria-pressed="' +
          (statsY === y) +
          '">' +
          (y === "all" ? "Semua waktu" : y) +
          "</button>",
      )
      .join("");
    const list = statsY === "all" ? all : all.filter((f) => fDate(f).slice(0, 4) === statsY);
    $("statsShare").style.display = list.length ? "" : "none";
    const body = $("statsBody");
    if (!list.length) {
      body.innerHTML = '<p class="empty">Belum ada tontonan selesai untuk periode ini.</p>';
      return;
    }
    const rated = list.filter((f) => f.rating > 0);
    const avg = rated.length ? rated.reduce((s, f) => s + Number(f.rating), 0) / rated.length : null;
    const best = rated.slice().sort((a, b) => b.rating - a.rating)[0];
    const queue = films.filter((f) => f.status === "plan").length;

    let out =
      '<div class="tiles">' +
      '<div class="stat"><b>' + list.length + "</b><span>Selesai ditonton</span></div>" +
      '<div class="stat"><b>' + (avg ? avg.toFixed(1) : "–") + "</b><span>Rata-rata rating</span></div>" +
      '<div class="stat"><b>' + (best ? Number(best.rating).toFixed(1) : "–") + "</b><span>Rating tertinggi</span>" +
      (best ? "<small>" + esc(best.title) + "</small>" : "") + "</div>" +
      '<div class="stat"><b>' + queue + "</b><span>Antrean ingin ditonton</span></div></div>";

    // kategori
    const tc = { Movie: 0, Series: 0, Anime: 0 };
    list.forEach((f) => tc[tType(f)]++);
    out +=
      '<section class="sc"><h3>Jenis tontonan</h3><div class="stack">' +
      Object.keys(tc)
        .filter((k) => tc[k])
        .map((k) => '<i style="width:' + (tc[k] / list.length) * 100 + "%;background:" + TCOL[k] + '"></i>')
        .join("") +
      '</div><div class="legend">' +
      Object.keys(tc)
        .map(
          (k) =>
            '<span style="--c:' + TCOL[k] + '">' + k + " " + tc[k] +
            (tc[k] ? " (" + Math.round((tc[k] / list.length) * 100) + "%)" : "") + "</span>",
        )
        .join("") +
      "</div></section>";

    // waktu
    if (statsY === "all") {
      const ys = years.slice(0, 8).reverse();
      if (ys.length)
        out +=
          '<section class="sc"><h3>Selesai per tahun</h3>' +
          barChart(ys, ys.map((y) => list.filter((f) => fDate(f).slice(0, 4) === y).length)) +
          "</section>";
    } else {
      out +=
        '<section class="sc"><h3>Selesai per bulan, ' + statsY + "</h3>" +
        barChart(MON, MON.map((_, m) => list.filter((f) => +fDate(f).slice(5, 7) === m + 1).length)) +
        "</section>";
    }

    // distribusi rating
    if (rated.length) {
      const bins = new Array(10).fill(0);
      rated.forEach((f) => bins[Math.min(10, Math.max(1, Math.ceil(Number(f.rating)))) - 1]++);
      out +=
        '<section class="sc"><h3>Sebaran rating</h3>' +
        barChart(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"], bins) +
        "</section>";
    }

    // genre & studio
    const gs = groupBy(list, (f) => gl(f)).slice(0, 6);
    if (gs.length) out += '<section class="sc"><h3>Genre favorit</h3>' + hbars(gs) + "</section>";
    const ss = groupBy(list, (f) => (f.studio && f.studio.trim() ? [f.studio.trim()] : [])).slice(0, 5);
    if (ss.length) out += '<section class="sc"><h3>Produksi terbanyak</h3>' + hbars(ss) + "</section>";

    // top rating
    const top = rated.slice().sort((a, b) => b.rating - a.rating).slice(0, 5);
    if (top.length)
      out +=
        '<section class="sc"><h3>Rating tertinggi</h3><ol class="toplist">' +
        top.map((f) => "<li><b>" + esc(f.title) + "</b><span>★ " + Number(f.rating).toFixed(1) + "</span></li>").join("") +
        "</ol></section>";

    body.innerHTML = out;
  }
  function openStats() {
    renderStats();
    $("sbg").classList.add("open");
    $("add").style.display = "none";
  }
  function closeStats() {
    $("sbg").classList.remove("open");
    if (!$("bg").classList.contains("open") && !$("shbg").classList.contains("open")) $("add").style.display = "";
  }
  $("openStats").onclick = openStats;
  $("statsClose").onclick = closeStats;
  $("statsShare").onclick = () => openStatsShare();
  $("sbg").addEventListener("click", (e) => {
    if (e.target === $("sbg")) closeStats();
  });
  $("statsYears").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    statsY = b.dataset.y;
    renderStats();
  });

  /* ============ KARTU SHARE ============ */
  let shFilm = null,
    shMode = "film",
    shYear = "all",
    shFmt = "post",
    shTok = 0,
    shCv = null;
  function loadImg(src) {
    return new Promise((res) => {
      if (!src) return res(null);
      const im = new Image();
      if (src.indexOf("data:") !== 0) im.crossOrigin = "anonymous";
      const t = setTimeout(() => res(null), 8000);
      im.onload = () => {
        clearTimeout(t);
        res(im);
      };
      im.onerror = () => {
        clearTimeout(t);
        res(null);
      };
      im.src = src;
    });
  }
  async function loadPoster(src) {
    if (!src) return null;
    const im = await loadImg(src);
    if (im || src.indexOf("data:") === 0) return im;
    // Banyak situs memblokir gambar di kanvas (CORS). Coba lewat proxy gambar yang mengizinkannya.
    return loadImg("https://wsrv.nl/?url=" + encodeURIComponent(src) + "&w=800&output=jpg");
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function starPath(c, cx, cy, R) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5,
        r = i % 2 ? R * 0.48 : R,
        x = cx + Math.cos(a) * r,
        y = cy + Math.sin(a) * r;
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.closePath();
  }
  function wrapText(c, text, maxW, maxLines) {
    const words = String(text).split(/\s+/).filter(Boolean),
      lines = [];
    let cur = "";
    words.forEach((w) => {
      const t = cur ? cur + " " + w : w;
      if (!cur || c.measureText(t).width <= maxW) cur = t;
      else {
        lines.push(cur);
        cur = w;
      }
    });
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines.length = maxLines;
      let l = lines[maxLines - 1];
      while (l.length > 1 && c.measureText(l + "\u2026").width > maxW) l = l.slice(0, -1);
      lines[maxLines - 1] = l.replace(/[\s.,;:]+$/, "") + "\u2026";
    }
    return lines;
  }
  async function drawShare(f, fmt, withNote) {
    const W = 1080,
      story = fmt === "story",
      H = story ? 1920 : 1350,
      cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const c = cv.getContext("2d"),
      D = '"Bricolage Grotesque","Trebuchet MS",system-ui,sans-serif',
      B = '"Figtree",system-ui,sans-serif',
      GOLD = "#ffbe3d";
    try {
      await Promise.all([
        document.fonts.load('800 60px "Bricolage Grotesque"'),
        document.fonts.load('600 30px "Figtree"'),
        document.fonts.load('italic 500 30px "Figtree"'),
      ]);
    } catch (e) {}
    const img = await loadPoster(f.poster),
      missed = !!f.poster && !img,
      h = hue(f.title);
    c.textBaseline = "top";
    c.textAlign = "left";

    // latar
    const g = c.createLinearGradient(0, 0, W * 0.4, H);
    g.addColorStop(0, "hsl(" + h + ",60%,26%)");
    g.addColorStop(0.55, "hsl(" + ((h + 40) % 360) + ",45%,12%)");
    g.addColorStop(1, "#0a0919");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    const rg = c.createRadialGradient(W / 2, H * 0.28, 0, W / 2, H * 0.28, W * 0.75);
    rg.addColorStop(0, "hsla(" + h + ",90%,60%,.30)");
    rg.addColorStop(1, "hsla(" + h + ",90%,60%,0)");
    c.fillStyle = rg;
    c.fillRect(0, 0, W, H);

    // header: reel + merek + jenis
    const hy = story ? 90 : 70,
      rx = 110,
      ry = hy + 24;
    c.strokeStyle = "#fff";
    c.lineWidth = 5;
    c.beginPath();
    c.arc(rx, ry, 27, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#fff";
    [[0, 0], [0, -14], [0, 14], [-14, 0], [14, 0]].forEach((p) => {
      c.beginPath();
      c.arc(rx + p[0], ry + p[1], 5, 0, Math.PI * 2);
      c.fill();
    });
    c.font = "800 34px " + D;
    c.fillStyle = "#fff";
    c.fillText("KARCIS FILM", rx + 46, hy + 6);
    const tl = tType(f).toUpperCase();
    c.font = "700 24px " + B;
    const tw = c.measureText(tl).width + 48;
    c.fillStyle = "rgba(255,255,255,.14)";
    rr(c, W - 80 - tw, hy + 2, tw, 46, 23);
    c.fill();
    c.fillStyle = "#fff";
    c.fillText(tl, W - 80 - tw + 24, hy + 12);

    // poster
    const pw = story ? 560 : 400,
      ph = story ? 840 : 600,
      px = (W - pw) / 2,
      py = story ? 210 : 150;
    c.save();
    c.shadowColor = "rgba(0,0,0,.55)";
    c.shadowBlur = 60;
    c.shadowOffsetY = 30;
    c.fillStyle = "#1b1740";
    rr(c, px, py, pw, ph, 28);
    c.fill();
    c.restore();
    c.save();
    rr(c, px, py, pw, ph, 28);
    c.clip();
    if (img) {
      const sc = Math.max(pw / img.width, ph / img.height),
        dw = img.width * sc,
        dh = img.height * sc;
      c.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
    } else {
      const pg = c.createLinearGradient(px, py, px + pw, py + ph);
      pg.addColorStop(0, "hsl(" + h + ",65%,45%)");
      pg.addColorStop(1, "hsl(" + ((h + 60) % 360) + ",60%,22%)");
      c.fillStyle = pg;
      c.fillRect(px, py, pw, ph);
      c.fillStyle = "rgba(255,255,255,.9)";
      c.font = "800 " + Math.round(pw * 0.5) + "px " + D;
      c.textAlign = "center";
      c.fillText(f.title.charAt(0).toUpperCase(), W / 2, py + ph / 2 - pw * 0.3);
      c.textAlign = "left";
    }
    c.restore();
    c.strokeStyle = "rgba(255,255,255,.2)";
    c.lineWidth = 3;
    rr(c, px, py, pw, ph, 28);
    c.stroke();

    // judul
    let y = py + ph + (story ? 80 : 66);
    c.textAlign = "center";
    c.fillStyle = "#fff";
    const fs = story ? 72 : 64;
    c.font = "800 " + fs + "px " + D;
    wrapText(c, f.title, W - 160, 2).forEach((ln) => {
      c.fillText(ln, W / 2, y);
      y += Math.round(fs * 1.12);
    });
    y += 10;

    // meta
    c.font = "600 30px " + B;
    c.fillStyle = "rgba(255,255,255,.75)";
    const meta = [tType(f), yearLabel(f), f.studio].filter(Boolean).join("  \u2022  ");
    c.fillText(wrapText(c, meta, W - 160, 1)[0] || "", W / 2, y);
    y += 62;

    // bintang + rating
    const r = Number(f.rating) || 0;
    if (r > 0) {
      const R = 32,
        step = 74;
      c.font = "800 64px " + D;
      const nTxt = r.toFixed(1),
        nW = c.measureText(nTxt).width;
      c.font = "600 30px " + B;
      const sW = c.measureText(" / 10").width,
        starsW = step * 4 + R * 2,
        total = starsW + 36 + nW + sW,
        x0 = (W - total) / 2,
        yc = y + 34;
      for (let i = 0; i < 5; i++) {
        const cx = x0 + R + i * step,
          fr = Math.max(0, Math.min(1, r / 2 - i));
        starPath(c, cx, yc, R);
        c.fillStyle = "rgba(255,255,255,.18)";
        c.fill();
        if (fr > 0) {
          c.save();
          c.beginPath();
          c.rect(cx - R, yc - R, R * 2 * fr, R * 2);
          c.clip();
          starPath(c, cx, yc, R);
          c.fillStyle = GOLD;
          c.fill();
          c.restore();
        }
      }
      c.textAlign = "left";
      c.fillStyle = GOLD;
      c.font = "800 64px " + D;
      c.fillText(nTxt, x0 + starsW + 36, yc - 36);
      c.fillStyle = "rgba(255,255,255,.65)";
      c.font = "600 30px " + B;
      c.fillText(" / 10", x0 + starsW + 36 + nW, yc - 12);
      c.textAlign = "center";
      y += 90;
    }

    // genre (khusus story)
    const gen = gl(f).slice(0, 3);
    if (story && gen.length) {
      c.font = "600 26px " + B;
      const ws = gen.map((t) => c.measureText(t).width + 44),
        tot = ws.reduce((a, b) => a + b, 0) + (gen.length - 1) * 14;
      let gx = (W - tot) / 2;
      gen.forEach((t, i) => {
        c.strokeStyle = "rgba(255,255,255,.35)";
        c.lineWidth = 2;
        rr(c, gx, y, ws[i], 52, 26);
        c.stroke();
        c.fillStyle = "#fff";
        c.textAlign = "left";
        c.fillText(t, gx + 22, y + 12);
        gx += ws[i] + 14;
      });
      c.textAlign = "center";
      y += 52 + 34;
    }

    // catatan
    const sepY = H - 150;
    if (withNote && f.note) {
      y += 6;
      const lh = 46,
        n = Math.min(4, Math.floor((sepY - 30 - y) / lh));
      if (n >= 1) {
        c.font = "italic 500 32px " + B;
        c.fillStyle = "rgba(255,255,255,.88)";
        const ls = wrapText(c, "\u201c" + f.note.trim() + "\u201d", W - 220, n);
        ls.forEach((ln) => {
          c.fillText(ln, W / 2, y);
          y += lh;
        });
      }
    }

    // pemisah tiket + footer
    c.strokeStyle = "rgba(255,255,255,.28)";
    c.lineWidth = 3;
    c.setLineDash([14, 12]);
    c.beginPath();
    c.moveTo(80, sepY);
    c.lineTo(W - 80, sepY);
    c.stroke();
    c.setLineDash([]);
    c.font = "600 28px " + B;
    c.fillStyle = "rgba(255,255,255,.7)";
    c.textAlign = "left";
    c.fillText(f.date ? "Selesai ditonton \u00b7 " + fmtDate(f.date) : "Karcis Film", 80, sepY + 42);
    c.textAlign = "right";
    c.fillStyle = "#fff";
    c.font = "800 28px " + D;
    c.fillText("Karcis Film", W - 80, sepY + 42);
    return { cv: cv, missed: missed };
  }
  function drawBrand(c, W, D, B, hy, pill) {
    const rx = 110,
      ry = hy + 24;
    c.textAlign = "left";
    c.strokeStyle = "#fff";
    c.lineWidth = 5;
    c.beginPath();
    c.arc(rx, ry, 27, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#fff";
    [[0, 0], [0, -14], [0, 14], [-14, 0], [14, 0]].forEach((p) => {
      c.beginPath();
      c.arc(rx + p[0], ry + p[1], 5, 0, Math.PI * 2);
      c.fill();
    });
    c.font = "800 34px " + D;
    c.fillText("KARCIS FILM", rx + 46, hy + 6);
    c.font = "700 24px " + B;
    const tw = c.measureText(pill).width + 48;
    c.fillStyle = "rgba(255,255,255,.14)";
    rr(c, W - 80 - tw, hy + 2, tw, 46, 23);
    c.fill();
    c.fillStyle = "#fff";
    c.fillText(pill, W - 80 - tw + 24, hy + 12);
  }
  async function drawStatsCard(year, fmt) {
    const W = 1080,
      story = fmt === "story",
      H = story ? 1920 : 1350,
      PX = 80,
      CW = W - PX * 2,
      cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const c = cv.getContext("2d"),
      D = '"Bricolage Grotesque","Trebuchet MS",system-ui,sans-serif',
      B = '"Figtree",system-ui,sans-serif',
      GOLD = "#ffbe3d",
      MUTED = "rgba(255,255,255,.6)";
    try {
      await Promise.all([
        document.fonts.load('800 60px "Bricolage Grotesque"'),
        document.fonts.load('600 30px "Figtree"'),
      ]);
    } catch (e) {}
    const all = films.filter((f) => f.status === "watched"),
      list = year === "all" ? all : all.filter((f) => fDate(f).slice(0, 4) === year),
      rated = list.filter((f) => f.rating > 0),
      avg = rated.length ? rated.reduce((s, f) => s + Number(f.rating), 0) / rated.length : null,
      best = rated.slice().sort((a, b) => b.rating - a.rating)[0],
      tc = { Movie: 0, Series: 0, Anime: 0 },
      TC = { Movie: "#8f78ff", Series: "#ff3d8b", Anime: "#1cc8e8" };
    list.forEach((f) => tc[tType(f)]++);
    c.textBaseline = "top";
    c.textAlign = "left";

    // latar
    const g = c.createLinearGradient(0, 0, W * 0.5, H);
    g.addColorStop(0, "#2a1d7a");
    g.addColorStop(0.55, "#14102e");
    g.addColorStop(1, "#0a0919");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    [[W * 0.15, H * 0.12, "98,71,255", 0.4], [W * 0.95, H * 0.78, "255,61,139", 0.28]].forEach((p) => {
      const rg = c.createRadialGradient(p[0], p[1], 0, p[0], p[1], W * 0.8);
      rg.addColorStop(0, "rgba(" + p[2] + "," + p[3] + ")");
      rg.addColorStop(1, "rgba(" + p[2] + ",0)");
      c.fillStyle = rg;
      c.fillRect(0, 0, W, H);
    });

    drawBrand(c, W, D, B, story ? 90 : 70, year === "all" ? "SEMUA WAKTU" : "REKAP " + year);

    // hero
    let y = story ? 230 : 170;
    c.textAlign = "center";
    c.font = "700 28px " + B;
    c.fillStyle = "rgba(255,255,255,.7)";
    c.fillText("KAMU SUDAH MENONTON", W / 2, y);
    y += 46;
    const nf = story ? 290 : 210,
      num = String(list.length);
    c.font = "800 " + nf + "px " + D;
    const nw = c.measureText(num).width,
      ng = c.createLinearGradient(W / 2 - nw / 2, 0, W / 2 + nw / 2, 0);
    ng.addColorStop(0, "#8f78ff");
    ng.addColorStop(1, "#ff3d8b");
    c.fillStyle = ng;
    c.textBaseline = "alphabetic";
    const bl = y + nf * 0.72;
    c.fillText(num, W / 2, bl);
    c.textBaseline = "top";
    y = bl + 40;
    c.font = "600 34px " + B;
    c.fillStyle = "rgba(255,255,255,.88)";
    c.fillText(year === "all" ? "tontonan selesai" : "tontonan selesai di " + year, W / 2, y);
    y += 58;

    // jenis tontonan
    const items = Object.keys(tc).filter((k) => tc[k]);
    c.font = "600 28px " + B;
    const iw = items.map((k) => 28 + c.measureText(k + " " + tc[k]).width),
      itot = iw.reduce((a, b) => a + b, 0) + (items.length - 1) * 40;
    let ix = (W - itot) / 2;
    c.textAlign = "left";
    items.forEach((k, i) => {
      c.fillStyle = TC[k];
      c.beginPath();
      c.arc(ix + 8, y + 16, 8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#fff";
      c.fillText(k + " " + tc[k], ix + 28, y);
      ix += iw[i] + 40;
    });
    y += story ? 90 : 80;

    // dua kotak rating
    const bw = (CW - 24) / 2,
      bh = story ? 160 : 130;
    [["Rata-rata rating", avg], ["Rating tertinggi", best ? Number(best.rating) : null]].forEach((b, i) => {
      const x = PX + i * (bw + 24);
      c.fillStyle = "rgba(255,255,255,.08)";
      rr(c, x, y, bw, bh, 28);
      c.fill();
      c.strokeStyle = "rgba(255,255,255,.14)";
      c.lineWidth = 2;
      rr(c, x, y, bw, bh, 28);
      c.stroke();
      c.textAlign = "left";
      c.font = "600 24px " + B;
      c.fillStyle = MUTED;
      c.fillText(b[0], x + 32, y + (story ? 28 : 22));
      const vy = y + (story ? 76 : 62);
      starPath(c, x + 56, vy + 30, 24);
      c.fillStyle = GOLD;
      c.fill();
      c.font = "800 64px " + D;
      c.fillStyle = "#fff";
      c.fillText(b[1] == null ? "\u2013" : b[1].toFixed(1), x + 96, vy);
    });
    y += bh + (story ? 56 : 44);

    // grafik waktu
    let labels, vals, ttl;
    if (year === "all") {
      const ys = Array.from(new Set(list.map((f) => fDate(f).slice(0, 4)).filter(Boolean)))
        .sort()
        .slice(-8);
      labels = ys;
      vals = ys.map((yy) => list.filter((f) => fDate(f).slice(0, 4) === yy).length);
      ttl = "Selesai per tahun";
    } else {
      labels = MON;
      vals = MON.map((_, m) => list.filter((f) => +fDate(f).slice(5, 7) === m + 1).length);
      ttl = "Selesai per bulan";
    }
    if (labels.length) {
      c.textAlign = "left";
      c.font = "700 24px " + B;
      c.fillStyle = MUTED;
      c.fillText(ttl.toUpperCase(), PX, y);
      y += 40;
      const chH = story ? 260 : 140,
        base = y + chH,
        n = labels.length,
        gap = n > 8 ? 14 : 24,
        bwid = Math.min(110, (CW - (n - 1) * gap) / n),
        gx0 = PX + (CW - (n * bwid + (n - 1) * gap)) / 2,
        mx = Math.max.apply(null, vals.concat(1));
      labels.forEach((lb, i) => {
        const x = gx0 + i * (bwid + gap),
          v = vals[i],
          bhh = v ? Math.max(10, (v / mx) * chH) : 4;
        if (v) {
          const bg = c.createLinearGradient(0, base - bhh, 0, base);
          bg.addColorStop(0, "#ff3d8b");
          bg.addColorStop(1, "#6247ff");
          c.fillStyle = bg;
        } else c.fillStyle = "rgba(255,255,255,.15)";
        rr(c, x, base - bhh, bwid, bhh, Math.min(10, bwid / 2));
        c.fill();
        c.textAlign = "center";
        if (v) {
          c.font = "700 22px " + B;
          c.fillStyle = "#fff";
          c.fillText(String(v), x + bwid / 2, base - bhh - 30);
        }
        c.font = "600 20px " + B;
        c.fillStyle = MUTED;
        c.fillText(lb, x + bwid / 2, base + 12);
      });
      y = base + 46 + (story ? 60 : 44);
    }

    // genre favorit & rating tertinggi
    const n = story ? 5 : 3,
      rowH = story ? 64 : 52,
      gs = groupBy(list, (f) => gl(f)).slice(0, n),
      top = rated.slice().sort((a, b) => b.rating - a.rating).slice(0, n),
      cols = [];
    if (gs.length) cols.push("g");
    if (top.length) cols.push("t");
    const cw = cols.length === 2 ? (CW - 40) / 2 : CW;
    cols.forEach((k, i) => {
      const x = PX + i * (cw + 40);
      let cy = y;
      c.textAlign = "left";
      c.font = "700 24px " + B;
      c.fillStyle = MUTED;
      c.fillText((k === "g" ? "Genre favorit" : "Rating tertinggi").toUpperCase(), x, cy);
      cy += 44;
      if (k === "g") {
        const mx = gs[0].n;
        gs.forEach((it) => {
          c.textAlign = "left";
          c.font = "600 26px " + B;
          c.fillStyle = "#fff";
          c.fillText(wrapText(c, it.l, cw - 110, 1)[0], x, cy);
          c.textAlign = "right";
          c.font = "600 22px " + B;
          c.fillStyle = "rgba(255,255,255,.65)";
          c.fillText(it.n + " film", x + cw, cy + 3);
          const by = cy + (story ? 38 : 34);
          c.fillStyle = "rgba(255,255,255,.12)";
          rr(c, x, by, cw, 10, 5);
          c.fill();
          const bg = c.createLinearGradient(x, 0, x + cw, 0);
          bg.addColorStop(0, "#8f78ff");
          bg.addColorStop(1, "#ff3d8b");
          c.fillStyle = bg;
          rr(c, x, by, Math.max(10, (cw * it.n) / mx), 10, 5);
          c.fill();
          cy += rowH;
        });
      } else {
        top.forEach((f, j) => {
          const ccy = cy + 16,
            cg = c.createLinearGradient(x, ccy - 16, x + 32, ccy + 16);
          cg.addColorStop(0, "#6247ff");
          cg.addColorStop(1, "#ff3d8b");
          c.fillStyle = cg;
          c.beginPath();
          c.arc(x + 16, ccy, 16, 0, Math.PI * 2);
          c.fill();
          c.textBaseline = "middle";
          c.textAlign = "center";
          c.font = "700 20px " + B;
          c.fillStyle = "#fff";
          c.fillText(String(j + 1), x + 16, ccy + 1);
          c.textBaseline = "top";
          c.textAlign = "left";
          c.font = "600 26px " + B;
          c.fillText(wrapText(c, f.title, cw - 44 - 76, 1)[0], x + 44, cy);
          c.textAlign = "right";
          c.font = "700 26px " + B;
          c.fillStyle = GOLD;
          c.fillText(Number(f.rating).toFixed(1), x + cw, cy);
          cy += rowH;
        });
      }
    });

    // pemisah tiket + footer
    const sepY = H - 120;
    c.strokeStyle = "rgba(255,255,255,.28)";
    c.lineWidth = 3;
    c.setLineDash([14, 12]);
    c.beginPath();
    c.moveTo(80, sepY);
    c.lineTo(W - 80, sepY);
    c.stroke();
    c.setLineDash([]);
    c.font = "600 28px " + B;
    c.fillStyle = "rgba(255,255,255,.7)";
    c.textAlign = "left";
    c.fillText(year === "all" ? "Rekap semua waktu" : "Rekap tahun " + year, 80, sepY + 36);
    c.textAlign = "right";
    c.fillStyle = "#fff";
    c.font = "800 28px " + D;
    c.fillText("Karcis Film", W - 80, sepY + 36);
    return { cv: cv, missed: false };
  }
  async function renderShare() {
    const tok = ++shTok;
    $("shHint").textContent = "Menyiapkan kartu\u2026";
    const out =
      shMode === "stats"
        ? await drawStatsCard(shYear, shFmt)
        : await drawShare(shFilm, shFmt, $("shNote").checked);
    if (tok !== shTok) return;
    shCv = out.cv;
    shCv.className = "share-canvas";
    shCv.setAttribute(
      "aria-label",
      shMode === "stats" ? "Pratinjau kartu statistik" : "Pratinjau kartu share " + shFilm.title,
    );
    $("shPrev").replaceChildren(shCv);
    $("shHint").textContent = out.missed
      ? "Poster tidak bisa dimuat (tautan mati atau diblokir). Coba unggah file poster lewat tombol Ubah."
      : "";
  }
  function openStatsShare() {
    shMode = "stats";
    shYear = statsY;
    $("sht").textContent = "Kartu statistik";
    $("shNote").parentNode.style.display = "none";
    $("shPrev").replaceChildren();
    shCv = null;
    $("shbg").classList.add("open");
    $("add").style.display = "none";
    renderShare();
  }
  function openShare(f) {
    shMode = "film";
    $("sht").textContent = "Kartu share";
    $("shNote").parentNode.style.display = "";
    shFilm = f;
    $("shPrev").replaceChildren();
    shCv = null;
    $("shbg").classList.add("open");
    $("add").style.display = "none";
    renderShare();
  }
  function closeShare() {
    shTok++;
    $("shbg").classList.remove("open");
    if (!$("bg").classList.contains("open") && !$("sbg").classList.contains("open")) $("add").style.display = "";
  }
  function shBlob() {
    return new Promise((res) => (shCv ? shCv.toBlob(res, "image/png") : res(null)));
  }
  function shName() {
    if (shMode === "stats") return "karcis-film-statistik-" + shYear + ".png";
    return (
      "karcis-film-" +
      (String(shFilm.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "film") +
      ".png"
    );
  }
  function downloadBlob(b) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = shName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  $("shClose").onclick = closeShare;
  $("shbg").addEventListener("click", (e) => {
    if (e.target === $("shbg")) closeShare();
  });
  $("shFmt").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.dataset.f === shFmt) return;
    shFmt = b.dataset.f;
    document
      .querySelectorAll("#shFmt button")
      .forEach((x) => x.setAttribute("aria-pressed", x.dataset.f === shFmt));
    renderShare();
  });
  $("shNote").addEventListener("change", renderShare);
  $("shSave").onclick = async () => {
    const b = await shBlob();
    if (!b) return toast("Kartu belum siap, coba lagi");
    // iPhone/iPad sering memblokir unduhan lewat tombol: pakai menu bagikan (ada "Simpan Gambar")
    if (isIOS()) {
      const file = new File([b], shName(), { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: shMode === "stats" ? "Statistik Karcis Film" : shFilm.title });
        } catch (e) {
          if (e && e.name !== "AbortError") toast("Gagal menyimpan kartu");
        }
        return;
      }
    }
    downloadBlob(b);
    toast("Kartu diunduh. Cek folder Unduhan.");
  };
  $("shShare").onclick = async () => {
    const b = await shBlob();
    if (!b) return toast("Kartu belum siap, coba lagi");
    const file = new File([b], shName(), { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: shMode === "stats" ? "Statistik Karcis Film" : shFilm.title });
      } catch (e) {
        if (e && e.name !== "AbortError") toast("Gagal membagikan kartu");
      }
    } else {
      downloadBlob(b);
      toast("Perangkat ini belum bisa berbagi langsung, kartu diunduh");
    }
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeStats();
      closeShare();
    }
  });


  /* ============ WARNA DINAMIS DARI POSTER ============ */
  function rgb2hsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b),
      l = (mx + mn) / 2,
      d = mx - mn;
    let h = 0,
      sat = 0;
    if (d) {
      sat = d / (1 - Math.abs(2 * l - 1));
      h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return [h, sat, l];
  }
  async function posterTint(f) {
    const key = f.poster || "t:" + f.title,
      hit = colorCache.get(key);
    if (hit) return hit;
    let res = { h: hue(f.title), s: 60 };
    if (f.poster) {
      const img = await loadPoster(f.poster);
      if (img) {
        try {
          const cw = 32,
            ch = 48,
            cv = document.createElement("canvas");
          cv.width = cw;
          cv.height = ch;
          const x = cv.getContext("2d", { willReadFrequently: true });
          x.drawImage(img, 0, 0, cw, ch);
          const d = x.getImageData(0, 0, cw, ch).data,
            wsum = new Array(36).fill(0),
            ssum = new Array(36).fill(0);
          for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 200) continue;
            const p = rgb2hsl(d[i], d[i + 1], d[i + 2]);
            if (p[2] < 0.12 || p[2] > 0.92 || p[1] < 0.22) continue;
            const w = p[1] * (1 - Math.abs(p[2] - 0.5) * 1.3),
              b = Math.floor(p[0] / 10) % 36;
            wsum[b] += w;
            ssum[b] += w * p[1];
          }
          let best = 0;
          for (let i = 1; i < 36; i++) if (wsum[i] + 0.5 * (wsum[(i + 35) % 36] + wsum[(i + 1) % 36]) > wsum[best] + 0.5 * (wsum[(best + 35) % 36] + wsum[(best + 1) % 36])) best = i;
          if (wsum[best] > 0.5) res = { h: best * 10 + 5, s: Math.round(Math.max(55, Math.min(88, (ssum[best] / wsum[best]) * 100))) };
        } catch (e) {}
      }
    }
    colorCache.set(key, res);
    return res;
  }
  function setPageTint(t) {
    const r = document.documentElement.style;
    if (!t) {
      r.removeProperty("--tint");
      r.removeProperty("--tint2");
      return;
    }
    r.setProperty("--tint", "hsl(" + t.h + " " + t.s + "% 52%)");
    r.setProperty("--tint2", "hsl(" + ((t.h + 45) % 360) + " " + t.s + "% 55%)");
  }
  function applyTint(f, t) {
    const el = document.querySelector("#feat .featured");
    if (el && el.dataset.fid === String(f.id)) {
      el.style.setProperty("--ph", t.h);
      el.dataset.tint = "1";
      setPageTint(t);
    }
  }
  function tintFeat(f) {
    const el = document.querySelector("#feat .featured");
    if (el) el.dataset.fid = f.id;
    const hit = colorCache.get(f.poster || "t:" + f.title);
    if (hit) applyTint(f, hit);
    else posterTint(f).then((t) => applyTint(f, t));
  }

  /* ============ KOLEKSI PUBLIK ============ */
  function isMissingTable(e) {
    return !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|schema cache|Could not find/i.test(e.message || ""));
  }
  function publicFilms(withNotes) {
    return films.map((f) => {
      const o = Object.assign({}, f);
      if (!withNotes) delete o.note;
      return o;
    });
  }
  async function loadPub() {
    pub = null;
    if (!currentUser) return;
    const { data, error } = await supabase
      .from("public_collections")
      .select("slug,title,show_notes")
      .eq("user_id", currentUser.id)
      .maybeSingle();
    if (!error && data) pub = { slug: data.slug, title: data.title, notes: !!data.show_notes };
    if (needPublicSync) {
      needPublicSync = false;
      syncPublic();
    }
  }
  function syncPublic() {
    if (!pub || !currentUser) return;
    clearTimeout(pubTimer);
    pubTimer = setTimeout(async () => {
      const { error } = await supabase
        .from("public_collections")
        .update({ films: publicFilms(pub.notes), updated_at: new Date().toISOString() })
        .eq("user_id", currentUser.id);
      if (error) console.error(error);
    }, 1500);
  }
  function collLink() {
    return location.origin + location.pathname + "?k=" + pub.slug;
  }
  function randSlug() {
    const a = new Uint8Array(10);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
  }
  function collUI() {
    const on = !!pub;
    $("cName").value = on ? pub.title : $("cName").value || "Koleksi film " + (userName || "saya");
    $("cNotes").checked = on ? pub.notes : $("cNotes").checked;
    $("cLinkBox").style.display = on ? "" : "none";
    if (on) {
      $("cLink").value = collLink();
      $("cOpen").href = collLink();
    }
    $("cSave").textContent = on ? "Simpan perubahan" : "Aktifkan link publik";
    $("cOff").style.display = on ? "" : "none";
    $("cOff").textContent = "Matikan link";
    $("collIntro").textContent = on
      ? "Siapa pun yang punya link ini bisa melihat koleksimu (hanya baca). Daftar ikut diperbarui otomatis setiap kamu mengubahnya."
      : "Buat satu link untuk membagikan daftar tontonanmu. Teman bisa melihatnya tanpa login, tetapi tidak bisa mengubah apa pun.";
  }
  function openColl() {
    if (!currentUser) return;
    $("cErr").textContent = "";
    collUI();
    $("cbg").classList.add("open");
    $("add").style.display = "none";
  }
  function closeColl() {
    $("cbg").classList.remove("open");
    if (!$("bg").classList.contains("open") && !$("sbg").classList.contains("open") && !$("shbg").classList.contains("open"))
      $("add").style.display = "";
  }
  async function copyText(t) {
    try {
      await navigator.clipboard.writeText(t);
      return true;
    } catch (e) {
      try {
        $("cLink").select();
        return document.execCommand("copy");
      } catch (_) {
        return false;
      }
    }
  }
  let offArm = false;
  $("openColl").onclick = openColl;
  $("collClose").onclick = closeColl;
  $("cbg").addEventListener("click", (e) => {
    if (e.target === $("cbg")) closeColl();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeColl();
  });
  $("cCopy").onclick = async () => toast((await copyText(collLink())) ? "Link disalin" : "Gagal menyalin, salin manual dari kolom");
  $("cShare").onclick = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: pub.title, text: "Lihat koleksi tontonanku di Karcis Film", url: collLink() });
      } catch (e) {}
    } else $("cCopy").click();
  };
  $("cSave").onclick = async () => {
    const title = $("cName").value.trim() || "Koleksi Karcis Film",
      notes = $("cNotes").checked;
    $("cErr").textContent = "";
    $("cSave").disabled = true;
    try {
      if (pub) {
        const { error } = await supabase
          .from("public_collections")
          .update({ title, show_notes: notes, films: publicFilms(notes), updated_at: new Date().toISOString() })
          .eq("user_id", currentUser.id);
        if (error) throw error;
        pub.title = title;
        pub.notes = notes;
        toast("Koleksi publik diperbarui");
      } else {
        const ins = (slug) =>
          supabase
            .from("public_collections")
            .upsert({ slug, user_id: currentUser.id, title, show_notes: notes, films: publicFilms(notes), updated_at: new Date().toISOString() }, { onConflict: "user_id" });
        let slug = randSlug(),
          r = await ins(slug);
        if (r.error && r.error.code === "23505") {
          slug = randSlug();
          r = await ins(slug);
        }
        if (r.error) throw r.error;
        pub = { slug, title, notes };
        toast("Link publik aktif");
      }
      collUI();
    } catch (e) {
      $("cErr").textContent = isMissingTable(e)
        ? "Fitur ini belum aktif di database. Jalankan file supabase-setup.sql di Supabase (SQL Editor) terlebih dahulu."
        : "Gagal menyimpan: " + (e.message || e);
    }
    $("cSave").disabled = false;
  };
  $("cOff").onclick = async () => {
    if (!offArm) {
      offArm = true;
      $("cOff").textContent = "Ya, matikan link";
      setTimeout(() => {
        offArm = false;
        if (pub) $("cOff").textContent = "Matikan link";
      }, 4000);
      return;
    }
    offArm = false;
    const { error } = await supabase.from("public_collections").delete().eq("user_id", currentUser.id);
    if (error) {
      $("cErr").textContent = "Gagal mematikan link: " + error.message;
      return;
    }
    pub = null;
    collUI();
    toast("Link publik dimatikan");
  };

  async function enterViewer(slug) {
    viewOnly = true;
    document.body.classList.add("viewer");
    $("authGate").style.display = "none";
    $("logout").textContent = "Buat koleksimu";
    $("logout").onclick = () => {
      location.href = location.pathname;
    };
    const { data, error } = await supabase.rpc("get_public_collection", { p_slug: slug });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) {
      films = [];
      $("hello").textContent =
        navigator.onLine === false ? "Tidak ada koneksi internet." : "Koleksi tidak ditemukan atau link sudah dimatikan.";
      render();
      return;
    }
    films = Array.isArray(row.films) ? row.films : [];
    tab = films.some((f) => f.status === "watched") ? "watched" : "watching";
    $("hello").textContent = row.title;
    document.title = row.title + " \u00b7 Karcis Film";
    render();
  }


  /* ============ ISI OTOMATIS (TMDB / JIKAN) ============ */
  const AL_QUERY =
    "query($q:String){Page(perPage:6){media(search:$q,type:ANIME,isAdult:false,sort:[SEARCH_MATCH,POPULARITY_DESC]){id title{romaji english}format status startDate{year}endDate{year}seasonYear episodes duration genres studios(isMain:true){nodes{name}}coverImage{large medium}}}}";
  const AL_FORMAT = { MOVIE: "Movie", TV: "TV", TV_SHORT: "Short", OVA: "OVA", ONA: "ONA", SPECIAL: "Special", MUSIC: "Music" };
  function srcName(s) {
    return s === "tmdb" ? "TMDB" : s === "anilist" ? "AniList" : "MyAnimeList";
  }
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
        genres: (x.genres || []).slice(0, 6),
        studio: (x.studios && x.studios.nodes && x.studios.nodes[0] && x.studios.nodes[0].name) || "",
        poster: cv.large || cv.medium || "",
        thumb: cv.medium || cv.large || "",
        episodes: x.episodes || null,
        runtime: x.duration || null,
      };
    });
  }
  // Anime dicari langsung dari browser ke AniList (cepat, tanpa key, tidak lewat server)
  async function anilistDirect(q, sig) {
    const ctl = new AbortController();
    let timedOut = false;
    const t = setTimeout(() => {
      timedOut = true;
      ctl.abort();
    }, 6000);
    const onAbort = () => ctl.abort();
    sig.addEventListener("abort", onAbort);
    try {
      const r = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query: AL_QUERY, variables: { q } }),
        signal: ctl.signal,
      });
      if (!r.ok) throw new Error("AniList " + r.status);
      const j = await r.json();
      if (j.errors) throw new Error("AniList error");
      return mapAniList(j);
    } catch (e) {
      if (timedOut) throw new Error("AniList timeout");
      throw e;
    } finally {
      clearTimeout(t);
      sig.removeEventListener("abort", onAbort);
    }
  }
  function acClose() {
    clearTimeout(acTimer);
    if (acCtl) acCtl.abort();
    acSeq++;
    $("acBox").hidden = true;
    $("acBox").innerHTML = "";
    $("fTitle").setAttribute("aria-expanded", "false");
    acItems = [];
    acIdx = -1;
  }
  function acRender(items, note) {
    acItems = items;
    acIdx = -1;
    if (!items.length && !note) return acClose();
    $("acBox").innerHTML =
      (note ? '<li class="ac-note">' + esc(note) + "</li>" : "") +
      items
        .map((r, i) => {
          const meta = [r.type + (r.sub && r.sub !== "TV" ? " " + r.sub : ""), yearLabel(r)].filter(Boolean).join(" \u00b7 ");
          return (
            '<li class="ac-it" role="option" data-i="' + i + '">' +
            (r.thumb ? '<img src="' + esc(r.thumb) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<span class="ac-ph"></span>') +
            '<span class="ac-tx"><b>' + esc(r.title) + "</b><small>" + esc(meta) + " \u00b7 " + srcName(r.src) + "</small></span></li>"
          );
        })
        .join("");
    $("acBox").hidden = false;
    $("fTitle").setAttribute("aria-expanded", "true");
  }
  async function acSearch(q) {
    const seq = ++acSeq;
    if (acCtl) acCtl.abort();
    acCtl = new AbortController();
    const sig = acCtl.signal,
      enc = encodeURIComponent(q);
    let tm = null,
      an = null,
      tmWarn = "",
      anFail = false,
      broken = false;
    const draw = () => {
      if (seq !== acSeq) return;
      const items = (tm || []).slice(0, 4).concat((an || []).slice(0, 4), (tm || []).slice(4), (an || []).slice(4)).slice(0, 8),
        pending = tm === null || an === null;
      if (broken && !items.length)
        return acRender([], navigator.onLine === false ? "Sedang offline. Isi data secara manual." : "Pencarian otomatis belum tersedia. Isi data secara manual.");
      let note = "";
      if (tmWarn === "key") note = "Film & series belum aktif: kunci TMDB belum diatur dengan benar di Vercel.";
      else if (tmWarn === "err") note = "Film & series sedang tidak tersedia.";
      else if (anFail) note = "Anime sementara tidak tersedia. Coba lagi sebentar lagi.";
      else if (an === null && tm !== null) note = "Mencari anime\u2026";
      else if (pending && !items.length) note = "Mencari\u2026";
      if (!pending && !items.length && !note) note = "Tidak ada hasil. Isi data secara manual saja.";
      acRender(items, note);
    };
    const get = async (part) => {
      const r = await fetch("/api/search?q=" + enc + "&s=" + part, { signal: sig });
      if (!r.ok || (r.headers.get("content-type") || "").indexOf("json") < 0) throw new Error("unavailable");
      return r.json();
    };
    draw();
    const pT = get("tmdb").then(
      (j) => {
        tm = j.results || [];
        const w = j.warnings || [];
        tmWarn = w.indexOf("tmdb_no_key") >= 0 || w.indexOf("tmdb_bad_key") >= 0 ? "key" : w.length ? "err" : "";
        draw();
      },
      (e) => {
        if (e && e.name === "AbortError") return;
        tm = [];
        broken = true;
        draw();
      },
    );
    const getAnime = async () => {
      try {
        return { results: await anilistDirect(q, sig), warnings: [] };
      } catch (e) {
        if (e && e.name === "AbortError" && sig.aborted) throw e;
      }
      return get("anime"); // cadangan lewat server (AniList lalu Jikan)
    };
    const pA = getAnime().then(
      (j) => {
        an = j.results || [];
        anFail = (j.warnings || []).length > 0;
        draw();
      },
      (e) => {
        if (e && e.name === "AbortError") return;
        an = [];
        anFail = true;
        draw();
      },
    );
    await Promise.all([pT, pA]);
  }
  function usePosterAuto(src) {
    $("pv").textContent = "Memuat poster\u2026";
    const load = (u, fail) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => {
        try {
          fromImg(im);
        } catch (e) {
          fail();
        }
      };
      im.onerror = fail;
      im.src = u;
    };
    // lewat proxy gambar agar bisa disimpan sebagai data (tidak bergantung pada situs asal)
    load("https://wsrv.nl/?url=" + encodeURIComponent(src) + "&w=500&output=jpg", () => useUrl(src));
  }
  function fillFromResult(d) {
    $("fMoreHint").textContent = "Terisi otomatis: tahun, genre, produksi, poster";
    $("fTitle").value = d.title || $("fTitle").value;
    if (TYPES.indexOf(d.type) >= 0) $("fType").value = d.type;
    $("fOngoing").checked = !!d.ongoing;
    syncYear();
    $("fYear").value = d.year || "";
    $("fYearEnd").value = !d.ongoing && d.yearEnd ? d.yearEnd : "";
    if ((d.genres || []).length) {
      fg = [];
      addG(d.genres.join(","));
    }
    if (d.studio) $("fStudio").value = d.studio;
    if (d.poster) usePosterAuto(d.poster);
    autoMeta = { ext: d.ext };
    if (d.runtime) autoMeta.runtime = d.runtime;
    if (d.episodes) autoMeta.episodes = d.episodes;
  }
  async function acPick(i) {
    const r = acItems[i];
    if (!r) return;
    acClose();
    $("acMsg").textContent = "Mengisi data\u2026";
    let d = r;
    if (r.src === "tmdb") {
      try {
        const resp = await fetch("/api/search?src=" + r.kind + "&id=" + r.id);
        const j = await resp.json();
        if (j && j.item) d = Object.assign({}, r, j.item);
      } catch (e) {}
    }
    d.ext = r.src + ":" + r.kind + ":" + r.id;
    fillFromResult(d);
    $("acMsg").textContent = "Data terisi dari " + srcName(r.src) + ". Periksa lagi sebelum menyimpan.";
  }
  $("fTitle").addEventListener("input", () => {
    clearTimeout(acTimer);
    const q = $("fTitle").value.trim();
    if (q.length < 2) return acClose();
    acTimer = setTimeout(() => acSearch(q), 450);
  });
  $("fTitle").addEventListener("keydown", (e) => {
    if ($("acBox").hidden) return;
    const its = $("acBox").querySelectorAll(".ac-it");
    if (e.key === "Escape") {
      e.stopPropagation();
      acClose();
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && its.length) {
      e.preventDefault();
      acIdx = (acIdx + (e.key === "ArrowDown" ? 1 : -1) + its.length) % its.length;
      its.forEach((el, k) => el.classList.toggle("on", k === acIdx));
      its[acIdx].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && acIdx >= 0) {
      e.preventDefault();
      acPick(+its[acIdx].dataset.i);
    }
  });
  $("acBox").addEventListener("mousedown", (e) => {
    const li = e.target.closest(".ac-it");
    if (!li) return;
    e.preventDefault();
    acPick(+li.dataset.i);
  });
  document.addEventListener("click", (e) => {
    if (!$("acBox").hidden && !e.target.closest(".acwrap")) acClose();
  });


  /* ============ PWA: OFFLINE, PASANG, SERVICE WORKER ============ */
  function isNetErr(e) {
    return !!e && /failed to fetch|network|load failed|fetch/i.test((e.message || "") + " " + (e.name || ""));
  }
  // Mode offline: hanya melihat salinan koleksi terakhir yang tersimpan di perangkat.
  function enterOffline(uid) {
    let id = uid,
      raw = null;
    try {
      id = id || localStorage.getItem("karcis-last-user");
      raw = id && localStorage.getItem(KEY + "-" + id);
    } catch (e) {}
    if (!raw) return false;
    let list;
    try {
      list = JSON.parse(raw);
    } catch (e) {
      return false;
    }
    if (!Array.isArray(list)) return false;
    films = list;
    offline = true;
    offlineUid = id;
    userName = cachedName(id);
    setGreeting();
    if (!readPending(id)) syncedSnap = raw; // salinan ini = kondisi terakhir yang sudah sinkron
    document.body.classList.toggle("has-pending", !!readPending(id));
    currentUser = null; // tanpa pengguna aktif: tidak ada yang ditulis ke database
    document.body.classList.add("offline");
    $("authGate").style.display = "none";
    render();
    toast("Mode offline: perubahan disimpan di perangkat");
    return true;
  }
  addEventListener("online", () => {
    if (offline) location.reload();
    else retrySync();
  });

  let deferredInstall = null;
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (!isStandalone()) $("installApp").hidden = false;
  });
  addEventListener("appinstalled", () => {
    deferredInstall = null;
    $("installApp").hidden = true;
    toast("Aplikasi terpasang");
  });
  $("installApp").onclick = async () => {
    if (deferredInstall) {
      deferredInstall.prompt();
      try {
        await deferredInstall.userChoice;
      } catch (e) {}
      deferredInstall = null;
      $("installApp").hidden = true;
    } else if (isIOS()) {
      toast("Ketuk Bagikan, lalu Tambah ke Layar Utama");
    }
  };
  try {
    if (localStorage.getItem("karcis-install-dismiss")) document.body.classList.add("install-dismissed");
  } catch (e) {}
  $("installDismiss").onclick = () => {
    document.body.classList.add("install-dismissed");
    try {
      localStorage.setItem("karcis-install-dismiss", "1");
    } catch (e) {}
  };
  if (isIOS() && !isStandalone()) {
    $("installSub").textContent = "Ketuk Bagikan, lalu Tambah ke Layar Utama";
    $("installApp").hidden = false;
  }
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }


  /* ============ NAMA PANGGILAN ============ */
  function displayName(user) {
    const nick = String(((user && user.user_metadata) || {}).nickname || "").trim();
    if (nick) return nick;
    // cadangan: dari bagian depan email, mis. "siti.rahma22@gmail.com" -> "Siti"
    const n = String((user && user.email) || "")
      .split("@")[0]
      .split(/[._+-]/)[0]
      .replace(/\d+$/, "");
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : "";
  }
  function cachedName(uid) {
    try {
      return localStorage.getItem("karcis-name-" + uid) || "";
    } catch (e) {
      return "";
    }
  }
  function setGreeting() {
    if (viewOnly) return;
    const h = new Date().getHours(),
      g = h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 18 ? "Selamat sore" : "Selamat malam";
    $("hello").textContent = g + (userName ? " " + userName : "") + ". Mau nonton apa hari ini?";
  }
  function openName() {
    if (viewOnly) return;
    if (!currentUser) return toast("Perlu koneksi internet untuk mengubah nama");
    $("nErr").textContent = "";
    $("nInput").value = String((currentUser.user_metadata || {}).nickname || "").trim();
    $("nInput").placeholder = displayName({ email: currentUser.email }) || "Nama panggilan";
    $("nbg").classList.add("open");
    $("add").style.display = "none";
    setTimeout(() => $("nInput").focus(), 60);
  }
  function closeName() {
    $("nbg").classList.remove("open");
    if (!$("bg").classList.contains("open") && !$("sbg").classList.contains("open") && !$("shbg").classList.contains("open") && !$("cbg").classList.contains("open"))
      $("add").style.display = "";
  }
  $("hello").addEventListener("click", openName);
  $("hello").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openName();
    }
  });
  $("nClose").onclick = closeName;
  $("nCancel").onclick = closeName;
  $("nbg").addEventListener("click", (e) => {
    if (e.target === $("nbg")) closeName();
  });
  $("nInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("nSave").click();
    if (e.key === "Escape") closeName();
  });
  $("nSave").onclick = async () => {
    const v = $("nInput").value.trim().slice(0, 24);
    $("nErr").textContent = "";
    $("nSave").disabled = true;
    try {
      const { data, error } = await supabase.auth.updateUser({ data: { nickname: v } });
      if (error) throw error;
      currentUser = (data && data.user) || Object.assign({}, currentUser, { user_metadata: Object.assign({}, currentUser.user_metadata, { nickname: v }) });
      userName = displayName(currentUser);
      try {
        localStorage.setItem("karcis-name-" + currentUser.id, userName);
      } catch (e) {}
      setGreeting();
      closeName();
      toast("Nama panggilan disimpan");
    } catch (e) {
      $("nErr").textContent = "Gagal menyimpan: " + ((e && e.message) || e);
    }
    $("nSave").disabled = false;
  };

  const fine = matchMedia("(hover:hover) and (pointer:fine)").matches && !reduce;
  let cur = null;
  function flat(c) {
    c.style.setProperty("--rx", "0deg");
    c.style.setProperty("--ry", "0deg");
  }
  document.addEventListener("pointermove", (e) => {
    if (!fine) return;
    const c = e.target.closest && e.target.closest(".card,.featured");
    if (cur && cur !== c) flat(cur);
    cur = c;
    if (!c) return;
    const r = c.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width,
      y = (e.clientY - r.top) / r.height,
      k = c.classList.contains("featured") ? 4 : 9;
    c.style.setProperty("--ry", ((x - 0.5) * k).toFixed(1) + "deg");
    c.style.setProperty("--rx", ((0.5 - y) * k).toFixed(1) + "deg");
    c.style.setProperty("--mx", x * 100 + "%");
    c.style.setProperty("--my", y * 100 + "%");
  });
  setGreeting();
  addEventListener("resize", () => render());
 
  
async function enterApp(user) {
  currentUser = user;
  userName = displayName(user);
  try {
    localStorage.setItem("karcis-name-" + user.id, userName);
  } catch (e) {}
  setGreeting();

  // Ambil pengaturan tampilan saja.
  try {
    const p = JSON.parse(localStorage.getItem(PK) || "{}");
    if (p.t) document.documentElement.dataset.theme = p.t;
    if (p.v) view = p.v;
  } catch (e) {}

  // Mulai dengan koleksi kosong.
  films = [];

  const { data, error } = await supabase
    .from("film_library")
    .select("films")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    currentUser = null;
    if (isNetErr(error) && enterOffline(user.id)) return;
    $("authMessage").textContent =
      "Gagal mengambil data: " + error.message;
    return;
  }

  if (data) {
    films = Array.isArray(data.films) ? data.films : [];
  } else {
    // Akun baru dimulai dengan koleksi kosong.
    const { error: insertError } = await supabase
      .from("film_library")
      .upsert({
        user_id: user.id,
        films: []
      });

    if (insertError) {
      $("authMessage").textContent =
        "Gagal membuat koleksi: " + insertError.message;
      currentUser = null;
      return;
    }
  }

  // Ada perubahan yang dibuat saat offline? Gabungkan dengan data server, jangan menimpanya.
  if (readPending(user.id)) {
    let local = null;
    try {
      local = JSON.parse(localStorage.getItem(KEY + "-" + user.id) || "null");
    } catch (e) {}
    if (Array.isArray(local)) {
      const r = await syncPending(user.id, films, local);
      if (r && r.ok) {
        films = r.films;
        toast("Perubahan offline disinkronkan");
      } else {
        films = local; // gagal sinkron: tampilkan data perangkat, perubahan tetap menunggu
        toast("Perubahan offline belum tersinkron. Akan dicoba lagi.");
      }
    } else clearPending(user.id);
  }
  if (!readPending(user.id)) syncedSnap = JSON.stringify(films);
  document.body.classList.toggle("has-pending", !!readPending(user.id));

  // Simpan cache terpisah berdasarkan ID akun.
  localStorage.setItem(
    KEY + "-" + user.id,
    JSON.stringify(films)
  );

  try {
    localStorage.setItem("karcis-last-user", user.id);
  } catch (e) {}

  $("authGate").style.display = "none";
  render();
  loadPub();
  if (new URLSearchParams(location.search).get("action") === "add") {
    history.replaceState(null, "", location.pathname);
    openForm();
  }
}


  
$("authLogin").onclick = async () => {
  const email = $("authEmail").value.trim().toLowerCase();
  const password = $("authPassword").value;

  if (!email || !password) {
    $("authMessage").textContent =
      "Email dan password wajib diisi.";
    return;
  }

  $("authMessage").textContent = "Sedang login...";

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    $("authMessage").textContent =
      error.message === "Invalid login credentials"
        ? "Email atau password salah. Pastikan email sudah dikonfirmasi."
        : error.message;
    return;
  }

  await enterApp(data.user);
};


  
$("authSignup").onclick = async () => {
  const email = $("authEmail").value.trim().toLowerCase();
  const password = $("authPassword").value;

  if (!email || !password) {
    $("authMessage").textContent =
      "Email dan password wajib diisi.";
    return;
  }

  if (password.length < 6) {
    $("authMessage").textContent =
      "Password minimal 6 karakter.";
    return;
  }

  $("authMessage").textContent = "Sedang membuat akun...";

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: window.location.origin
    }
  });

  if (error) {
    $("authMessage").textContent = error.message;
    return;
  }

  if (data.session) {
    await enterApp(data.user);
  } else {
    $("authMessage").textContent =
      "Akun berhasil dibuat. Silakan konfirmasi email, kemudian login.";
  }
};


  $("logout").onclick = async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      toast("Gagal logout: " + error.message);
      return;
    }

    try {
      localStorage.removeItem("karcis-last-user");
    } catch (e) {}
    location.reload();
  };

  async function startApp() {
    if (navigator.onLine === false && enterOffline()) return;
    let r;
    try {
      r = await supabase.auth.getSession();
    } catch (e) {
      r = { data: {}, error: e };
    }
    const { data, error } = r;

    if (error) {
      if ((navigator.onLine === false || isNetErr(error)) && enterOffline()) return;
      $("authMessage").textContent = error.message;
      return;
    }

    if (data && data.session) {
      await enterApp(data.session.user);
    }
  }
$("forgotPassword").onclick = async () => {
  const email = $("authEmail").value.trim().toLowerCase();

  if (!email) {
    alert("Masukkan email terlebih dahulu.");
    return;
  }

  const { error } = await supabase.auth.resetPasswordForEmail(
    email,
    {
      redirectTo: window.location.origin
    }
  );

  if (error) {
    alert(error.message);
  } else {
    alert("Link pemulihan password sudah dikirim ke email.");
  }
};

  if (new URLSearchParams(location.search).get("k")) enterViewer(new URLSearchParams(location.search).get("k"));
  else startApp();

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      const b = document.querySelector(
        '.tab[aria-selected="true"]'
      );

      if (b) {
        $("ind").style.width = b.offsetWidth + "px";
        $("ind").style.transform =
          "translateX(" + b.offsetLeft + "px)";
      }
    });
  }
})();