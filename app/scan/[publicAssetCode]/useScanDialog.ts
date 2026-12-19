import { useLayoutEffect } from 'react';
import { calculateWebsiteScale } from '../../../lib/website-canvas';
import { useLeadDialog } from '../../../components/leads/useLeadDialog';

export function useScanDialog(onClose: () => void, busy: boolean) {
  const dialog = useLeadDialog(onClose, busy);
  // This portal is outside the zoomable canvas. Fit landscape to the same
  // design width on rotation, independent of the user's page zoom.
  useLayoutEffect(() => {
    function fit() {
      const width = document.documentElement.clientWidth;
      const height = document.documentElement.clientHeight;
      if (!dialog.current) return;
      const landscape = width > height;
      dialog.current.style.setProperty('zoom', String(landscape ? Math.min(1, calculateWebsiteScale(width)) : 1));
      dialog.current.style.paddingInline = landscape ? '' : '.75rem';
    }
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [dialog]);

  return dialog;
}
