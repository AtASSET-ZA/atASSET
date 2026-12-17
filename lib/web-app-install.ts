// Capture the single-use browser prompt before hydration or client navigation.
export const WEB_APP_INSTALL_SCRIPT = `
window.addEventListener('beforeinstallprompt', function (event) {
  event.preventDefault();
  window.atAssetInstallPrompt = event;
});
window.addEventListener('appinstalled', function () {
  window.atAssetInstallPrompt = undefined;
  window.atAssetInstalled = true;
  try { localStorage.setItem('atasset.installed', 'yes'); } catch {}
});
`;

declare global {
  interface Window {
    atAssetInstallPrompt?: Event & {
      prompt(): Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
    };
    atAssetInstalled?: boolean;
  }
}

export function appleMobile() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function runningAsApp() {
  return !!(window.atAssetInstalled || (navigator as Navigator & { standalone?: boolean }).standalone ||
    window.matchMedia('(display-mode: standalone), (display-mode: minimal-ui)').matches ||
    (!document.fullscreenElement && window.matchMedia('(display-mode: fullscreen)').matches));
}

export function isAppInstalled() {
  if (runningAsApp()) return true;
  try { return localStorage.getItem('atasset.installed') === 'yes'; }
  catch { return false; }
}

export function canOfferInstall() {
  if (isAppInstalled()) return false;
  // Browsers may suppress the native prompt after a previous dismissal.
  return !!window.atAssetInstallPrompt || appleMobile() || /Android/.test(navigator.userAgent);
}

export function installInstructions() {
  if (appleMobile()) return 'Open atASSET in Safari. Tap Share, then Add to Home Screen. If shown, turn on Open as Web App, then tap Add.';
  return /Android/.test(navigator.userAgent)
    ? 'In Chrome, open the browser menu and choose Install app or Add to Home screen.'
    : 'Open atASSET in Chrome or Edge and choose the install option in the address bar or browser menu.';
}

// Consume the browser event synchronously in the user's button handler.
export async function requestAppInstall() {
  const prompt = window.atAssetInstallPrompt;
  if (!prompt) return 'instructions';
  delete window.atAssetInstallPrompt;
  try {
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'accepted') {
      try { localStorage.setItem('atasset.installed', 'yes'); } catch { /* Storage is optional. */ }
    }
    return outcome;
  } catch { return 'instructions'; }
}
