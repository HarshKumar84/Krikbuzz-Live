const key = "krikbuzz-shell-1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(key),
        html = await fetch("/", { cache: "reload" });
      const assets = [
        ...(await html.clone().text()).matchAll(
          /(?:src|href)="(\/assets\/[^"]+)"/g,
        ),
      ].map((x) => x[1]);
      await cache.addAll([...assets, "/icon.svg", "/manifest.webmanifest"]);
      await cache.put("/", html);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    u.origin !== location.origin ||
    u.pathname.startsWith("/api/") ||
    e.request.method !== "GET"
  )
    return;
  e.respondWith(
    (async () => {
      const c = await caches.open(key);
      try {
        const r = await fetch(e.request);
        if (r.ok) await c.put(e.request, r.clone());
        return r;
      } catch {
        return (await c.match(e.request)) || Response.error();
      }
    })(),
  );
});
