# when_come 시스템 구조도

> 아키텍처 변경 시 업데이트

## 전체 레이어

```
[FE: React/Vite]
    └─ Supabase Client (Auth + DB)
    └─ Edge Functions (API 프록시)
            └─ ODsay API
            └─ 서울 버스 API (ws.bus.go.kr)
            └─ 서울 지하철 API (swopenapi)
            └─ 네이버 지도 API

[BE: Supabase Edge Functions]
    └─ _shared/ (auth, cors, error, odsayClient)
    └─ Functions: search-stops, arrival-info, route-search, routes, stop-buses, place-search
    └─ PostgreSQL DB (RLS 적용)
```

## FE 폴더 구조

```
when_come_fe/src/
├── features/
│   ├── home/     — 활성 경로 대시보드
│   ├── setup/    — 경로 생성/편집
│   └── route/    — 저장된 경로 관리
├── components/ui/ — shadcn/ui 컴포넌트
├── lib/           — API 클라이언트, supabase, mock 데이터
├── utils/         — transitColors 등
└── styles/        — Tailwind v4 테마
```

## BE 폴더 구조

```
when_come_be/supabase/
├── functions/
│   ├── _shared/   — cors, auth, error, odsayClient
│   ├── _tests/    — 전체 테스트
│   ├── search-stops/
│   ├── arrival-info/
│   ├── route-search/
│   ├── routes/
│   ├── stop-buses/
│   └── place-search/
└── migrations/    — DB 스키마 이력
```

## DB 테이블

| 테이블 | 설명 |
|--------|------|
| `routes` | 사용자 저장 경로 (RLS: user_id) |
| `route_stops` | 경로 내 정류장/역 (sequence 순서) |
| `stop_routes` | 정류장 노선 목록 (캐시) |

## 상태 관리

| 상태 종류 | 도구 | 비고 |
|-----------|------|------|
| 서버 상태 | TanStack Query | API 연동 후 적용 (현재 mock) |
| 클라이언트 전역 | Zustand | 필요 시 도입 |
| 지역 UI | useState | 현재 전체 상태 |

## 계정별 시작 화면과 iOS 시작 이미지

`Startup`은 인증 전 동일한 따뜻한 배경을 유지하고 기존 준비 문구를 표시하지 않는다. `features/startup`은 확인된 계정 해시 역할에 따라 default 로고1초, owner 로고1초→사진·문구1초, jiwu 사진·문구1초를 최소 표시한다. 앱 데이터는 동시에 준비하며 마지막 단계가 초기 로딩을 기다린다. iOS 다음 시작 이미지는 default/owner 로고, jiwu 사진으로 생성한다. 계정 변경은 표시·링크·늦은 요청을 무효화한다. OS 캐시 갱신은 설치된 iPhone에서 별도 확인한다.

## 자동 검색의 시간표 지하철 후보 보완 (2026-11-29)

`route-search`는 일반 ODsay 경로를 받은 뒤 선택 이름과 첫·마지막 역이 정확히 일치하는 순수 지하철 요청에 한해 `subwayPathSchedule`을 최대 1회 호출한다. FE는 요일·시간과 시간표/일반 후보를 구분하며 기존 정류장·방향 저장을 재사용한다. 추가 DB·API 키는 없다. [계약](../api/contracts/scheduled-subway-routing.md), [작업 상태](../specs/scheduled-subway-routing/TASKS.md).
