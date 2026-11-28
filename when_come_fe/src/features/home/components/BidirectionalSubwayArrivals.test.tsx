import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { getMatchedSubwayItems } from '@/lib/arrival';
import { getSubwayColor } from '@/utils/transitColors';
import type { TransitStop } from '@/lib/mockData';
import type { ArrivalData } from '@/lib/arrival';
import { BidirectionalSubwayArrivals } from './BidirectionalSubwayArrivals';

const stop: TransitStop = { id: '101', name: '개봉', displayName: '개봉', type: 'subway', lines: ['수도권 1호선'], arrivalTimes: [], stopRoutes: [{ odsayRouteId: '101', routeName: '수도권 1호선', subwayCode: '1001' }] };
const arrival: ArrivalData = { type: 'subway', items: [
  { lineName: '1001', direction: '소요산행', headsign: '소요산', arrmsg1: '3분 후', arrmsg2: '8분 후', updnLine: '상행' },
  { lineName: '1001', direction: '인천행', headsign: '인천', arrmsg1: '4분 후', arrmsg2: '9분 후', updnLine: '하행' },
] };

it('방향 미지정 경로는 상행과 하행을 같은 첫차·다음차로 섞지 않는다', () => {
  render(<BidirectionalSubwayArrivals stop={stop} line="수도권 1호선" arrival={arrival} isLoading={false} elapsedSec={0} />);
  const up = screen.getByRole('region', { name: '1호선 상행' });
  const down = screen.getByRole('region', { name: '1호선 하행' });
  expect(within(up).getByText('소요산행')).toBeInTheDocument();
  expect(within(up).queryByText('인천행')).not.toBeInTheDocument();
  expect(within(down).getByText('인천행')).toBeInTheDocument();
});

it('상하행을 직접 고르면 매칭 열차가 없어도 반대 방향으로 바꾸지 않는다', () => {
  const onlyDown: ArrivalData = { type: 'subway', items: arrival.items.filter(item => item.updnLine === '하행') };
  expect(getMatchedSubwayItems({ ...stop, directionUpdn: 'up' }, '수도권 1호선', onlyDown)).toEqual([]);
  expect(getMatchedSubwayItems(stop, '수도권 1호선', onlyDown)).toHaveLength(1);
  expect(getMatchedSubwayItems({ ...stop, directionUpdn: 'up', directionHeadsign: '다른 종착역' }, '수도권 1호선', arrival)[0]?.updnLine).toBe('상행');
});

it('수도권 접두사가 붙은 기존 저장 호선도 같은 노선색을 사용한다', () => {
  expect(getSubwayColor('수도권 1호선')).toEqual(getSubwayColor('1호선'));
  expect(getSubwayColor('수도권 2호선')).toEqual(getSubwayColor('2호선'));
});
