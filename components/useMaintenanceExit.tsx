'use client';

import { useState } from 'react';
import PaperworkDiscardDialog from './PaperworkDiscardDialog';

export function useMaintenanceExit() {
  const [pending, setPending] = useState<null | (() => void)>(null);
  function request(dirty: boolean, leave: () => void) {
    if (dirty) setPending(() => leave);
    else leave();
  }
  return {
    request,
    confirmation: pending ? <PaperworkDiscardDialog onKeep={() => setPending(null)}
      onDiscard={() => { setPending(null); pending(); }} /> : null,
  };
}
