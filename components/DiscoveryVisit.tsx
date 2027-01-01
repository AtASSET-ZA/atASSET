'use client';

import { useEffect } from 'react';
import { recordDiscovery } from '../lib/discovery-client';

export default function DiscoveryVisit() {
  useEffect(() => { recordDiscovery('visit'); }, []);
  return null;
}
