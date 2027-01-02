import { useEffect, useRef } from 'react';

/**
 * Wires browser / Android hardware Back button to close an open modal/sheet
 * one step back instead of navigating away or closing the app.
 */
export default function useModalBackClose(open, onClose, modalKey = 'modal') {
  const pushedRef = useRef(false);
  const closedByPopRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    if (open) {
      closedByPopRef.current = false;
      if (!pushedRef.current) {
        try {
          window.history.pushState(
            { ...(window.history.state || {}), __famoModal: modalKey },
            ''
          );
          pushedRef.current = true;
        } catch {
          pushedRef.current = false;
        }
      }

      const handlePopState = () => {
        if (pushedRef.current) {
          pushedRef.current = false;
          closedByPopRef.current = true;
          onCloseRef.current?.();
        }
      };

      window.addEventListener('popstate', handlePopState);
      return () => {
        window.removeEventListener('popstate', handlePopState);
      };
    }

    if (pushedRef.current && !closedByPopRef.current) {
      pushedRef.current = false;
      if (window.history.state?.__famoModal === modalKey) {
        try {
          window.history.back();
        } catch {
          // ignore
        }
      }
    }
    return undefined;
  }, [open, modalKey]);

  // Clean up pushed marker on unmount while open
  useEffect(() => {
    return () => {
      if (
        typeof window !== 'undefined' &&
        pushedRef.current &&
        window.history.state?.__famoModal === modalKey
      ) {
        pushedRef.current = false;
        try {
          window.history.replaceState(
            { ...(window.history.state || {}), __famoModal: null },
            ''
          );
        } catch {
          // ignore
        }
      }
    };
  }, [modalKey]);
}
