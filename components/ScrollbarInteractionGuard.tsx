'use client';

import { useEffect } from 'react';
import { installScrollbarInteractionGuard } from '../lib/scrollbar-interaction';
import { installScrollCues } from '../lib/scroll-cues';

export default function ScrollbarInteractionGuard() {
  useEffect(installScrollbarInteractionGuard, []);
  useEffect(installScrollCues, []);
  return null;
}
