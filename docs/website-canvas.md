# Canonical website canvas

The normal website has one 1440 logical CSS-pixel composition. `lib/website-canvas.ts` owns the width, scale formula, manual limits, storage contract and native route boundary. `SiteWorkspaceZoom` owns the single CSS `zoom` value. Its name remains for import continuity; the former content-only zoom system has been replaced.

Auto uses `min(1.2, availableUnzoomedBrowserWidth / WEBSITE_DESIGN_WIDTH)`. Width changes magnification continuously. A 900 logical-pixel reference height resolves former visual `vh` values; actual screen height never selects a composition or determines scale. The document remains the vertical scroll owner. Auto fits the canvas; manual sizes above the fit width allow horizontal scrolling.

The header, page, footer, tracker and website portal root are descendants of the same canvas. The website photo background and home-page ambient glow live in a fixed sibling outside the zoomed canvas, so their size and coverage stay tied to the physical viewport. Header discovery attaches only the existing page-size toolbar. It does not decide whether a route gets scaled. Minus/plus start from the current scale, change by one percentage point and clamp to 15–200%. Clicking the percentage restores Auto. Manual page scale resets on a new visit. The phone entry choice and guide history use separate storage keys.

## Overlays and viewport mechanics

`WebsitePortal` redirects body portals to the canvas's overlay root in website context. It resolves the host after commit, including initially open dialogs. Native app portals and explicit in-page portal targets keep their original host. Normal components import this wrapper instead of `react-dom` for body portals.

CSS zoom scales fixed descendants while preserving their viewport attachment. `websiteLogicalRect` and `websiteVisibleViewport` convert rendered anchor/viewport coordinates to logical pixels for shared dropdown positioning. `DropdownOverlay` observes the mounted portal element and responds to scrolling, resizing and `aim4price:canvas-geometry`. Account and register custom selects use the same conversion helpers. The account scrollbar converts pointer movement once; map and Home scroll geometry distinguish rendered distances from logical offsets.

`--website-visible-height` represents the visible viewport divided by the canvas scale. It is used only for overlay scrolling limits. `--website-dialog-reference-width` freezes percentage-based dialog widths to the canonical canvas minus the overlay’s logical padding. It prevents a manually enlarged modal from narrowing its text and cards to the physical viewport. `data-website-overlay` roots allow safe alignment and scrolling when a manually enlarged dialog exceeds the visible viewport. Website decorative background geometry uses the physical viewport and remains fixed during horizontal and vertical navigation. Native routes retain their existing background wrapper.

## Native product boundary

These prefixes, with exact segment boundaries, bypass the canvas entirely:

- `/owner-app/**`, `/dealer/**`, `/field-manager/**`
- `/scan/**`, `/fuel-scan/**`

The dedicated app implementations and nested device-width viewports are unchanged. The two scan workflows retain their dedicated viewports. Admin now uses the canonical canvas and shared Page size toolbar, with a device-width viewport. Account pages that manage app access remain normal website pages.

Shared responsive styles remain scoped to documents without a website canvas. Canonical equivalents use the website context and fixed design variables. Website clients that reuse Dealer/Field Manager controls select extracted website CSS through `useWebsiteStyles`; the original app styles remain intact. Accessibility, print, hover and pointer media behavior is retained. Valuation's coarse-pointer/video-autoplay detection is interaction behavior, not a layout selector.

## Removed architecture

The normal root no longer uses a 980 viewport. The compact desktop continuity and header tuning stylesheets are removed. Their applicable desktop design values belong to Home/header CSS. Normal website width, height and orientation media branches no longer select layouts. Viewport-dependent visual values resolve against the fixed design dimensions. Shared native branches retain their original responsive behavior. `asset-register-view-tuning.css` remains because its product styling is not a responsive scaling layer.

## Validation and limits

Run `node scripts/verify-website-canvas.cjs` for real-component checks at 1920, 1600, 1440, 1366, 1280, 1024, 768 and 430 pixels, plus height, controls, portals, footer, header and native mobile boundary checks. The runner temporarily installs `tests/fixtures/website-canvas-page.tsx`, intercepts data APIs with synthetic test records and removes the route on exit. It never exercises production writes. Set `CANVAS_BASELINE_URL` to compare native login geometry against a separately running base checkout. Evidence is written to `.next/canvas-validation`; CI uploads it.

Chromium rounds thin borders and text metrics at fractional CSS zoom, so geometry comparisons allow accumulated border-pixel rounding while checking the fixed width, composition, typography, scrolling and scale separately. Screenshot rasterization is not pixel-identical across magnifications.

