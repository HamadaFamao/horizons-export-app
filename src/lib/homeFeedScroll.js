// Observe only the feed tail. One automatic page per approach, never drain a short feed.
export function observeHomeFeedEnd(element, canLoad, load) {
  let root = element.parentElement;
  while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
  if (root === document.body || root === document.documentElement) root = null;
  const target = root || window;
  const position = () => root ? root.scrollTop : window.scrollY;
  let inside = false, armed = true, disposed = false, lastPosition = position();
  const check = () => {
    if (disposed) return;
    measure(); // Layout may have moved the sentinel since the last observer callback.
    if (!inside || !armed || document.hidden || !canLoad()) return;
    armed = false;
    lastPosition = position();
    load();
  };
  const measure = () => {
    const box = element.getBoundingClientRect();
    const viewport = root ? root.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    inside = box.top <= viewport.bottom + 500 && box.bottom >= viewport.top;
    if (!inside) armed = true;
  };
  const observer = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
      inside = entries.some(entry => entry.isIntersecting);
      if (!inside) armed = true;
      check();
    }, { root, rootMargin: '0px 0px 500px 0px' }) : null;
  observer?.observe(element);
  const onScroll = () => {
    measure();
    if (position() > lastPosition + 40) armed = true;
    check();
  };
  const onResize = () => { measure(); check(); };
  target.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onResize);
  if (!observer) onResize();
  return {
    check,
    dispose() {
      disposed = true;
      observer?.disconnect();
      target.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onResize);
    },
  };
}
