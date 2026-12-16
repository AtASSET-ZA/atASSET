import { DesktopWorkspaceProvider } from '../components/DesktopWorkspace';
import { getDesktopScope, desktopWorkspace } from '../lib/desktop-workspace';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { APP_REQUEST_CONTEXT_SCRIPT } from '../lib/app-request-context';
import AdminWorkTrackerBar from '../components/AdminWorkTrackerBar';
import AppFooter from '../components/AppFooter';
import AppPatternBackground from '../components/AppPatternBackground';
import SiteWorkspaceZoom from '../components/SiteWorkspaceZoom';
import { BACKGROUND_PREFERENCE_SCRIPT } from '../lib/background-preference';
import { APP_THEME_SCRIPT } from '../lib/app-theme';
import AppThemeSync from '../components/AppThemeSync';
import KeyboardNavigation from '../components/KeyboardNavigation';
import StepActionStyles from '../components/StepActionStyles';
import HoverLabels from '../components/HoverLabels';
import ScrollbarInteractionGuard from '../components/ScrollbarInteractionGuard';
import { publicSiteUrl } from '../lib/public-site-url';
import { brandShareImage } from '../lib/public-site-origin';
import { WEBSITE_AUTO_MAX_SCALE, WEBSITE_DESIGN_WIDTH } from '../lib/website-canvas';
import { WEB_APP_INSTALL_SCRIPT } from '../lib/web-app-install';
import './globals.css';
import './modal-close.css';
import './hover-labels.css';
import '../public/app-theme.css';
import './asset-register-view-tuning.css';

const brandTitle = 'atASSET | Asset Management & Valuation Software South Africa';
const brandDescription =
  'Value machinery and vehicles, track costs and maintenance, and share asset information with permission using atASSET’s South African asset management software.';

const shareImage = brandShareImage();

export const metadata: Metadata = {
  title: {
    default: brandTitle,
    template: '%s | atASSET',
  },
  description: brandDescription,
  applicationName: 'atASSET',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'atASSET', statusBarStyle: 'default' },
  openGraph: {
    type: 'website',
    url: publicSiteUrl('/'),
    siteName: 'atASSET',
    title: brandTitle,
    description: brandDescription,
    images: [shareImage],
  },
  twitter: {
    card: 'summary_large_image',
    title: brandTitle,
    description: brandDescription,
    images: [shareImage],
  },
  icons: {
    icon: [
      { url: '/favicon.ico?v=4', sizes: 'any' },
      { url: '/favicon-16x16.png?v=4', type: 'image/png', sizes: '16x16' },
      { url: '/favicon-32x32.png?v=4', type: 'image/png', sizes: '32x32' },
      { url: '/icon.png?v=4', type: 'image/png', sizes: '512x512' },
    ],
    shortcut: ['/favicon.ico?v=4'],
    apple: [{ url: '/apple-touch-icon.png?v=4', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  userScalable: true,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const desktop = await getDesktopScope().catch(() => null);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Match Auto before hydration so a fresh phone page never paints at desktop size. */}
        <script dangerouslySetInnerHTML={{ __html: `if(matchMedia('(hover: none) and (pointer: coarse)').matches){document.documentElement.style.setProperty('--phone-initial-scale',Math.min(${WEBSITE_AUTO_MAX_SCALE},(document.documentElement.clientWidth||innerWidth)/${WEBSITE_DESIGN_WIDTH}))}` }} />
        <script dangerouslySetInnerHTML={{ __html: WEB_APP_INSTALL_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: BACKGROUND_PREFERENCE_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: APP_THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: APP_REQUEST_CONTEXT_SCRIPT }} />
        <link
          rel="preload"
          href="/fonts/montserrat-latin.woff"
          as="font"
          type="font/woff"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <ScrollbarInteractionGuard />
        <AppThemeSync />
        <StepActionStyles />
        <KeyboardNavigation />
        <HoverLabels />
        <div className="appRoot">
          <SiteWorkspaceZoom footer={<AppFooter />} operational={<AdminWorkTrackerBar />}>
            <DesktopWorkspaceProvider workspace={desktop ? desktopWorkspace(desktop) : null}><AppPatternBackground>{children}</AppPatternBackground></DesktopWorkspaceProvider>
          </SiteWorkspaceZoom>
        </div>
      </body>
    </html>
  );
}

