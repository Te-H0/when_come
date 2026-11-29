interface StartupLogoViewport {
  isIOS: boolean;
  standalone: boolean;
  statusBarStyle: string;
  screenWidth: number;
  screenHeight: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  viewportTop: number;
  scale: number;
  safeTop: number;
  editing: boolean;
}

/** Opaque iOS status bars reserve space ABOVE the web viewport, unlike the full-screen launch canvas. */
export function startupLogoViewportOffset(metrics: StartupLogoViewport): number {
  const { width, height } = metrics;
  if (!metrics.isIOS || !metrics.standalone || metrics.statusBarStyle !== 'default' || metrics.editing ||
      metrics.scale !== 1 || metrics.viewportTop !== 0 || metrics.safeTop !== 0) return 0;
  const dimensions = [metrics.screenWidth, metrics.screenHeight, width, height, metrics.viewportWidth, metrics.viewportHeight];
  if (!dimensions.every(value => Number.isFinite(value) && value > 0)) return 0;
  const portrait = width <= height;
  const screenWidth = portrait ? Math.min(metrics.screenWidth, metrics.screenHeight) : Math.max(metrics.screenWidth, metrics.screenHeight);
  const screenHeight = portrait ? Math.max(metrics.screenWidth, metrics.screenHeight) : Math.min(metrics.screenWidth, metrics.screenHeight);
  if (Math.abs(screenWidth - width) > 1 || Math.abs(metrics.viewportWidth - width) > 1 || Math.abs(metrics.viewportHeight - height) > 1) return 0;
  const reservedTop = screenHeight - height;
  // Large reductions indicate a keyboard, split view, or another viewport rather than a status bar.
  return reservedTop > 0 && reservedTop < screenHeight * 0.15 ? -reservedTop / 2 : 0;
}

export function measureStartupLogoOffset(overlay: HTMLElement): number {
  const inset = document.createElement('div');
  inset.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top)';
  document.body.append(inset);
  const safeTop = Number.parseFloat(getComputedStyle(inset).paddingTop) || 0;
  inset.remove();
  const bounds = overlay.getBoundingClientRect();
  const viewport = window.visualViewport;
  const active = document.activeElement;
  return startupLogoViewportOffset({
    isIOS: /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
    standalone: 'standalone' in navigator && navigator.standalone === true,
    statusBarStyle: document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-status-bar-style"]')?.content ?? 'default',
    screenWidth: screen.width, screenHeight: screen.height,
    width: bounds.width, height: bounds.height,
    viewportWidth: viewport?.width ?? window.innerWidth,
    viewportHeight: viewport?.height ?? window.innerHeight,
    viewportTop: viewport?.offsetTop ?? 0, scale: viewport?.scale ?? 1,
    safeTop,
    editing: active instanceof HTMLElement && (active.isContentEditable || active.matches('input,textarea,select')),
  });
}
