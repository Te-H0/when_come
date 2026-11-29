import { getCurrentUserId } from '@/lib/supabase';
import { PERSONAL_SPLASH_USER_ROLES } from './personalSplashTarget';
import type { PersonalSplashRole } from './personalSplashTarget';

export async function getPersonalSplashRole(userId: string | null): Promise<PersonalSplashRole | null> {
  if (!userId) return null;
  if (import.meta.env.DEV && import.meta.env.VITE_LOCAL_DEMO === 'true') {
    const preview = import.meta.env.VITE_PERSONAL_SPLASH_PREVIEW;
    if (preview === 'true' || preview === 'owner' || preview === 'jiwu' || preview === 'default') {
      const { DEMO_USER_ID } = await import('@/dev/demo/session');
      if (userId === DEMO_USER_ID) return preview === 'jiwu' ? 'jiwu' : preview === 'default' ? null : 'owner';
    }
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(userId));
  const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return PERSONAL_SPLASH_USER_ROLES[fingerprint] ?? null;
}

export async function isPersonalSplashUser(userId: string | null): Promise<boolean> {
  return await getPersonalSplashRole(userId) !== null;
}

export function loadStartupLogoImage(): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Startup logo unavailable'));
    image.src = '/startup-logo.png';
  });
}

export async function loadStartupLogoSource(): Promise<string | null> {
  return (await loadStartupLogoImage()).src;
}

export async function loadPersonalSplashImage(): Promise<HTMLImageElement> {
  const { default: photo } = await import('../assets/personal-startup.jpg');
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Startup photo unavailable'));
    image.src = photo;
  });
}

export async function loadPersonalSplashPhoto(): Promise<string | null> {
  if (!await isPersonalSplashUser(await getCurrentUserId())) return null;
  return (await loadPersonalSplashImage()).src;
}
