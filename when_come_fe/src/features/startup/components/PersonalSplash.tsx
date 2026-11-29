import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { getCurrentUserId, subscribeCurrentUserId } from '@/lib/supabase';
import { getPersonalSplashRole, loadPersonalSplashPhoto, loadStartupLogoSource } from '../services/personalSplash';
import { watchPersonalStartupImages } from '../services/iosStartupImages';
import { acquireStartupTheme } from '../services/startupTheme';
import { STARTUP_LOGO_CONTENT, STARTUP_LOGO_IMAGE } from '../services/startupLogoGeometry';
import { measureStartupLogoOffset } from '../services/startupLogoViewport';
import type { ReactNode } from 'react';
import type { PersonalSplashRole } from '../services/personalSplashTarget';

interface PersonalSplashProps {
  children: ReactNode;
  resolveRole?: (userId: string | null) => Promise<PersonalSplashRole | null>;
  loadPhoto?: () => Promise<string | null>;
  loadLogo?: () => Promise<string | null>;
}
type SplashPhase = 'checking' | 'logo' | 'photo' | 'done';
const OWNER_PHOTO_MS = 1000;
const MAXIMUM_PREPARATION_MS = 8000;

/** Default/Jiwu show only while loading; owner gets one fixed second of photo after readiness. */
export function PersonalSplash({ children, resolveRole = getPersonalSplashRole, loadPhoto = loadPersonalSplashPhoto, loadLogo = loadStartupLogoSource }: PersonalSplashProps) {
  const fetching = useIsFetching();
  const [phase, setPhase] = useState<SplashPhase>('checking');
  const [role, setRole] = useState<PersonalSplashRole | null>(null);
  const [identityResolved, setIdentityResolved] = useState(false);
  const [initialReady, setInitialReady] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [photoFading, setPhotoFading] = useState(false);
  const phaseRef = useRef<SplashPhase>('checking');
  const roleRef = useRef<PersonalSplashRole | null>(null);
  const closed = useRef(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [logoOffset, setLogoOffset] = useState(0);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  useLayoutEffect(() => phase !== 'done' ? acquireStartupTheme() : undefined, [phase]);
  useEffect(watchPersonalStartupImages, []);
  useEffect(() => {
    if (initialReady || fetching > 0) return;
    // Let cascaded initial queries begin, then latch readiness; later refetches cannot replay startup.
    const timer = window.setTimeout(() => setInitialReady(true), 120);
    return () => window.clearTimeout(timer);
  }, [initialReady, fetching]);

  useEffect(() => {
    let active = true;
    let currentUserId: string | null | undefined;
    function closeImmediately() {
      closed.current = true;
      setPhoto(null);
      phaseRef.current = 'done';
      setPhase('done');
    }
    const deadline = window.setTimeout(() => {
      if (!active || closed.current) return;
      // A photo already entered after readiness keeps its one-second duration.
      if (roleRef.current === 'owner' && phaseRef.current === 'photo') return;
      closeImmediately();
    }, MAXIMUM_PREPARATION_MS);
    const unsubscribe = subscribeCurrentUserId(userId => {
      if (!active) return;
      if (currentUserId === undefined) { currentUserId = userId; return; }
      if (userId !== currentUserId) { window.clearTimeout(deadline); closeImmediately(); }
    });
    void getCurrentUserId().then(async userId => {
      if (!active || closed.current) return;
      if (currentUserId !== undefined && currentUserId !== userId) { closeImmediately(); return; }
      currentUserId = userId;
      const selectedRole = await resolveRole(userId);
      if (!active || closed.current) return;
      roleRef.current = selectedRole;
      setRole(selectedRole);
      setIdentityResolved(true);
      if (selectedRole) {
        void loadPhoto().then(source => {
          if (!active || closed.current) return;
          if (!source) { setPhotoFailed(true); return; }
          setPhoto(source);
        }).catch(() => { if (active && !closed.current) setPhotoFailed(true); });
      }
      if (selectedRole !== 'jiwu') {
        const source = await loadLogo().catch(() => null);
        if (active && !closed.current) setLogo(source);
      }
    }).catch(() => { if (active && !closed.current) closeImmediately(); });
    return () => { active = false; unsubscribe(); window.clearTimeout(deadline); };
  }, [resolveRole, loadPhoto, loadLogo]);

  useEffect(() => {
    if (closed.current || !identityResolved) return;
    function enter(next: SplashPhase) {
      if (phaseRef.current === next) return;
      phaseRef.current = next;
      setPhase(next);
    }
    if (initialReady) {
      if (role === 'owner' && photo) enter('photo');
      else if (role !== 'owner' || photoFailed) {
        closed.current = true;
        enter('done');
      }
      return;
    }
    if (role === 'jiwu') {
      if (photo) enter('photo');
    } else if (logo) enter('logo');
  }, [identityResolved, initialReady, role, photo, photoFailed, logo]);

  useLayoutEffect(() => {
    if (phase !== 'logo') return;
    const measure = () => {
      if (overlayRef.current) setLogoOffset(measureStartupLogoOffset(overlayRef.current));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'photo' || role !== 'owner') return;
    const fade = reducedMotion ? undefined : window.setTimeout(() => setPhotoFading(true), OWNER_PHOTO_MS - 150);
    const finish = window.setTimeout(() => {
      closed.current = true;
      phaseRef.current = 'done';
      setPhase('done');
    }, OWNER_PHOTO_MS);
    return () => { window.clearTimeout(fade); window.clearTimeout(finish); };
  }, [phase, role, reducedMotion]);

  return <>
    <div aria-hidden={phase !== 'done'} style={{ visibility: phase === 'done' ? 'visible' : 'hidden' }}>{children}</div>
    {phase !== 'done' && <div ref={overlayRef} role="status" aria-label="앱 준비 중" className="fixed inset-0 z-[100] flex items-center justify-center"
      style={{ backgroundColor: 'var(--surface-startup-photo)', opacity: photoFading ? 0 : 1, transition: reducedMotion ? 'none' : 'opacity 150ms ease-out' }}>
      {phase === 'photo' && photo ? <div key="photo" className="flex w-4/5 max-w-xs flex-col items-center gap-5 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
        <img src={photo} alt="" draggable={false} className="w-full rounded-card object-contain shadow-card" style={{ maxHeight: '65dvh' }} />
        <p className="text-center text-section font-medium tracking-wide text-text-primary">지우 화이팅</p>
      </div> : phase === 'logo' && logo && <div key="logo" className="flex w-4/5 max-w-xs justify-center animate-in fade-in-0 duration-200 motion-reduce:animate-none">
        <svg role="img" aria-label="언제와 로고" className="w-full"
          viewBox={`${STARTUP_LOGO_CONTENT.x} ${STARTUP_LOGO_CONTENT.y} ${STARTUP_LOGO_CONTENT.width} ${STARTUP_LOGO_CONTENT.height}`}
          preserveAspectRatio="xMidYMid meet"
          style={{ height: 'auto', maxHeight: '50dvh', aspectRatio: `${STARTUP_LOGO_CONTENT.width} / ${STARTUP_LOGO_CONTENT.height}`, overflow: 'hidden', transform: `translateY(${logoOffset}px)` }}>
          <image href={logo} width={STARTUP_LOGO_IMAGE.width} height={STARTUP_LOGO_IMAGE.height} />
        </svg>
      </div>}
    </div>}
  </>;
}
