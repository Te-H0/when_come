import { getCurrentUserId, subscribeCurrentUserId } from '@/lib/supabase';
import { getPersonalSplashRole, loadPersonalSplashImage, loadStartupLogoImage } from './personalSplash';
import { STARTUP_LOGO_CORNER_FRACTION } from './startupBrand';

const STARTUP_LINK_SELECTOR = 'link[data-personal-startup-image]';

interface StartupDimensions {
  width: number;
  height: number;
  pixelRatio: number;
}

type StartupDrawingContext = Pick<CanvasRenderingContext2D,
  'scale' | 'fillStyle' | 'fillRect' | 'save' | 'beginPath' | 'roundRect' | 'clip' |
  'drawImage' | 'restore' | 'font' | 'textAlign' | 'textBaseline' | 'fillText' | 'globalCompositeOperation'>;

interface StartupCanvas {
  width: number;
  height: number;
  getContext: (contextId: '2d') => StartupDrawingContext | null;
  toDataURL: (type: string) => string;
}

/** Device-sized PNG for Apple's launch-image link, generated after account verification. */
function renderStartupImage(image: HTMLImageElement, dimensions: StartupDimensions, canvas: StartupCanvas, content: 'logo' | 'photo'): string | null {
  const { width, height, pixelRatio } = dimensions;
  if (![width, height, pixelRatio].every(value => Number.isFinite(value) && value > 0) ||
      image.naturalWidth <= 0 || image.naturalHeight <= 0) return null;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const context = canvas.getContext('2d');
  if (!context) return null;

  const style = getComputedStyle(document.documentElement);
  const aspectRatio = image.naturalWidth / image.naturalHeight;
  const imageWidth = Math.min(width * 0.8, 320, height * 0.65 * aspectRatio);
  const imageHeight = imageWidth / aspectRatio;
  const left = (width - imageWidth) / 2;
  const top = (height - imageHeight - 45) / 2;
  const radius = Number.parseFloat(style.getPropertyValue('--radius-card')) || 16;
  context.scale(pixelRatio, pixelRatio);
  context.fillStyle = style.getPropertyValue('--surface-startup-photo').trim() || '#DEDAD4';
  context.fillRect(0, 0, width, height);
  if (content === 'logo') {
    const logoWidth = Math.min(width * 0.8, 320, height * 0.5 * aspectRatio);
    const logoHeight = logoWidth / aspectRatio;
    context.save();
    context.beginPath();
    context.roundRect((width - logoWidth) / 2, (height - logoHeight) / 2, logoWidth, logoHeight, Math.min(logoWidth, logoHeight) * STARTUP_LOGO_CORNER_FRACTION);
    context.clip();
    context.drawImage(image, (width - logoWidth) / 2, (height - logoHeight) / 2, logoWidth, logoHeight);
    context.restore();
    const source = canvas.toDataURL('image/png');
    return source.startsWith('data:image/png') ? source : null;
  }
  context.save();
  context.beginPath();
  context.roundRect(left, top, imageWidth, imageHeight, radius);
  context.clip();
  context.drawImage(image, left, top, imageWidth, imageHeight);
  context.restore();
  context.fillStyle = style.getPropertyValue('--text-primary').trim() || '#111827';
  context.font = `500 18px ${getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif'}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('지우 화이팅', width / 2, top + imageHeight + 32.5);
  const source = canvas.toDataURL('image/png');
  return source.startsWith('data:image/png') ? source : null;
}

export function renderPersonalStartupImage(image: HTMLImageElement, dimensions: StartupDimensions, canvas: StartupCanvas): string | null {
  return renderStartupImage(image, dimensions, canvas, 'photo');
}
export function renderBrandStartupImage(image: HTMLImageElement, dimensions: StartupDimensions, canvas: StartupCanvas): string | null {
  return renderStartupImage(image, dimensions, canvas, 'logo');
}

export function clearPersonalStartupImages(): void {
  document.querySelectorAll(STARTUP_LINK_SELECTOR).forEach(link => link.remove());
}

export function installPersonalStartupImages(image: HTMLImageElement, createCanvas: () => StartupCanvas = () => document.createElement('canvas'), content: 'logo' | 'photo' = 'photo'): void {
  clearPersonalStartupImages();
  if (!('standalone' in navigator)) return;
  const width = Math.min(screen.width, screen.height);
  const height = Math.max(screen.width, screen.height);
  const pixelRatio = window.devicePixelRatio;
  try {
    for (const orientation of ['portrait', 'landscape']) {
      const dimensions = orientation === 'portrait'
        ? { width, height, pixelRatio }
        : { width: height, height: width, pixelRatio };
      const source = renderStartupImage(image, dimensions, createCanvas(), content);
      if (!source) { clearPersonalStartupImages(); return; }
      const link = document.createElement('link');
      link.rel = 'apple-touch-startup-image';
      link.href = source;
      link.dataset.personalStartupImage = 'true';
      link.dataset.startupContent = content;
      link.media = `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${pixelRatio}) and (orientation: ${orientation})`;
      document.head.append(link);
    }
  } catch {
    // Canvas support and OS launch-image caching must never block entering the app.
    clearPersonalStartupImages();
  }
}

/** iOS may cache these links for a later cold launch. It does not affect the current OS launch. */
export function watchPersonalStartupImages(): () => void {
  clearPersonalStartupImages();
  if (!('standalone' in navigator)) return () => {};
  let active = true;
  let generation = 0;
  let currentUserId: string | null | undefined;

  function handleUserChange(userId: string | null) {
    if (!active || userId === currentUserId) return;
    currentUserId = userId;
    const attempt = ++generation;
    clearPersonalStartupImages();
    // Supabase auth callbacks must finish synchronously before requesting other auth work.
    queueMicrotask(() => {
      void (async () => {
        const role = await getPersonalSplashRole(userId);
        if (!active || attempt !== generation) return;
        const content = role === 'jiwu' ? 'photo' : 'logo';
        const image = content === 'photo' ? await loadPersonalSplashImage() : await loadStartupLogoImage();
        if (active && attempt === generation) installPersonalStartupImages(image, undefined, content);
      })().catch(() => {
        if (active && attempt === generation) clearPersonalStartupImages();
      });
    });
  }

  const unsubscribe = subscribeCurrentUserId(handleUserChange);
  void getCurrentUserId().then(userId => {
    if (active && generation === 0) handleUserChange(userId);
  }).catch(() => {
    if (active && generation === 0) clearPersonalStartupImages();
  });
  return () => {
    active = false;
    generation += 1;
    unsubscribe();
    clearPersonalStartupImages();
  };
}
