// A single finite moment inside the illustration, never on interface elements.
// Dependencies are injectable so visibility, cancellation and cleanup can be tested.
export function observeStudioAtmosphere(node, { view = window, page = document } = {}) {
  const preference = view.matchMedia('(prefers-reduced-motion: reduce)');
  let observer;
  let finished = false;

  const stop = () => {
    finished = true;
    observer?.disconnect();
    node.removeAttribute('data-alive');
  };
  const cancel = () => { if (page.hidden || preference.matches) stop(); };

  if (!preference.matches && !page.hidden && view.IntersectionObserver) {
    observer = new view.IntersectionObserver(entries => {
      if (!finished && !preference.matches && !page.hidden && entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .4)) {
        finished = true;
        node.setAttribute('data-alive', 'true');
        observer.disconnect();
      }
    }, { threshold: .4 });
    observer.observe(node);
  }
  preference.addEventListener('change', cancel);
  page.addEventListener('visibilitychange', cancel);
  return () => {
    stop();
    preference.removeEventListener('change', cancel);
    page.removeEventListener('visibilitychange', cancel);
  };
}
