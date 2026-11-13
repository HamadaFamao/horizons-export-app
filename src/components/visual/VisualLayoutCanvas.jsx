import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import VisualManagementPreview from './VisualManagementPreview';

export default function VisualLayoutCanvas({
  location,
  items,
  mobile,
  selectedId,
  onSelect,
}) {
  const { t } = useTranslation();
  const frame = useRef(null);
  const container = useRef(null);
  const [target, setTarget] = useState(null);
  const [height, setHeight] = useState(360);
  const [available, setAvailable] = useState(390);
  const viewport = mobile ? 390 : 1024;
  const scale = Math.min(1, available / viewport);

  useEffect(() => {
    const observer = new ResizeObserver((entries) =>
      setAvailable(entries[0].contentRect.width)
    );
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!target) return;
    const copyStyles = () => {
      const head = target.ownerDocument.head;
      head.querySelectorAll('[data-preview-style]').forEach((n) => n.remove());
      document.querySelectorAll('style,link[rel="stylesheet"]').forEach((node) => {
        const copy = node.cloneNode(true);
        copy.setAttribute('data-preview-style', '');
        head.appendChild(copy);
      });
    };
    copyStyles();
    const styles = new MutationObserver(copyStyles);
    styles.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    const resize = new ResizeObserver(() =>
      setHeight(Math.max(180, Math.ceil(target.getBoundingClientRect().height) + 2))
    );
    resize.observe(target);
    return () => {
      styles.disconnect();
      resize.disconnect();
    };
  }, [target]);

  return (
    <div
      ref={container}
      style={{
        width: '100%',
        height: height * scale,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <iframe
        ref={frame}
        title={t('s1.visual_workspace.layout_preview_title', {
          location: location?.label || '',
        })}
        className="vl-live-frame"
        style={{
          position: 'absolute',
          inset: 0,
          width: viewport,
          maxWidth: 'none',
          height,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
        srcDoc={
          '<!doctype html><html style="overflow:hidden"><head></head><body style="margin:0"><div id="visual-preview-root" style="display:flow-root"></div></body></html>'
        }
        onLoad={() =>
          setTarget(frame.current.contentDocument.getElementById('visual-preview-root'))
        }
      >
        {target &&
          createPortal(
            <VisualManagementPreview
              exact
              location={location}
              items={items}
              mobile={mobile}
              selectedId={selectedId}
              onSelect={onSelect}
            />,
            target
          )}
      </iframe>
    </div>
  );
}
