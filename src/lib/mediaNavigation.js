// Vertical navigation changes posts; horizontal navigation stays in a photo album.
export function mediaDestination(items, index, delta, axis = 'vertical') {
  const current = items[index];
  if (!current) return index;
  if (axis === 'horizontal') {
    if (!current.album_id || current.type === 'video') return index;
    const album = items.map((item, i) => ({item, i})).filter(({item}) => item.album_id === current.album_id && item.type !== 'video');
    return album[album.findIndex(entry => entry.i === index) + delta]?.i ?? index;
  }
  let next = index + delta;
  while (next >= 0 && next < items.length) {
    if (!current.album_id || items[next].album_id !== current.album_id || current.type === 'video') return next;
    next += delta;
  }
  return index;
}