Browsers do not expose a standard cross-platform unzoomed content-width API. On touch devices (including phone emulation), Auto uses the layout viewport's `clientWidth`, so a desktop-sized outer window cannot prevent phone fitting. It responds to viewport resize, orientation and primary-pointer changes. Pinch zoom does not change this layout width. On desktop, `outerWidth` is the stable width proxy so browser zoom is not immediately cancelled by Auto; unusual browser side panels, frames or docked developer tools can make that proxy wider than the content area. Manual sizing remains available. Browser magnification is enabled. Phone gestures on the website canvas use the page-size control described below. The automated zoom check simulates the browser's CSS-viewport/DPR change with a fixed outer width; it is not an operating-system accessibility test.

Data-backed browser checks use fixtures. Actual authenticated app workspaces, live maps, uploads and report/database integrations require staging credentials and services. The change does not modify their business logic.

## Recorded validation for this change

The clean production build completed successfully, including all 97 generated static pages. Its changed app/component/library files were byte-compared with the proposed source. The initial workspace build hit a temporary export-directory cleanup error; the clean checkout resolved that environment issue without changing the build configuration.

All requested npm suites passed: dropdown overlays (7), asset cards (25), umbrella modal design (36), signup (4), account app access (7), Owner operations (8), Dealer fast loading (4), and app umbrella access (4). Additional Field Manager parity, Dealer session and inventory checks passed (20). The final all-test sweep passed 1,082 of 1,137 tests. All 55 failures also occurred on the unchanged base commit; the base passed 1,077 of 1,136 with 59 failures. The full failure-name list and the 48 browser width results are recorded in [validation.json](website-canvas-evidence/validation.json).

Owner, Dealer and Field Manager login screenshots at 430 pixels were pixel-identical to the base checkout, in addition to matching DOM geometry and viewport metadata. This comparison covers their login surfaces, not authenticated operational workflows.

Review screenshots: [Home at 1440](website-canvas-evidence/home-1440.png), [Home at 430](website-canvas-evidence/home-430.png), [modal in Auto](website-canvas-evidence/register-modal-auto-430.png), [the same modal at 150%, scrolled horizontally](website-canvas-evidence/register-modal-manual-430.png).

## Checking phone entry

Auto fits the same website layout in portrait and landscape. The percentage button restores Auto after a manual adjustment.

In portrait, the rotation prompt appears on arrival and on entering a different wide section such as Asset Register, Cost Ledger, Maintenance or Shared Assets. A choice or dismissal pauses reminders for ten minutes in this tab. `Stay in portrait` also saves the cooldown on this device. Older permanent preferences expire on upgrade. The timer never opens a prompt by itself. Editing, visible modals and rotation on the same page do not trigger reminders. Sign-in, password resets, contact forms, invoice drop-off, messages and uploads skip the reminder. Wide sections include budgets, annual review, valuations, disposed assets and parts.

The pulsing `Click here` button and bottom-right shortcut share one rotation controller. The button requests fullscreen when available and asks the browser to lock the selected orientation. It waits for the phone to report the target before showing success. A failed or unanswered request releases the lock and any fullscreen session it started, shows a short manual turning cue and allows another tap. The deadline is three seconds. A successful lock stays in effect until the user switches direction, exits fullscreen or chooses **Page size → Use phone rotation**.

The shortcut shrinks to a single icon after 4.5 seconds or when Fit to screen appears. One tap still rotates. The controls hide during typing, the guide and page-size controls. Native modal dialogs host them in the active dialog so they remain tappable.

The guide plays on the first eligible landscape entry or portrait selection. On later visits to data workspaces, it can play twice more, after at least one day and then seven more days. A pinch or double tap reaching 115% of fitted width stops automatic reminders. Signing in, messaging, uploading and editing stay uninterrupted. It fits the current orientation, uses larger artwork in portrait, and disappears on the first interaction or after 4.8 seconds. Gestures pass through to the page. Reduced motion keeps the illustrations static. Use **Page size → Replay zoom guide** to see it again. To test first use, start with both site storage areas empty.

The zoom guide and **Download app** invitation share a 24-hour pause across tabs. Manual replay remains available. Returning phone users can receive the installation invitation at least a day after their first visit, once they spend 30 seconds in a supported workspace and pause for three seconds. It appears above the rotation control at the fitted size and stays out of dialogs. Only tapping **Download app** starts the browser installation flow or shows iPhone home-screen instructions. The invitation disappears after 15 seconds without focus. Ignoring it pauses invitations for 14 days. **Not now**, a declined installation or opening instructions pauses them for 30 days. Installed apps and browsers that recorded installation skip the invitation.

