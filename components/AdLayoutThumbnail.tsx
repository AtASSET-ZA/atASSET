'use client';

import { useEffect, useRef, useState } from 'react';
import type { AdTemplateId } from '../lib/ad-studio';
import { renderMarketplaceAdCanvas, type MarketplaceAdContent } from '../lib/marketplace-ad-renderer';
import styles from './AdStudioClient.module.css';

export default function LayoutThumbnail({ content, templateId }: {
  content: MarketplaceAdContent;
  templateId?: AdTemplateId;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const target = ref.current;
    if (!target) return;
    let cancelled = false;
    setFailed(false);
    const render = () => {
      const sample = templateId
        ? { ...content, design: 'saved-brand' as const, brand: { ...content.brand, templateId, customDesign: null } }
        : content;
      const scratch = document.createElement('canvas');
      void renderMarketplaceAdCanvas(scratch, sample, { useBestPhotoFit: false, thumbnail: true })
        .then(() => {
          if (cancelled) return;
          const context = target.getContext('2d');
          if (!context) throw new Error('Canvas unavailable');
          const scale = Math.min(480 / scratch.width, 270 / scratch.height);
          target.width = Math.round(scratch.width * scale);
          target.height = Math.round(scratch.height * scale);
          context.drawImage(scratch, 0, 0, target.width, target.height);
        })
        .catch(() => { if (!cancelled) setFailed(true); })
        .finally(() => { scratch.width = scratch.height = 0; });
    };
    if (typeof IntersectionObserver === 'undefined') {
      render();
      return () => { cancelled = true; };
    }
    const observer = new IntersectionObserver(entries => {
      if (cancelled || !entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      render();
    });
    observer.observe(target);
    return () => { cancelled = true; observer.disconnect(); };
  }, [content, templateId]);
  return <>
    <canvas ref={ref} className={styles.thumbnail} hidden={failed} aria-hidden="true" />
    {failed && <small>Preview unavailable</small>}
  </>;
}
