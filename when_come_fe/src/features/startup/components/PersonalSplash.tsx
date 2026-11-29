import { useEffect, useRef, useState } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { getCurrentUserId, subscribeCurrentUserId } from '@/lib/supabase';
import { getPersonalSplashRole, loadPersonalSplashPhoto, loadStartupLogoSource } from '../services/personalSplash';
import { watchPersonalStartupImages } from '../services/iosStartupImages';
import { STARTUP_LOGO_CORNER_FRACTION } from '../services/startupBrand';
import type { ReactNode } from 'react';
import type { PersonalSplashRole } from '../services/personalSplashTarget';

interface PersonalSplashProps {
  children: ReactNode;
  resolveRole?: (userId: string | null) => Promise<PersonalSplashRole | null>;
  loadPhoto?: () => Promise<string | null>;
  loadLogo?: () => Promise<string | null>;
}
type SplashPhase = 'checking' | 'logo' | 'photo' | 'leaving' | 'done';
const MINIMUM_PHASE_MS = 1000;
const MAXIMUM_PREPARATION_MS = 8000;

/** Identity is verified before personalizing; initial app queries run behind the splash. */
export function PersonalSplash({ children, resolveRole = getPersonalSplashRole, loadPhoto = loadPersonalSplashPhoto, loadLogo = loadStartupLogoSource }: PersonalSplashProps) {
  const fetching = useIsFetching();
  const [phase, setPhase] = useState<SplashPhase>('checking');
  const [role, setRole] = useState<PersonalSplashRole | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [deadlineReached, setDeadlineReached] = useState(false);
  const phaseRef = useRef<SplashPhase>('checking');
  const contentRef = useRef<'logo' | 'photo' | null>(null);
  const shownAt = useRef(0);
  const closed = useRef(false);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  useEffect(watchPersonalStartupImages, []);
  useEffect(() => {
    let active = true;
    let currentUserId: string | null | undefined;
    function startPhase(next: SplashPhase) {
      if (!active || closed.current) return;
      phaseRef.current = next;
      if (next === 'logo' || next === 'photo') contentRef.current = next;
      shownAt.current = Date.now();
      setPhase(next);
    }
    function closeImmediately() {
      closed.current = true;
      setPhoto(null);
      phaseRef.current = 'done';
      setPhase('done');
    }
    const deadline = window.setTimeout(() => {
      if (!active || closed.current) return;
      if (phaseRef.current === 'checking') closeImmediately();
      else setDeadlineReached(true);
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
      setRole(selectedRole);
      // Owner photo loading overlaps its logo phase. Jiwu never loads or displays a logo.
      if (selectedRole) {
        void loadPhoto().then(source => {
          if (!active || closed.current) return;
          if (!source) { setPhotoFailed(true); if (selectedRole === 'jiwu') closeImmediately(); return; }
          setPhoto(source);
          if (selectedRole === 'jiwu') startPhase('photo');
        }).catch(() => {
          if (!active || closed.current) return;
          setPhotoFailed(true);
          if (selectedRole === 'jiwu') closeImmediately();
        });
      }
      if (selectedRole !== 'jiwu') {
        const source = await loadLogo().catch(() => null);
        if (!active || closed.current) return;
        setLogo(source);
        startPhase('logo');
      }
    }).catch(() => { if (active && !closed.current) closeImmediately(); });
    return () => { active = false; unsubscribe(); window.clearTimeout(deadline); };
  }, [resolveRole, loadPhoto, loadLogo]);

  useEffect(() => {
    if (phase !== 'logo' && phase !== 'photo') return;
    const remaining = Math.max(0, MINIMUM_PHASE_MS - (Date.now() - shownAt.current));
    if (phase === 'logo' && role === 'owner' && photo && !deadlineReached) {
      const timer = window.setTimeout(() => {
        if (closed.current) return;
        shownAt.current = Date.now();
        phaseRef.current = 'photo';
        contentRef.current = 'photo';
        setPhase('photo');
      }, remaining);
      return () => window.clearTimeout(timer);
    }
    if (phase === 'logo' && role === 'owner' && !photoFailed && !deadlineReached) return;
    if (fetching > 0 && !deadlineReached) return;
    const timer = window.setTimeout(() => {
      closed.current = true;
      phaseRef.current = 'leaving';
      setPhase('leaving');
    }, remaining + (deadlineReached ? 0 : 120));
    return () => window.clearTimeout(timer);
  }, [phase, role, photo, photoFailed, fetching, deadlineReached]);

  useEffect(() => {
    if (phase !== 'leaving') return;
    const timer = window.setTimeout(() => { phaseRef.current = 'done'; setPhase('done'); }, reducedMotion ? 0 : 300);
    return () => window.clearTimeout(timer);
  }, [phase, reducedMotion]);

  const showPhoto = photo !== null && contentRef.current === 'photo';
  return <>
    <div aria-hidden={phase !== 'done'} style={{ visibility: phase === 'checking' ? 'hidden' : 'visible' }}>{children}</div>
    {phase !== 'done' && <div role="status" aria-label="앱 준비 중" className="fixed inset-0 z-[100] flex items-center justify-center"
      style={{ backgroundColor: 'var(--surface-startup-photo)', opacity: phase === 'leaving' ? 0 : 1, transition: reducedMotion ? 'none' : 'opacity 300ms ease-out' }}>
      {showPhoto ? <div key="photo" className="flex w-4/5 max-w-xs flex-col items-center gap-5 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
        <img src={photo ?? undefined} alt="" draggable={false} className="w-full rounded-card object-contain shadow-card" style={{ maxHeight: '65dvh' }} />
        <p className="text-center text-section font-medium tracking-wide text-text-primary">지우 화이팅</p>
      </div> : phase !== 'checking' && <div key="logo" className="flex w-4/5 max-w-xs justify-center animate-in fade-in-0 duration-200 motion-reduce:animate-none">
        {logo ? <img src={logo} alt="언제와 로고" draggable={false} className="max-w-full object-contain" style={{ width: 'min(100%, 50dvh)', borderRadius: `${STARTUP_LOGO_CORNER_FRACTION * 100}%` }} /> : <p className="text-center text-page-title font-semibold text-text-primary">언제와</p>}
      </div>}
    </div>}
  </>;
}
