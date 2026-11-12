// Capture the browser-owned offer before React/auth hydration. Memory only.
(function () {
  if (window.famoInstallOffer) return;
  let event = null;
  let installed = false;
  const notify = () => window.dispatchEvent(new Event('famo-install-change'));
  window.famoInstallOffer = {
    snapshot: () => ({ event, installed }),
    take: () => { const next = event; event = null; notify(); return next; },
  };
  window.addEventListener('beforeinstallprompt', (next) => {
    next.preventDefault(); event = next; installed = false; notify();
  });
  window.addEventListener('appinstalled', () => {
    event = null; installed = true; notify();
  });
})();
