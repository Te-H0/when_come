# 시간표 기반 지하철 경로 보완 계약

> 작성일: 2026-11-29
> 상태: 후속 구현·검증 완료, 운영 배포 진행
> 호환성: 기존 POST `/route-search`의 요청·배열 응답에 선택 필드 추가. DB 변경 없음.

## 목적과 호출 범위

일반 대중교통 경로 후보에서 정확히 식별되는 역 출발·도착에 한해 ODsay `subwayPathSchedule`을 1회 추가 조회한다. 임의 역/환승 지점을 고정하지 않는다. 일반 장소·버스 검색은 유지한다. 화면 표시, 정렬, 펼침, 경로 저장은 검색을 재호출하지 않는다.

## 요청

```ts
interface RouteSearchRequest {
  startX: number; startY: number;
  endX: number; endY: number;
  startName?: string;
  endName?: string;
  subwayDeparture?: { day: 1 | 2 | 3; time: string };
}
```

- `time`은 `HHmm` 네 자리, 0000~2359. `day`: 1 평일, 2 토요일, 3 일요일·공휴일 시간표.
- `subwayDeparture` 생략 시 중앙 정책 `REGISTRATION_REFERENCE_DEPARTURE={day:1,time:"0800"}`을 사용한다. 반복 이용할 경로 등록용 대표 평일 오전 시간표이며 현재 출발 길안내가 아니다. 심야·주말에도 같은 기준으로 후보를 보완한다. 현재 FE는 시간 입력을 보내지 않으며 명시적 기존 API 요청만 호환성 목적으로 유지한다.
- 부분 객체, 잘못된 day/time/type, 비유한 좌표와 범위 밖 좌표는 공급자 호출 전에 400. 신규 에러 `ROUTE_SEARCH_INVALID_INPUT`은 BE/FE 카탈로그에 등록한다. 이름 두 개는 함께 제공하며, 빈 문자열·비문자열·지나치게 긴 이름은 검증한다.
- 기존 좌표만 있는 클라이언트 요청은 기존 일반 검색으로 동작한다.

## 역 식별: 추가 역 검색 없이 재사용

1. 현재처럼 좌표로 `searchPubTransPathT`를 1회 호출한다.
2. 입력 이름과 기존 응답의 순수 지하철 후보(`pathType=1`)를 비교한다. 해당 후보의 첫 지하철 구간 `startName/startID`와 마지막 지하철 구간 `endName/endID`를 사용한다.
3. 이름 정규화는 공백 정리, 마지막 `역` 및 명확한 호선 접미사만 제거한다. 예: `개봉역 1호선`↔`개봉`, `뚝섬역 2호선`↔`뚝섬`. 전체 이름의 일치만 허용하고 substring/fuzzy 매칭은 금지한다. `개봉역 맛집`, `개봉역점`, `뚝섬유원지`는 일치하지 않는다. 괄호 별칭은 양쪽에 같은 규칙으로 보존하거나 명시적으로 처리하며 광범위 삭제하지 않는다.
4. 양쪽 이름이 모두 정확히 맞고 양쪽 ID가 유효한 첫 일반 후보를 채택한다. ID는 반드시 공급자 응답에서 가져온다. 선택 이름에 호선이 명시되어 있으면 첫·마지막 구간 호선도 확인하여 다른 호선을 임의 선택하지 않는다.
5. 조건이 성립하지 않으면 시간표 API를 호출하지 않고 일반 결과를 반환한다. 별도 `searchStation` 2회, 모든 후보별 재검색, 선택 안 한 경유역 조회를 추가하지 않는다.
6. `SID/EID`, `MODE=1`, `DAY/TIME`으로 `subwayPathSchedule`을 1회 호출한다. 서버 전체 요청에 bounded timeout을 적용하며 실패 시 일반 결과를 보존한다. 무료 한도를 소진하는 자동 재시도는 하지 않는다.

## 응답

기존 `ApiRouteOption[]`에 아래 선택 필드를 추가한다.

```ts
interface RouteSearchContext {
  day: 1 | 2 | 3;
  time: string; // HHmm, 실제 적용한 내부 검색 기준
  timetableStatus: 'used' | 'unavailable' | 'not_applicable';
  basis?: 'registration_reference' | 'requested';
}
interface RouteOptionAdditions {
  searchContext?: RouteSearchContext;
  schedule?: {
    departureTime: string; // HH:mm:ss, 실제 첫 탑승
    arrivalTime: string;   // HH:mm:ss
  };
}
interface RouteSegmentAdditions {
  isExpress?: boolean;
}
```

- 해당 요청 결과의 모든 항목에 같은 `searchContext`를 넣는다. `used`: 적어도 하나의 유효한 시간표 후보 사용. `unavailable`: 역 식별 후 조회를 시도했으나 실패·미지원·유효 후보 없음. `not_applicable`: 역 식별 조건 미성립 또는 이름 없는 legacy 요청.
- `schedule`은 시간표 API에서 변환한 후보에만 존재한다. 일반 후보가 같은 응답에 포함되어도 시간표·대기시간 반영 경로로 표시하지 않는다.
- `totalMinutes`는 공급자의 `info.totalTime`이며 최초 대기시간을 임의로 더하지 않는다. UI는 경로 등록용 `약 N분`으로 표시하고 실제 열차의 탑승/도착 시각을 보여주지 않는다. API의 schedule 값은 기존 클라이언트 호환과 내부 검증용이며 현재 운행 안내로 해석하지 않는다. 자정 이후 시각 비교는 24시간 순환을 고려한다.
- 시간표 후보 `id`는 기존 숫자 ID와 충돌하지 않는 `schedule-` 접두사를 사용한다. ID는 검색 결과 선택용이며 영구 식별자가 아니다.
- `notificationCode != 0`으로 첫차/막차 대체가 발생한 결과는 이번 범위에서 일반 결과로 fallback한다. 이를 현재 시각에 바로 이용 가능한 경로로 위장하지 않는다.

