import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { getSubwayStationDirections } from '@/lib/api';
import { getErrorMessage } from '@/lib/errorToast';
import { getSubwayColor, normalizeSubwayLineName } from '@/utils/transitColors';
import type { ApiStop, SubwayStationDirectionsResponse } from '@/types/api';

export interface SubwayPickerDirection {
  updn: 'up' | 'down' | null;
  nextStop: string | null;
}

interface SubwayDirectionPickerProps {
  stop: ApiStop;
  onComplete: (stop: ApiStop, direction: SubwayPickerDirection) => void;
  onBack: () => void;
}

export function SubwayDirectionPicker({ stop, onComplete, onBack }: SubwayDirectionPickerProps) {
  const [response, setResponse] = useState<SubwayStationDirectionsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setResponse(null);
    void getSubwayStationDirections(stop.id).then(result => {
      if (active) setResponse(result);
    }).catch(reason => {
      if (active) setError(getErrorMessage(reason, '방향을 불러오지 못했어요.'));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [stop.id, attempt]);

  const selectedStop = {
    ...stop,
    laneName: response?.lineName ?? stop.laneName,
    subwayCode: response?.subwayCode ?? stop.subwayCode,
  };
  const lineName = normalizeSubwayLineName(selectedStop.laneName ?? '');
  const color = getSubwayColor(lineName);

  return <section aria-label="지하철 방향 선택" className="space-y-3">
    <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-button text-text-secondary">
      <ArrowLeft aria-hidden="true" className="size-4" />다른 역 선택
    </button>
    <div className="space-y-2">
      <h3 className="text-card-title">{stop.name}</h3>
      {lineName && <span className="inline-flex rounded-chip px-2 py-1 text-label" style={{ color: color.textColor, backgroundColor: color.bgColor }}>{lineName}</span>}
      <p className="text-body text-text-secondary">어느 방향으로 타시나요?</p>
    </div>
    {loading && <p role="status" className="flex items-center gap-2 text-body text-text-secondary"><Loader2 aria-hidden="true" className="size-4 animate-spin" />방향을 불러오는 중이에요.</p>}
    {error && <p role="alert" className="text-body text-text-danger">{error}</p>}
    {!loading && response?.directions.length === 0 && <p role="status" className="text-body text-text-secondary">이 역의 방향 정보를 찾지 못했어요.</p>}
    {!loading && (error || response?.directions.length === 0) && <button type="button" onClick={() => setAttempt(value => value + 1)} className="min-h-11 rounded-control border border-border-default px-3 text-button text-text-primary">방향 다시 조회</button>}
    {response?.directions.map(direction => <button key={`${direction.updn}:${direction.nextStop}`} type="button" onClick={() => onComplete(selectedStop, direction)}
      className="min-h-12 w-full rounded-control border border-border-default bg-surface-card p-3 text-left text-button text-text-primary hover:bg-surface-muted">
      {direction.nextStop} 방면
    </button>)}
    <button type="button" onClick={() => onComplete(selectedStop, { updn: null, nextStop: null })} className="min-h-11 w-full rounded-control px-3 text-button text-text-secondary hover:bg-surface-muted">양방향으로 보기</button>
  </section>;
}
