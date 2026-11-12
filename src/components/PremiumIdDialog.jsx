import React, {useEffect, useRef} from 'react';

export default function PremiumIdDialog({title, busy=false, onClose, children}) {
  const dialog = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    const node = dialog.current;
    node.showModal();
    return () => { node.close(); previous?.focus?.(); };
  }, []);
  return <dialog ref={dialog} className="premium-dialog" aria-labelledby="premium-dialog-title"
    onCancel={event => {event.preventDefault(); if (!busy) close.current();}}>
    <h2 id="premium-dialog-title">{title}</h2>{children}
  </dialog>;
}
