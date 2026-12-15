'use client';

import { useEffect } from 'react';
import { installMobileKeyboard } from '../lib/mobile-keyboard';
import { installKeyboardNavigation } from '../public/app-offline/keyboard-navigation.mjs';

export default function KeyboardNavigation() {
  useEffect(() => installKeyboardNavigation(document), []);
  useEffect(installMobileKeyboard, []);
  return null;
}
