# 환경변수 가이드

> 실제 값은 절대 이 파일에 작성하지 않는다. `.env.local` (gitignore됨)에만.

## FE 환경변수 (when_come_fe/.env.local)

| 변수 | 용도 | 발급처 |
|------|------|--------|
| `VITE_SUPABASE_URL` | Supabase 프로젝트 URL | Supabase 대시보드 > Settings > API |
| `VITE_SUPABASE_ANON_KEY` | Supabase 공개 키 | Supabase 대시보드 > Settings > API |
| `VITE_NAVER_MAPS_CLIENT_ID` | 새 지도 loader가 사용하는 NAVER Maps 공개 client ID | [네이버 클라우드](https://console.ncloud.com/) |
| `VITE_ENABLE_STOP_MAP` | 지도 선택 UI 표시 flag (`true`일 때 표시) | 기본 OFF, 로컬 demo는 ON. 운영에서는 Vercel Production에 명시적으로 설정 |
| `VITE_NAVER_MAP_CLIENT_ID` | 네이버 지도 클라이언트 ID | [네이버 클라우드](https://console.ncloud.com/) |

## BE 환경변수 (when_come_be/.env.local)

| 변수 | 용도 | 발급처 | 주의 |
|------|------|--------|------|
| `ODSAY_API_KEY` | ODsay API 인증 | [ODsay Lab](https://lab.odsay.com/) | |
| `SEOUL_BUS_API_KEY` | 서울 버스 API 인증 | [공공데이터포털](https://data.go.kr) | 서비스별 개별 승인 필요 |
| `SEOUL_SUBWAY_API_KEY` | 서울 지하철 API 인증 | [서울 열린데이터광장](https://data.seoul.go.kr) | |
| `GYEONGGI_BUS_API_KEY` | 경기 버스 도착정보 + 노선조회 (GBIS) | [공공데이터포털](https://data.go.kr) | 도착정보·노선조회 데이터셋 각각 활용신청 필요 |
| `GYEONGGI_OPENAPI_KEY` | 경기도 정류소 현황 (캐싱 동기화용) | [경기도 OpenAPI 포털](https://openapi.gg.go.kr) | 별도 회원가입 필요. 호출 제한 없음. `sync-gbis-stations` 함수에서만 사용 |
| `NAVER_MAP_CLIENT_ID` | 네이버 지도 클라이언트 ID | 네이버 클라우드 | |
| `NAVER_MAP_CLIENT_SECRET` | 네이버 지도 시크릿 | 네이버 클라우드 | BE에서만 사용 |
| `SUPABASE_URL` | Supabase 프로젝트 URL | Supabase 대시보드 | |
| `SUPABASE_ANON_KEY` | Supabase 공개 키 | Supabase 대시보드 | |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase 서비스 키 | Supabase 대시보드 | ⚠️ Edge Function 내부 전용. 절대 FE 노출 금지. RLS 우회하므로 일반 라우트에 사용 금지 |

## 로컬 vs 프로덕션

운영에서 지도를 켜려면 네이버 클라우드 Maps의 Web 서비스 URL에 운영 호스트를 등록하고, Vercel의 Production 환경에 해당 앱의 공개 ID를 `VITE_NAVER_MAPS_CLIENT_ID`로 설정한 뒤 `VITE_ENABLE_STOP_MAP=true`를 지정한다. 두 변수는 FE 빌드 시점에 적용한다.

Supabase는 로컬 (`supabase start`)과 원격 두 개를 운영한다.

| 환경 | URL | 용도 |
|------|-----|------|
| 로컬 | `http://127.0.0.1:54321` | 개발/테스트 |
| 원격 | `https://kifxccvqofsdyonbhmnc.supabase.co` | 프로덕션 |

로컬 키는 `supabase start` 출력에서 확인. 원격 키는 Supabase 대시보드 > Settings > API.

## 시작 화면의 DEV 전용 역할 미리보기

`VITE_PERSONAL_SPLASH_PREVIEW=owner|jiwu|default`와 `npm run dev:demo`를 함께 사용한다. 기존 `true`는 owner 별칭이다. DEV와 가상 사용자 모드에서만 적용되며 운영 역할은 기존 계정 해시로 결정한다. 실제 인증 정보나 운영 사용자를 바꾸지 않는다.
