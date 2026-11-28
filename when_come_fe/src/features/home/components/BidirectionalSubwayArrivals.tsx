import { Loader2, TrainFront } from 'lucide-react';
import { applyCountdownToArrmsg, formatTrainTypeShort, getMatchedSubwayItems, groupSubwayItemsByDirection } from '@/lib/arrival';
import { getSubwayColor, normalizeSubwayLineName } from '@/utils/transitColors';
import type { ArrivalData } from '@/lib/arrival';
import type { TransitStop } from '@/lib/mockData';

interface BidirectionalSubwayArrivalsProps {
  stop: TransitStop;
  line: string;
  arrival: ArrivalData;
  isLoading: boolean;
  elapsedSec: number;
}

/** Legacy stops without a chosen direction keep both sides visible as separate groups. */
export function BidirectionalSubwayArrivals({ stop, line, arrival, isLoading, elapsedSec }: BidirectionalSubwayArrivalsProps) {
  const groups = groupSubwayItemsByDirection(getMatchedSubwayItems(stop, line, arrival));
  const colors = getSubwayColor(line);
  const directions = [
    { key: 'up', label: groups.up[0]?.updnLine ?? '상행·내선', items: groups.up },
    { key: 'down', label: groups.down[0]?.updnLine ?? '하행·외선', items: groups.down },
    ...(groups.other.length ? [{ key: 'other', label: '방향 정보 미확인', items: groups.other }] : []),
  ];

  return <div className="space-y-3 px-4 py-3">
    <div className="flex items-center gap-2">
      <TrainFront aria-hidden="true" className="size-5 shrink-0" style={{ color: colors.color }} />
      <span className="text-body font-semibold text-text-primary">{normalizeSubwayLineName(line)}</span>
      <span className="text-caption text-text-secondary">양방향</span>
    </div>
    {isLoading ? <p role="status" className="flex items-center gap-2 text-label text-text-tertiary"><Loader2 aria-hidden="true" className="size-4 animate-spin" />조회 중...</p> : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {directions.map(direction => <section key={direction.key} aria-label={`${normalizeSubwayLineName(line)} ${direction.label}`} className="min-w-0 space-y-1.5">
        <h4 className="text-label text-text-secondary">{direction.label}</h4>
        {direction.items.length === 0 ? <p className="text-caption text-arrival-empty">도착 정보 없음</p> : direction.items.slice(0, 2).map((item, index) => {
          const trainType = formatTrainTypeShort(item.trainType);
          const message = item.displayMsg ?? applyCountdownToArrmsg(item.arrmsg1, elapsedSec, 'subway');
          return <div key={`${item.direction}:${index}`} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <span className="min-w-0 break-words text-caption text-text-secondary">{trainType && `(${trainType}) `}{item.headsign ? `${item.headsign}행` : item.direction}</span>
            <span className={`tabular-nums ${index === 0 ? 'text-body font-semibold text-arrival-normal' : 'text-caption text-arrival-muted'}`}>{message}</span>
          </div>;
        })}
      </section>)}
    </div>}
  </div>;
}