## 시간표 후보 변환과 중복

- `movingType=1`만 탑승 구간으로 변환한다. `movingType=2` 환승 시간은 전체 시간에 이미 포함되며 별도 탑승 노드로 저장하지 않는다. `movingType=3` 경유도 탑승 노드가 아니다.
- `startID/endID`, `startName/endName`, `wayCode`, `wayName`을 그대로 보존하고, `isExpressLane === 'Y'`를 `isExpress`로 표시한다.
- `laneID`는 `searchPubTransPathT.lane.subwayCode`와 다른 코드 체계다. 기존 매핑 함수에 무조건 전달하지 않는다. 알려진 `laneName`과 서울 실시간 도착정보 공식 정의로 `subwayCode`를 매핑한다. 매핑을 확인하지 못한 호선의 시간표 후보는 제외하고 유효 후보가 없으면 일반 경로로 fallback한다. 확인되지 않은 호선 코드를 추측하지 않는다.
- 시간표 후보 간 중복 키는 순서 있는 `startID/endID/laneName/wayCode/isExpress` 구간 배열이다. 중복이면 더 이른 도착의 후보를 유지하고 동률이면 공급자 순서를 유지한다. 서로 다른 급행/일반 또는 방향 후보는 합치지 않는다.
- 시간표 후보를 일반 후보 앞에 놓는다. 동일한 탑승 구간의 일반 후보와 중복이면 시간표 후보를 유지한다. 나머지 일반 후보의 상대 순서는 유지한다. `시간 짧은 순` 등 기존 사용자 정렬은 그대로 동작한다.
- `transferCount`, `totalTransferCount`는 실제 환승 횟수다. 일반 후보는 탑승 구간 수-1(최소 0), 시간표 후보는 검증된 `info.transferCount`를 사용한다. 기존 `busTransferCount`/`subwayTransferCount`의 provider 탑승 횟수 값은 보존하되, 이를 합산하여 환승으로 표기하지 않는다.
- 시간표의 환승 보행거리는 응답에 없는 값을 0으로 만들지 않고 `totalWalkMeters=null`로 둔다. 운행 거리와 전체 거리도 혼동하지 않는다.

## UI·저장 계약

- 자동 검색에는 요일·시간 입력이나 참고 기준 문구를 노출하지 않는다. 장소를 선택하고 검색 버튼으로만 조회한다. 입력 중이나 페이지가 열린 채로 있다는 이유로 호출하지 않는다.
- 후보에는 예상 소요시간·환승·도보·구간별 급행을 표시한다. 내부 제공자 출처 칩·열차 시각·평일 시간표 참고 문구를 표시하지 않는다.
- `unavailable`이면 `추가 추천 경로를 불러오지 못했어요.`를 표시한다. 기존 후보는 유지하고 부분 실패에 전체 검색 실패 토스트를 띄우지 않는다.
- 출발지·도착지 변경 시 요청 generation을 증가시켜 늦은 이전 응답을 무시한다.
- 저장 시 공급자 원본 `wayCode`는 유지하되, 명시적인 `wayName`의 내선/외선 안내는 서울 도착정보의 up/down 의미로 우선 정규화한다(내선=up, 외선=down). 모든 공급자의 숫자 코드가 순환선에서도 같다고 가정하지 않는다.
- 저장은 기존 노선·정류장 ID·방향 저장 흐름을 사용한다. 검색 당시 출발/도착 시각과 시간표를 도착정보로 영구 저장하지 않는다. 급행 표시는 검색 후보의 조건이며 기존 저장 구조가 급행 전용 도착정보 필터를 지원한다고 주장하지 않는다.
- 동일 API를 수동 등록이나 도착정보 갱신에 연결하지 않는다.

## 오류·안전·테스트

- 일반 검색 자체가 실패하면 기존 route-search 에러 정책을 유지한다. 시간표 보완 실패는 sanitized anomaly 기록 후 일반 결과 반환. 키·URL 쿼리·원본 사용자 정보 로깅 금지.
- mock으로 일반 1회+시간표 최대 1회, 이름 불일치 시 추가 0회, 시간표 실패 fallback, 중복 제거, `wayCode`/급행/코드 매핑, 잘못된 입력 공급자 0회, timezone 및 late-response를 검증한다.
- 실제 공급자 호출은 부모가 확보한 한 번의 응답을 기준으로 구조만 검증한다. 반복 테스트는 합성 fixture/MSW를 사용한다.

## 근거

- [ODsay 공식 Reference](https://lab.odsay.com/guide/releaseReference?platform=web): 시간표 기반 지하철 경로검색 조회.
- [조사 기록](../../tech-notes/insights/2026-11-29-transit-routing-provider-options.md).
- 실제 평일 08:00 조회에서 신도림 환승이 확인됐으나, 네이버와 완전히 동일한 2호선 진행 방향을 보장하지 않는다. 이 결과는 신도림→문래→시청 방향이었다.
