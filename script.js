(function () {
    const SUPABASE_URL = "https://ydhedhvvcxekpqpusyhg.supabase.co";
  const SUPABASE_KEY = "sb_publishable_Mwl3Vtvsa49fgBgOl8ip8w_FhRtYjFI";

  const supabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
  );

  let currentUser = null;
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
  function toast(m) {
    const t = $("toast");
    t.textContent = m;
    t.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("on"), 2200);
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
  
async function saveCloud() {
  if (!currentUser) return;

  const { error } = await supabase
    .from("film_library")
    .upsert({
      user_id: currentUser.id,
      films: films
    });

  if (error) {
    console.error(error);
    toast("Gagal menyimpan ke database: " + error.message);
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(films));
  } catch (e) {
    console.error(e);
  }

  saveCloud();
}
function save() {
  try {
    if (currentUser) {
      localStorage.setItem(
        KEY + "-" + currentUser.id,
        JSON.stringify(films)
      );
    }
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
      return;
    }
    const st = f.poster
      ? "background:linear-gradient(90deg,rgba(15,13,31,.92),rgba(15,13,31,.5)),url('" +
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
    let acts = "";
    if (f.status === "watching")
      acts +=
        '<button class="btn small primary" data-a="done" data-id="' +
        f.id +
        '">Tandai selesai</button>';
    if (f.status === "plan")
      acts +=
        '<button class="btn small primary" data-a="start" data-id="' +
        f.id +
        '">Mulai menonton</button>';
    acts += '<button class="btn small" data-a="edit" data-id="' + f.id + '">Ubah</button>';
    acts +=
      confirmId === f.id
        ? '<button class="btn small danger" data-a="del" data-id="' +
          f.id +
          '">Ya, hapus</button><button class="btn small" data-a="no">Batal</button>'
        : '<button class="btn small danger" data-a="ask" data-id="' + f.id + '">Hapus</button>';
    return (
      '<li class="card' +
      (anim ? " in" : "") +
      '" style="--i:' +
      Math.min(i, 14) +
      '" data-s="' +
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
      '</small></div><div class="info"><h3>' +
      esc(f.title) +
      '</h3><p class="meta">' +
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
      '<div class="acts"><a class="btn small" target="_blank" rel="noopener" href="' +
      trailer(f) +
      '">Trailer</a>' +
      acts +
      "</div></div></li>"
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
    L.innerHTML = arr.length
      ? arr.map(card).join("")
      : '<li class="empty">' +
        (q || genreF || typeF
          ? "Tidak ada tontonan yang cocok dengan pencarian atau filter."
          : "Belum ada film di daftar “" + LABEL[tab] + "”. Tekan Tambah film untuk memulai.") +
        "</li>";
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
    drawStars();
    drawG();
    syncForm();
    syncYear();
    $("bg").classList.add("open");
    $("add").style.display = "none";
    setTimeout(() => $("fTitle").focus(), 50);
  }
  function closeForm() {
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
    if (e.key === "Escape") closeForm();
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
      $("err").textContent = "Judul film wajib diisi.";
      $("fTitle").focus();
      return;
    }
    if ($("fYear").value && (isNaN(y) || y < 1888 || y > 2100)) {
      $("err").textContent = (range ? "Tahun mulai" : "Tahun terbit") + " harus antara 1888 dan 2100.";
      return;
    }
    if (range && !ongoing && $("fYearEnd").value && (isNaN(ye) || ye < 1888 || ye > 2100)) {
      $("err").textContent = "Tahun selesai harus antara 1888 dan 2100.";
      return;
    }
    if (range && (ongoing || !isNaN(ye)) && !y) {
      $("err").textContent = "Isi tahun mulai terlebih dahulu.";
      return;
    }
    if (!isNaN(ye) && ye < y) {
      $("err").textContent = "Tahun selesai tidak boleh lebih awal dari tahun mulai.";
      return;
    }
    if (type === "Series" && y && !ongoing && isNaN(ye)) {
      $("err").textContent = "Series: isi tahun selesai, atau centang \u201cMasih tayang\u201d.";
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
  $("theme").onclick = () => {
    const r = document.documentElement,
      dark = r.dataset.theme
        ? r.dataset.theme === "dark"
        : matchMedia("(prefers-color-scheme:dark)").matches;
    r.dataset.theme = dark ? "light" : "dark";
    savePrefs();
  };
  function onAct(e) {
    const b = e.target.closest("button");
    if (!b) return;
    const id = +b.dataset.id,
      a = b.dataset.a,
      f = films.find((x) => x.id === id);
    if (a === "ask") confirmId = id;
    else if (a === "no") confirmId = null;
    else if (a === "del") {
      films = films.filter((x) => x.id !== id);
      confirmId = null;
      save();
      toast("Film dihapus");
    } else if (a === "edit") {
      openForm(f);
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
  $("list").addEventListener("click", onAct);
  $("feat").addEventListener("click", onAct);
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
  const h = new Date().getHours();
  $("hello").textContent =
    (h < 11
      ? "Selamat pagi Adnan"
      : h < 15
        ? "Selamat siang Adnan"
        : h < 18
          ? "Selamat sore Adnan"
          : "Selamat malam Adnan") + ". Mau nonton apa hari ini?";
  addEventListener("resize", () => render());
 
  
async function enterApp(user) {
  currentUser = user;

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
    $("authMessage").textContent =
      "Gagal mengambil data: " + error.message;
    currentUser = null;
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

  // Simpan cache terpisah berdasarkan ID akun.
  localStorage.setItem(
    KEY + "-" + user.id,
    JSON.stringify(films)
  );

  $("authGate").style.display = "none";
  render();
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

    location.reload();
  };

  async function startApp() {
    const { data, error } = await supabase.auth.getSession();

    if (error) {
      $("authMessage").textContent = error.message;
      return;
    }

    if (data.session) {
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
      redirectTo: "https://karcisfilm.netlify.app"
    }
  );

  if (error) {
    alert(error.message);
  } else {
    alert("Link pemulihan password sudah dikirim ke email.");
  }
};

  startApp();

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
