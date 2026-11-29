import { logClientError } from '@/lib/clientErrorLog';

const PROBE_VERSION = 'startup-layout-v1';
let reportedThisMount = false;

function rect(element: Element | null) {
  if (!element) return null;
  const bounds = element.getBoundingClientRect();
  return { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height, right: bounds.right, bottom: bounds.bottom };
}
function safeArea() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)';
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const values = {
    top: Number.parseFloat(style.paddingTop) || 0, bottom: Number.parseFloat(style.paddingBottom) || 0,
    left: Number.parseFloat(style.paddingLeft) || 0, right: Number.parseFloat(style.paddingRight) || 0,
  };
  probe.remove();
  return values;
}

/** Temporary, owner-only caller: one geometry observation per session, never identifiers or page contents. */
export function reportStartupLayout(phase: 'logo' | 'photo', overlay: HTMLElement, logo: SVGSVGElement | null): void {
  if (import.meta.env.DEV || reportedThisMount) return;
  try { if (sessionStorage.getItem(PROBE_VERSION) === 'sent') return; } catch { /* In-memory guard remains available. */ }
  try {
    const viewport = window.visualViewport;
    const context = {
      probeVersion: PROBE_VERSION,
      buildId: typeof __BUILD_ID__ === 'undefined' ? 'unknown' : __BUILD_ID__,
      phase,
      standalone: 'standalone' in navigator && navigator.standalone === true,
      displayModeStandalone: window.matchMedia?.('(display-mode: standalone)').matches ?? false,
      devicePixelRatio: window.devicePixelRatio,
      screen: { width: screen.width, height: screen.height, availWidth: screen.availWidth, availHeight: screen.availHeight },
      window: { innerWidth: window.innerWidth, innerHeight: window.innerHeight, outerWidth: window.outerWidth, outerHeight: window.outerHeight, scrollX: window.scrollX, scrollY: window.scrollY },
      document: { clientWidth: document.documentElement.clientWidth, clientHeight: document.documentElement.clientHeight },
      visualViewport: viewport ? { width: viewport.width, height: viewport.height, offsetLeft: viewport.offsetLeft, offsetTop: viewport.offsetTop, pageLeft: viewport.pageLeft, pageTop: viewport.pageTop, scale: viewport.scale } : null,
      safeArea: safeArea(),
      statusBarStyle: document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-status-bar-style"]')?.content ?? null,
      overlay: rect(overlay),
      logo: rect(logo),
    };
    reportedThisMount = true;
    try { sessionStorage.setItem(PROBE_VERSION, 'sent'); } catch { /* Session storage is optional. */ }
    logClientError({ path: '/startup-layout', method: 'OBSERVE', status: 200, code: null, message: PROBE_VERSION, context });
  } catch {
    // A diagnostic must never change the startup sequence or block entering the app.
  }
}
