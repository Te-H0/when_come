import { useEffect, useRef, useState } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { getCurrentUserId, subscribeCurrentUserId } from '@/lib/supabase';
import { loadPersonalSplashPhoto } from '../services/personalSplash';
import { watchPersonalStartupImages } from '../services/iosStartupImages';
import type { ReactNode } from 'react';

interface PersonalSplashProps {
  children: ReactNode;
  loadPhoto?: () => Promise<string | null>;
}

/** Runs once per app mount while the app underneath starts fetching normally. */
export function PersonalSplash({ children, loadPhoto = loadPersonalSplashPhoto }: PersonalSplashProps) {
  const fetching = useIsFetching();
  const [phase, setPhase] = useState<'checking' | 'entering' | 'visible' | 'leaving' | 'done'>('checking');
  const [photo, setPhoto] = useState<string | null>(null);
  const shownAt = useRef(0);
  const closed = useRef(false);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  useEffect(watchPersonalStartupImages, []);

  useEffect(() => {
    let active = true;
    let currentUserId: string | null | undefined;
    const deadline = window.setTimeout(() => {
      closed.current = true;
      setPhase(current => current === 'visible' || current === 'entering' ? 'leaving' : 'done');
    }, 8000);
    function hideForAccountChange() {
      closed.current = true;
      window.clearTimeout(deadline);
      setPhoto(null);
      setPhase('done');
    }
    const unsubscribe = subscribeCurrentUserId(userId => {
      if (!active) return;
      if (currentUserId === undefined) { currentUserId = userId; return; }
      if (userId !== currentUserId) hideForAccountChange();
    });
    void getCurrentUserId().then(async userId => {
      if (!active || closed.current) return;
      if (currentUserId !== undefined && currentUserId !== userId) {
        hideForAccountChange();
        return;
      }
      currentUserId = userId;
      const source = await loadPhoto();
      if (!active || closed.current) return;
      if (!source) { closed.current = true; setPhase('done'); return; }
      setPhoto(source);
      shownAt.current = Date.now();
      setPhase('entering');
    }).catch(() => {
      if (active && !closed.current) { closed.current = true; setPhase('done'); }
    });
    return () => { active = false; unsubscribe(); window.clearTimeout(deadline); };
  }, [loadPhoto]);

  useEffect(() => {
    if (phase !== 'entering') return;
    const frame = requestAnimationFrame(() => { if (!closed.current) setPhase('visible'); });
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'visible' || fetching > 0) return;
    // Allow cascaded route/arrival queries to start before deciding the initial load is idle.
    const remaining = Math.max(0, 700 - (Date.now() - shownAt.current));
    const timer = window.setTimeout(() => { closed.current = true; setPhase('leaving'); }, remaining + 120);
    return () => window.clearTimeout(timer);
  }, [phase, fetching]);

  useEffect(() => {
    if (phase !== 'leaving') return;
    const timer = window.setTimeout(() => setPhase('done'), reducedMotion ? 0 : 300);
    return () => window.clearTimeout(timer);
  }, [phase, reducedMotion]);

  return <>
    <div aria-hidden={phase !== 'done'} style={{ visibility: phase === 'checking' ? 'hidden' : 'visible' }}>{children}</div>
    {phase !== 'done' && <div role="status" aria-label="앱 준비 중" className="fixed inset-0 z-[100] flex items-center justify-center bg-surface-page"
      style={{ backgroundColor: photo ? 'var(--surface-startup-photo)' : undefined, opacity: phase === 'leaving' ? 0 : 1, transition: reducedMotion ? 'none' : 'opacity 300ms ease-out' }}>
      {photo && <div className="flex w-4/5 max-w-xs flex-col items-center gap-5"
        style={{ opacity: phase === 'entering' ? 0 : 1, transition: reducedMotion ? 'none' : 'opacity 250ms ease-out' }}>
        <img src={photo} alt="" draggable={false} className="w-full rounded-card object-contain shadow-card" style={{ maxHeight: '65dvh' }} />
        <p className="text-center text-section font-medium tracking-wide text-text-primary">지우 화이팅</p>
      </div>}
    </div>}
  </>;
}
