import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BusFront, ChevronRight, TrainFront } from 'lucide-react';
import { getSubwayColor, normalizeSubwayLineName } from '@/utils/transitColors';
import { createNaverMapsAdapter, MAP_NUMBER_BADGE, mapNumberColors } from '../services/naverMapsAdapter';
import { getMapsLoaderAttempt, getMapsLoaderErrorReason, getMapsLoaderState, loadNaverMaps, MapsLoadError, retryNaverMaps, subscribeMapsLoader } from '../services/naverMapsLoader';
import { isMappableStop, stopKey } from '../types/map';
import type { StopMapAdapter, StopMapView } from '../services/naverMapsAdapter';
import type { MapsLoadErrorReason } from '../services/naverMapsLoader';
import type { MapCoordinates, StopSummary } from '../types/map';

const DEFAULT_CENTER: MapCoordinates = { lat: 37.5666, lng: 126.9784 };
type MapFailure = MapsLoadErrorReason | 'adapter';

interface MapResultDetailsProps {
  stop: StopSummary;
  itemLabel: '정류장' | '장소';
}

export function MapResultDetails({ stop, itemLabel }: MapResultDetailsProps) {
  const laneName = normalizeSubwayLineName(stop.laneName ?? '');
  const line = getSubwayColor(laneName);
  const direction = [stop.directionLabel, !isMappableStop(stop) && '위치 정보 없음'].filter(Boolean).join(' · ');
  if (itemLabel === '장소' && !direction) return null;

  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 break-words text-label">
      {itemLabel === '정류장' && (stop.type === 'subway' ? (
        <span className="inline-flex items-center gap-1 rounded-chip border-l-2 px-1.5 py-0.5 text-text-primary"
          style={{ backgroundColor: line.bgColor, borderLeftColor: line.color }}>
          <TrainFront aria-hidden="true" className="size-3.5 shrink-0" />
          {laneName || '지하철'}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1">
          <BusFront aria-hidden="true" className="size-3.5 shrink-0" />
          버스 · {stop.arsId || '정류장 번호 없음'}
        </span>
      ))}
      {direction && <span>{direction}</span>}
    </span>
  );
}

interface StopMapProps {
  stops: readonly StopSummary[];
  selectedStopKey: string | null;
  onSelect: (key: string) => void;
  enabled?: boolean;
  showList?: boolean;
  itemLabel?: '정류장' | '장소';
  listLabel?: string;
  expanded?: boolean;
  initialCenter?: MapCoordinates;
  /** Change for a new discovery request; omitted uses identity/coordinate content. */
  resultsKey?: string;
  /** Injectable SDK boundary for isolated QA and lifecycle tests. */
  adapter?: StopMapAdapter;
}

