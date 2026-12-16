'use client';

import { useEffect, useLayoutEffect } from 'react';
import { installPhoneDialogs } from '../lib/phone-dialogs';
import { installMobileKeyboard } from '../lib/mobile-keyboard';
import { installKeyboardNavigation } from '../public/app-offline/keyboard-navigation.mjs';

export default function KeyboardNavigation() {
  useEffect(() => installKeyboardNavigation(document), []);
  useLayoutEffect(installPhoneDialogs, []);
  useEffect(installMobileKeyboard, []);
  return null;
}
