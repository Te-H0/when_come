import { getCurrentUserId } from '@/lib/supabase';
import { PERSONAL_SPLASH_USER_HASHES } from './personalSplashTarget';

export async function isPersonalSplashUser(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  if (import.meta.env.DEV && import.meta.env.VITE_LOCAL_DEMO === 'true' && import.meta.env.VITE_PERSONAL_SPLASH_PREVIEW === 'true') {
    const { DEMO_USER_ID } = await import('@/dev/demo/session');
    return userId === DEMO_USER_ID;
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(userId));
  const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return PERSONAL_SPLASH_USER_HASHES.includes(fingerprint);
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