/** Display/selection only. It never fetches stops, requests location or saves a selection. */
export function StopMap({
  stops, selectedStopKey, onSelect,
  enabled = import.meta.env.VITE_ENABLE_STOP_MAP === 'true',
  showList = true, itemLabel = '정류장', listLabel = `지도 ${itemLabel} 목록`, expanded = false,
  initialCenter = DEFAULT_CENTER, resultsKey = undefined, adapter = undefined,
}: StopMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const overlapPanelRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const lastFitRef = useRef<{ view: StopMapView; key: string }>();
  const failViewRef = useRef<(reason?: MapFailure) => void>();
  const firstCenterRef = useRef(initialCenter);
  const [view, setView] = useState<StopMapView | null>(null);
  const [failure, setFailure] = useState<MapFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [overlapKeys, setOverlapKeys] = useState<string[]>([]);
  const loaderAttempt = useSyncExternalStore(subscribeMapsLoader, getMapsLoaderAttempt, () => 0);
  const loaderState = useSyncExternalStore(subscribeMapsLoader, getMapsLoaderState, () => 'idle');
  const validStops = stops.filter(isMappableStop);
  const resultIdentity = resultsKey ?? validStops.map(stop => `${stopKey(stop)}:${stop.lat}:${stop.lng}`).join('|');
  const overlappingStops = validStops.filter(stop => overlapKeys.includes(stopKey(stop)));

  useEffect(() => {
    const panel = overlapPanelRef.current;
    if (!panel) return;
    const frame = requestAnimationFrame(() => {
      panel.scrollIntoView?.({ block: 'center' });
      panel.querySelector('button')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [overlapKeys, overlappingStops.length]);

  useEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container) return;
    let active = true;
    let currentView: StopMapView | undefined;
    let resolvedAdapter: StopMapAdapter | undefined;
    let observer: ResizeObserver | undefined;
    setFailure(null);
    function dispose() {
      if (!active) return;
      active = false;
      observer?.disconnect();
      window.removeEventListener('resize', handleResize);
      const previousView = currentView;
      currentView = undefined;
      lastFitRef.current = undefined;
      try { previousView?.destroy(); } catch {
        // An SDK teardown failure must not escape to the setup page.
      }
      container?.replaceChildren();
    }
    function fail(reason: MapFailure = 'adapter') {
      if (!active) return;
      dispose();
      setView(null);
      setOverlapKeys([]);
      setFailure(reason);
    }
    failViewRef.current = fail;
    function handleResize() {
      if (!active || !container || !resolvedAdapter) return;
      const { width, height } = container.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      try {
        if (!currentView) {
          currentView = resolvedAdapter.create(container, firstCenterRef.current, itemLabel);
          setView(currentView);
        } else currentView.resize();
      } catch {
        fail();
      }
    }
    async function initialize() {
      try {
        const nextAdapter = adapter ?? createNaverMapsAdapter(await loadNaverMaps());
        if (!active || !container) return;
        resolvedAdapter = nextAdapter;
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(handleResize);
          observer.observe(container);
        }
        window.addEventListener('resize', handleResize);
        handleResize();
      } catch (error) {
        fail(error instanceof MapsLoadError ? error.reason : 'adapter');
      }
    }
    void initialize();
    return () => {
      failViewRef.current = undefined;
      dispose();
      setView(null);
    };
  }, [enabled, adapter, attempt, loaderAttempt, itemLabel]);

  useEffect(() => {
    if (!adapter && loaderState === 'error' && enabled) {
      failViewRef.current?.(getMapsLoaderErrorReason() ?? 'sdk');
    }
  }, [adapter, loaderState, enabled]);

  useEffect(() => {
    if (!view) return;
    try {
      view.setStops(stops.filter(isMappableStop), keys => {
        if (keys.length > 1) setOverlapKeys(keys);
        else if (keys[0]) {
          setOverlapKeys([]);
          onSelectRef.current(keys[0]);
        }
      });
    } catch {
      failViewRef.current?.();
    }
  }, [view, stops]);

  useEffect(() => {
    if (!view || !validStops.length) return;
    if (lastFitRef.current?.view === view && lastFitRef.current.key === resultIdentity) return;
    try {
      view.fitStops(validStops);
      lastFitRef.current = { view, key: resultIdentity };
    } catch {
      failViewRef.current?.();
    }
  }, [view, stops, resultIdentity]);

  useEffect(() => {
    if (!view) return;
    try { view.setSelectedKey(selectedStopKey); } catch {
      failViewRef.current?.();
    }
  }, [view, selectedStopKey, stops]);

  function handleRetry() {
    setFailure(null);
    if (!adapter) {
      // Start synchronously so every mounted consumer shares the same attempt.
      void retryNaverMaps().catch(() => undefined);
    }
    setAttempt(value => value + 1);
  }
  function handleSelect(key: string) {
    setOverlapKeys([]);
    onSelect(key);
  }
  const showMarkerNumbers = enabled && view !== null && failure === null;
  const markerNumbers = new Map(validStops.map((stop, index) => [stopKey(stop), index + 1]));

  function renderResult(stop: StopSummary, isOverlapChoice = false) {
    const key = stopKey(stop);
    const selected = key === selectedStopKey;
    const markerNumber = showMarkerNumbers && !isOverlapChoice ? markerNumbers.get(key) : undefined;
    return (
      <li key={key}>
        <button type="button" aria-pressed={selected} onClick={() => handleSelect(key)}
          className="flex min-h-12 w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-muted aria-pressed:bg-surface-info-soft">
          {markerNumber !== undefined && <span className={MAP_NUMBER_BADGE} style={mapNumberColors(stop, itemLabel)}>{markerNumber}</span>}
          <span className="min-w-0 flex-1">
            <span className="block break-words text-card-title">{stop.name}{selected && ' · 선택됨'}</span>
            <MapResultDetails stop={stop} itemLabel={itemLabel} />
            {isOverlapChoice && !stop.laneName && !stop.arsId && !stop.directionLabel && (
              <span className="block text-label">{stop.id}</span>
            )}
          </span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
        </button>
      </li>
    );
  }

  return (
    <section aria-label={`${itemLabel} 지도와 목록`}
      className={expanded ? 'flex h-full flex-col gap-3' : 'overflow-hidden rounded-card border border-border-default bg-surface-card'}>
      {enabled && <div ref={containerRef} hidden={failure !== null} role="region" aria-label={`${itemLabel} 위치 지도`} className={`${expanded ? 'min-h-48 flex-1 rounded-card border border-border-subtle' : 'h-60'} w-full bg-surface-muted`} />}
      {enabled && !failure && !view && <p role="status" className="px-3 py-2 text-body text-text-secondary">지도를 불러오는 중이에요.</p>}
      {enabled && failure && <div role="status" {...(import.meta.env.DEV && { 'data-map-failure': failure })} className="border-b border-border-subtle bg-surface-card p-4">
        <p className="text-body text-text-secondary">지도를 불러오지 못했어요. 목록에서 선택할 수 있어요.</p>
        <button type="button" onClick={handleRetry} className="min-h-12 rounded-control px-4 text-button text-text-primary">지도 다시 시도</button>
      </div>}
      {overlappingStops.length > 1 && <div ref={overlapPanelRef} className="border-y border-border-default bg-surface-card">
        <p role="status" className="bg-surface-input px-3 py-2 text-label">같은 위치의 {itemLabel}</p>
        <ul aria-label={`같은 위치 ${itemLabel}`} className="divide-y divide-border-subtle">
          {overlappingStops.map(stop => renderResult(stop, true))}
        </ul>
      </div>}
      {showList && (
        <>
          {showMarkerNumbers && <p className="border-y border-border-subtle bg-surface-input px-3 py-2 text-label">지도 번호로 찾기</p>}
          <ul aria-label={listLabel} className="divide-y divide-border-subtle">
            {stops.map(stop => renderResult(stop))}
          </ul>
        </>
      )}
    </section>
  );
}
