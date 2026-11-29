# 테스트 화면을 켜둔 경우의 도착정보 API 호출 수명

> 카테고리: problems
> 날짜: 2026-11-29
> 관련 기능: Home / Favorites 도착정보

## 상황/배경

테스트 후 화면을 열어두면 외부 교통 API 한도를 계속 소비하는지 점검했다. 사용자에게 보이는 초 단위 숫자 변화와 네트워크 새로고침을 구분해야 한다.

## 조사 결과

- Home/Favorites의 1초 interval은 이미 받은 도착정보의 경과 시간을 계산하는 로컬 리렌더다. 이 interval에서 `fetchArrival`을 호출하지 않는다.
- 도착정보 query는 `staleTime: Infinity`이며 `refetchInterval`이 없다. 열린 화면을 그대로 두는 것만으로 공급자 요청을 반복하지 않는다.
- 요청 시점은 해당 정류장 query의 최초 조회, 수동 새로고침, 숨김→표시 복귀다. 각 탭의 QueryClient는 별개이므로 여러 탭을 각각 열거나 복귀하면 각각 요청할 수 있다. 탭 간 결과 공유·리더 선출은 도입하지 않았다.
- 자동 길찾기는 SetupRoute의 검색 버튼 동작에서 호출하며, 시간 기반 반복 호출이 없다.
- 별도의 5분 version.txt 확인은 배포 파일 조회이며 외부 교통 API 호출이 아니다.

## 보완

기존에는 숨겨진 탭에서 처음 마운트된 정류장도 요청할 수 있었고 전역 retry=1을 상속했다. Home/Favorites 도착 query에 실제 페이지 표시 여부를 enabled 조건으로 추가하고 자동 retry를 끈다. 실패 후 사용자의 수동 새로고침은 유지한다.

`usePageVisibility`는 pagehide에서 숨김으로 전환하고, pageshow의 persisted 여부만으로 숨겨진 탭을 표시 상태로 취급하지 않는다. 복귀 시 이미 실행 중인 최초 요청은 TanStack Query의 동일 키 요청 병합으로 한 번만 실행된다.

보이던 화면을 숨기는 순간 이미 서버에 전달된 요청은 완료될 수 있다. 이 변경은 서버가 이미 시작한 공급자 요청의 취소나 사용량 환불을 보장하지 않는다. 화면 복귀와 신규 query의 조회는 정상 사용으로 계속 허용하며 임의의 비활성 시간 제한은 추가하지 않았다.

## 검증

- MSW와 실제 Home/Favorites 컴포넌트로 각각 30분 경과 시 추가 요청 0건, unmount 후 추가 요청 0건 검증.
- 숨김 마운트 시 도착 요청 0건, 표시 시 1건, 다시 숨김→표시 시 추가 1건 검증.
- 공급자 502 오류 후 30초 경과해도 자동 재시도 0건 검증.
- pagehide 및 숨겨진 bfcache pageshow 상태 전이 검증.
- `npm run test -- src/lib/__tests__/arrivalLifecycle.test.tsx`: 7개 통과. 실제 외부 API는 호출하지 않았다.
- `npm run typecheck`: 통과. UI 레이아웃 변경 없음. 실제 iOS/Android 기기에서의 OS 수명주기 검증은 별도다.

## 참고

- `when_come_fe/src/lib/__tests__/arrivalLifecycle.test.tsx`
- `when_come_fe/src/lib/usePageVisibility.ts`
- `when_come_fe/src/features/home/pages/Home.tsx`
- `when_come_fe/src/features/favorites/pages/Favorites.tsx`
