// Service worker Karcis Film.
// Strategi: jaringan dulu untuk file aplikasi sendiri (update dari deploy langsung terlihat),
// cadangan dari cache saat offline. Panggilan data (Supabase, /api, TMDB, AniList) tidak disentuh.
// Ganti VERSION setiap kali daftar SHELL berubah agar cache lama dibersihkan.
const VERSION = "karcis-v1";
const SHELL = ["/", "/style.css", "/script.js", "/manifest.webmanifest", "/favicon.svg", "/apple-touch-icon.png", "/icon-192.png", "/icon-512.png"];
const CDN_HOSTS = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/api/")) return; // fungsi server: selalu langsung ke jaringan
    e.respondWith(networkFirst(req));
  } else if (CDN_HOSTS.indexOf(url.hostname) >= 0) {
    e.respondWith(staleWhileRevalidate(e));
  }
  // lainnya (Supabase, TMDB, AniList, gambar poster): tidak dicegat
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  const nav = req.mode === "navigate";
  try {
    const res = await fetch(req);
    if (res && res.status === 200 && res.type === "basic") cache.put(nav ? "/" : req, res.clone());
    return res;
  } catch (err) {
    const hit = nav ? await cache.match("/") : await cache.match(req);
    if (hit) return hit;
    throw err;
  }
}

async function staleWhileRevalidate(e) {
  const req = e.request;
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  const net = fetch(req)
    .then((res) => {
      if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
      return res;
    })
    .catch(() => hit);
  e.waitUntil(net);
  return hit || net;
}
