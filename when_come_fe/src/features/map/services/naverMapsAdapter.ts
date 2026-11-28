import { getSubwayColor, normalizeSubwayLineName } from '@/utils/transitColors';
import { isMapCoordinates, stopKey } from '../types/map';
import type { MapCoordinates, MappableStop, StopSummary } from '../types/map';
import type { NaverMapsSdk } from './naverMapsTypes';

export interface StopMapView {
  setStops: (stops: readonly MappableStop[], onSelect: (keys: string[]) => void) => void;
  setSelectedKey: (key: string | null) => void;
  fitStops: (stops: readonly MappableStop[]) => void;
  resize: () => void;
  destroy: () => void;
}
export interface StopMapAdapter {
  create: (container: HTMLElement, center: MapCoordinates, itemLabel?: '정류장' | '장소') => StopMapView;
}

export const MAP_NUMBER_BADGE = 'inline-flex size-7 shrink-0 items-center justify-center rounded-pill border-2 border-surface-card bg-text-primary text-button text-white shadow-card';

export function mapNumberColors(stop: StopSummary, itemLabel: '정류장' | '장소') {
  if (itemLabel !== '정류장' || stop.type !== 'subway') return undefined;
  const line = getSubwayColor(normalizeSubwayLineName(stop.laneName ?? ''));
  return { backgroundColor: line.bgColor, borderColor: line.color, color: 'var(--text-primary)' };
}

function markerContent(stop: MappableStop, itemLabel: '정류장' | '장소', selected: boolean, number: number): HTMLElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'relative flex size-11 items-center justify-center rounded-pill bg-transparent p-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring-focus';
  const name = `${stop.name}${stop.laneName ? ` · ${stop.laneName}` : ''}`;
  element.setAttribute('aria-label', `${number}. ${name}`);
  element.setAttribute('aria-pressed', String(selected));
  const badge = document.createElement('span');
  badge.className = selected
    ? 'flex size-8 shrink-0 items-center justify-center rounded-pill border-2 border-primary bg-primary text-button text-primary-foreground shadow-card'
    : MAP_NUMBER_BADGE;
  if (!selected) Object.assign(badge.style, mapNumberColors(stop, itemLabel));
  badge.textContent = String(number);
  element.append(badge);
  if (selected) {
    const label = document.createElement('span');
    label.className = 'pointer-events-none absolute bottom-full left-1/2 mb-1 max-w-40 -translate-x-1/2 truncate rounded-control bg-primary px-2 py-1 text-caption text-primary-foreground shadow-card';
    label.textContent = `선택 · ${name}`;
    element.append(label);
  }
  return element;
}

function trySdkCleanup(cleanup: () => void) {
  try { cleanup(); } catch {
    // Authentication can invalidate the SDK before its instances are detached.
  }
}

export function createNaverMapsAdapter(sdk: NaverMapsSdk): StopMapAdapter {
  return {
    create(container, center, itemLabel = '정류장') {
      if (!isMapCoordinates(center)) throw new Error('Invalid map coordinates');
      const map = new sdk.Map(container, { center: new sdk.LatLng(center.lat, center.lng), zoom: 16 });
      let selectedKey: string | null = null;
      let destroyed = false;
      interface MapMarker {
        stop: MappableStop;
        number: number;
        marker: InstanceType<NaverMapsSdk['Marker']>;
        listener?: unknown;
      }
      let markers: MapMarker[] = [];
      function clearMarkers() {
        const previousMarkers = markers;
        markers = [];
        previousMarkers.forEach(({ marker, listener }) => {
          if (listener != null) trySdkCleanup(() => sdk.Event.removeListener(listener));
          trySdkCleanup(() => sdk.Event.clearInstanceListeners(marker));
          trySdkCleanup(() => marker.setMap(null));
        });
      }
      return {
        setStops(stops, onSelect) {
          if (destroyed) return;
          clearMarkers();
          const currentMarkers = markers;
          const validStops = stops.filter(isMapCoordinates);
          try {
            validStops.forEach((stop, index) => {
              const marker = new sdk.Marker({
                position: new sdk.LatLng(stop.lat, stop.lng), map,
                icon: { content: markerContent(stop, itemLabel, stopKey(stop) === selectedKey, index + 1) }, title: stop.name,
              });
              const entry: MapMarker = { stop, marker, number: index + 1 };
              currentMarkers.push(entry);
              entry.listener = sdk.Event.addListener(marker, 'click', () => {
                if (destroyed || markers !== currentMarkers) return;
                onSelect(validStops.filter(other => other.lat === stop.lat && other.lng === stop.lng).map(stopKey));
              });
            });
          } catch (error) {
            clearMarkers();
            throw error;
          }
        },
        setSelectedKey(key) {
          if (destroyed) return;
          const changed = key !== selectedKey;
          selectedKey = key;
          markers.forEach(({ stop, marker, number }) => {
            const selected = stopKey(stop) === key;
            marker.setIcon({ content: markerContent(stop, itemLabel, selected, number) });
            marker.setZIndex(selected ? 10 : 0);
            if (selected && changed) map.setCenter(new sdk.LatLng(stop.lat, stop.lng));
          });
        },
        fitStops(stops) {
          if (destroyed || stops.length === 0) return;
          const positions = stops.filter(isMapCoordinates).map(stop => new sdk.LatLng(stop.lat, stop.lng));
          if (positions.length > 0) {
            map.fitBounds(positions, { maxZoom: 16, top: 48, right: 48, bottom: 48, left: 48 });
          }
        },
        resize() { if (!destroyed) map.autoResize(); },
        destroy() {
          if (destroyed) return;
          destroyed = true;
          clearMarkers();
          trySdkCleanup(() => sdk.Event.clearInstanceListeners(map));
          trySdkCleanup(() => map.destroy());
        },
      };
    },
  };
}
