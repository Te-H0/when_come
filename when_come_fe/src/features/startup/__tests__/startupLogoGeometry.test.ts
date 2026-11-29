import { expect, it } from 'vitest';
import { STARTUP_LOGO_CONTENT, startupLogoBounds } from '../services/startupLogoGeometry';

it('실제 로고 내용 경계로 원본의 투명 여백과 희미한 외곽 노이즈를 제외한다', () => {
  expect(startupLogoBounds(1774, 887)).toEqual({ x: 285, y: 171, width: 1205, height: 595 });
  expect(STARTUP_LOGO_CONTENT.x).toBeGreaterThan(0);
  expect(STARTUP_LOGO_CONTENT.y).toBeGreaterThan(0);
});
it('소스 해상도만 바뀌면 같은 내용 비율을 유지하고 다른 비율의 이미지는 임의로 자르지 않는다', () => {
  expect(startupLogoBounds(3548, 1774)).toEqual({ x: 570, y: 342, width: 2410, height: 1190 });
  expect(startupLogoBounds(747, 1101)).toEqual({ x: 0, y: 0, width: 747, height: 1101 });
});
