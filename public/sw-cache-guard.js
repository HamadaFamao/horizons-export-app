self.addEventListener('activate', (event) => {
  const LEGACY_CACHES = new Set(['hashed-assets', 'js-cache', 'css-cache']);
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((name) => LEGACY_CACHES.has(name)).map((name) => caches.delete(name)))
    )
  );
});