Run `node scripts/verify-website-mobile-sizing.cjs` for isolated Chromium checks of the real canvas component, with a desktop outer window and touch viewport, rotation, saved manual sizing/Auto, pinch magnification, and desktop browser zoom.

### Browser compatibility for the phone prompt

The prompt uses touch capability (any coarse pointer, touch points, or legacy touch events) and the screen's CSS short side to identify phones, including browsers in desktop mode. Screen orientation is preferred, followed by the legacy phone angle and then the layout viewport. Visual viewport changes from keyboards or pinch zoom no longer determine orientation when a screen orientation API is available. Devices without either orientation API necessarily fall back to their layout viewport.

Listeners support both modern `MediaQueryList` events and legacy `addListener`. Screen changes, legacy rotation, resize, restored pages and visibility changes refresh the prompt, with a deferred refresh for browsers that update geometry after the event. The close button stays usable with storage disabled; its choice then lasts only in memory. Native app route exclusions are unchanged.

`node --test tests/website-phone.test.mjs tests/site-workspace-zoom.test.mjs` checks eligibility and listener fallbacks. `scripts/verify-phone-rotation.cjs` mounts the actual website shell and checks modern screen orientation, legacy events, layout-only fallback, desktop mode, blocked storage, and desktop and tablet exclusions in Chromium, Firefox and WebKit. It also verifies both rotations, unlocking the canvas, the portrait guide and the close button. CI installs Playwright 1.56.1 and its three engines independently of production dependencies.

These engine/feature tests do not certify every branded browser, old browser version, physical phone, or embedded WebView. Real-device checks remain appropriate for Safari/iOS, Chrome/Android, Samsung Internet, Firefox, Edge, Opera, Brave and embedded browsers. A device with rotation locked can always close the prompt. This change does not add support for obsolete browsers unsupported by the rest of the Next.js application.

## Admin workspace

All Admin routes use the shared 1440-pixel canvas and Page size dialog. The toolbar is attached to the workspace header through `data-admin-zoom-host`. Admin geometry is held at the 1440-pixel composition; native responsive fallbacks remain scoped outside the canvas. The sidebar follows the visible viewport height and canvas origin. Account picker portals use logical canvas coordinates and respond to zoom changes. `ADMIN_CANONICAL_QA=1 node scripts/verify-admin-review.cjs` checks the real Admin components with synthetic data across screen sizes, plus the shared zoom dialog and recovery controls.

## Phone interaction checks

Two-finger gestures on the phone website canvas use the same 15–200% scale as Page size in both normal and fullscreen views. The focal point follows the fingertips within the scrollable range. Pinching back to the fitted width restores Auto. Maps, embedded media, existing browser magnification and controls marked `data-native-gestures` retain their own handling. Dedicated mobile routes keep their native viewport.

Double-tapping reading content zooms to twice the fitted size around the touch point. Double-tapping magnified content returns to Auto. Controls, editors, media, maps and interactive rows keep their original behaviour. Short messages confirm fitting and zoom limits.

The phone remembers each wide workspace's zoom relative to fitted width during client-side navigation. The ratio survives orientation changes within the 15–200% page limits. A fresh visit resets it. While a stack of dialogs is open, the page keeps one in-memory checkpoint of its zoom and scroll offsets. Closing the last dialog restores the checkpoint on the same URL. The checkpoint stores no form or asset data.

At 125% of the fitted width, a floating **Fit to screen** action appears at the bottom right of the visible phone screen. It stays out of the way during editing, the guide and the Page size dialog. Tapping it restores Auto, resets horizontal scrolling and keeps the current vertical reading position where possible.

The keyboard has a separate visible area. On phones the pre-edit layout height remains the basis for dialog sizing and pagination. The page or dialog scrolls the active field into view while preserving its normal dimensions and font size. A first tap on the active keyboard backdrop hides the keyboard. The close button and form actions remain available. Phone dialogs use a stable dim layer and keep scroll positions in memory during a continuous dialog sequence.

Run `node scripts/verify-website-mobile-sizing.cjs` for Chromium multi-touch in actual fullscreen with emulated device rotation, modal panning, field focus, Back navigation and keyboard sizing. Run `node --test tests/site-keyboard-navigation.test.cjs` for keyboard actions and fuel entry. The browser rotation suite also checks focus and simulated keyboard resizing in the full site shell. Physical device tests are still valuable, especially for OS-level keyboard behaviour.
