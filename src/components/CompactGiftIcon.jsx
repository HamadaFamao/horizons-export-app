import React, { useState } from 'react';

export default function CompactGiftIcon({ src }) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img src={src} alt="" aria-hidden="true" width="20" height="20" className="w-5 h-5 shrink-0 object-contain" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : <span aria-hidden="true" className="w-5 h-5 shrink-0 inline-flex items-center justify-center">🎁</span>;
}
