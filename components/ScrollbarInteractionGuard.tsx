'use client';

import { useEffect } from 'react';
import { installScrollbarInteractionGuard } from '../lib/scrollbar-interaction';
import { installScrollCues } from '../lib/scroll-cues';
import { installModalRows } from '../lib/modal-rows';

export default function ScrollbarInteractionGuard() {
  useEffect(installScrollbarInteractionGuard, []);
  useEffect(installModalRows, []);
  useEffect(installScrollCues, []);
  return null;
}
