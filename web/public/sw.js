// Only the public dashboard and versioned build assets are cacheable.
const CACHE_NAME = "ai-radar-v3";
const DATA = ["/data/radar.json", "/data/history.json"];

async function valid(response, path) {
  if (!response.ok) return false;
  const type = response.headers.get("Content-Type") || "";
  if (DATA.includes(path)) {
    if (!type.includes("application/json")) return false;
    const value = await response
      .clone()
      .json()
      .catch(() => null);
    return path === DATA[0]
      ? Array.isArray(value?.items) &&
          !!value.items.length &&
          !!value.stats &&
          !!value.generated_at
      : Array.isArray(value) &&
          value.length > 0 &&
          value.every((day) => Array.isArray(day?.items));
  }
  if (path.startsWith("/assets/"))
    return type.includes(path.endsWith(".js") ? "javascript" : "text/css");
  return type.includes("text/html");
}

async function respond(request, path, immutable) {
  const cache = await caches.open(CACHE_NAME).catch(() => null);
  const previous = await cache?.match(request);
  if (immutable && previous) return previous;
  try {
    const response = await fetch(request);
    if (!(await valid(response, path))) return previous || response;
    await cache?.put(request, response.clone()).catch(() => {});
    return response;
  } catch (error) {
    if (previous) return previous;
    throw error;
  }
}

self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((k) => /^ai-radar-v\d+$/.test(k) && k !== CACHE_NAME)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.search
  )
    return;
  const path = url.pathname;
  const asset = /^\/assets\/[\w.-]+-[\w-]+\.(js|css)$/.test(path);
  if (asset || DATA.includes(path) || path === "/" || path === "/index.html") {
    event.respondWith(respond(request, path, asset));
  }
});
