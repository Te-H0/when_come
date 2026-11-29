# 계정별 로딩 표시와 시작 이미지 설계

> 상태: 최종 로딩 전용 정책 운영 배포 완료 (b68aa95)

## 역할과 시간 정책

인증 준비 후 현재 계정 ID의 SHA-256을 기존 두 대상 해시와 비교해 owner/jiwu/default 역할을 선택한다. UUID 원문이나 새 개인 정보는 저장하지 않는다. 사진 자산은 두 대상만 요청한다.

- default: 데이터 로딩 중 투명 로고, 준비가 끝나면 종료. 최소 시간 없음.
- jiwu: 데이터 로딩 중 기존 사진과 `지우 화이팅`, 준비가 끝나면 종료. 로고와 최소 시간 없음.
- owner: 로딩 중 투명 로고, 데이터 준비 후 사진과 `지우 화이팅`을 고정1000ms 표시하고 종료. 이후 query 변동으로 연장하지 않는다.

초기 query cascade가 시작되는 짧은 구간을 놓치지 않도록 idle을 한번 확인하고 준비 완료를 latch한다. 이미지가 늦게 도착해도 종료한 overlay가 다시 열리지 않는다. 본인 사진은 로고 단계와 병렬로 준비한다. 준비 상한8초·오류 복구·계정 변경 무효화·unmount 정리를 유지한다. 본인 사진을 이미 시작했다면 그1000ms를 마치고 종료한다.

## 배경과 로고

시작 배경은 #DEDAD4다. 인증 전에는 같은 배경만 보여주고 기존 큰 준비 문구·spinner·사진을 표시하지 않는다. `Startup`과 `PersonalSplash`가 시작 theme lease를 공유해 인증→시작 표시 전환에서 색이 깜빡이지 않게 한다. 정상 진입과 인증 오류에서 html/body/root의 배경과 theme-color를 정상 `--surface-page`(#F6F7F9)로 명시 복원한다. 초기 HTML의 따뜻한 CSS로 되돌리는 식의 cleanup은 금지한다.

로고는 imagegen으로 기존 icon_512.png의 배경을 제거한 RGBA `public/startup-logo.png`다. 글씨와 캐릭터만 표시하며 DOM·canvas의 카드 모서리 clipping과 multiply는 제거한다. 원래 PWA 아이콘은 바꾸지 않는다.

## iPhone 다음 실행용 시작 이미지

인증된 역할에 맞춰 default/owner는 투명 로고, jiwu는 사진·문구를 현재 기기 해상도의 canvas PNG로 등록한다. 세로·가로 `apple-touch-startup-image` 링크에 사용하며 계정 변경 시 링크를 지우고 이전 비동기 작업을 generation으로 무효화한다. 개인 사진·UUID를 별도로 캐시하지 않는다.

이 방식은 [web.dev 안내](https://web.dev/learn/pwa/enhancements)에 따른 점진적 개선이다. 웹 코드로 OS의 이미 캐시된 시작 이미지나 OS 표시 시간을 강제하지 못한다. 앱 내 시간 정책과 물리 iPhone cold launch는 구분하고 앱 삭제·로그아웃을 검증 방법으로 사용하지 않는다.

## 테스트와 미리보기

DEV+DEMO 역할 미리보기만 허용하며 운영 우회로 사용하지 않는다. 로딩 전용 정책은 가상2000ms query의 임시 harness에서 같은 실제 컴포넌트로 화면 검증한다. harness는 커밋하지 않는다. 계정별 시간·늦은 자산·query 변동·theme 복원·실패·상한·비대상 사진 미요청을 mock으로 검증한다.


## 로고 내용 기준 중앙 정렬 (2026-11-29)

투명 PNG 전체가 아니라 alpha>4 실제 내용 경계에 원본8px 여유를 둔 영역(1774×887 중 x285/y171/1205×595)을 공유 metadata로 사용한다. DOM은 SVG viewBox, iOS canvas는9인자 drawImage로 같은 소스영역을 렌더링하고 그 직사각형을 화면 중앙에 배치한다. 원본 비트맵과 계정별 시간·theme정책은 바꾸지 않는다. 원본 자산 교체 시 내용 경계도 함께 갱신한다.

## 실제 iPhone 화면 영역 진단 (2026-11-29)

실기기 스크린샷에서 로고 내용 경계 중심이 물리 화면 중심보다 약27.5CSS px 아래였다. Chromium emulation에서 DOM 중앙을 확인한 결과만으로 실기기 중앙을 보장할 수 없다. iOS standalone의 기본 상태바 설정이 콘텐츠 영역을 줄이는지 확인하기 위해 본인 계정에서만 세션당 한 번 `/startup-layout` 좌표 진단을 기존 client-log로 전송한다. 화면·viewport·safe-area·overlay/SVG 사각형만 context에 넣고 텍스트·토큰·계정 식별자는 추가하지 않는다. 기존 로그 엔드포인트의 인증·사용자 연결 정책은 그대로 적용된다. DEV에서는 전송하지 않는다. 수집은 best-effort이며 전송 실패는 앱 진입을 막지 않는다.

위치 보정은 실기기 측정 후 결정한다. 임의의 고정 위쪽 offset이나 앱 전체 상태바 정책 변경은 아직 적용하지 않았다. 진단 완료 후 임시 코드는 제거한다.

### 실기기 측정 후 로고 전용 보정

실제393×852 iPhone은793px 웹 영역을 사용하고 safe-area top0/bottom34였다. 기본 상태바가 제외한59px 때문에 웹 영역 중앙은 물리 화면 중앙보다29.5px 아래였다. `startupLogoViewport.ts`는 iOS standalone·default 상태바·일치하는 화면 축과 viewport·확대 없음·입력 중 아님·safe-top0 조건에서 제외된 높이의 절반을 로고 SVG에만 적용한다. 화면 크기 변경과 회전 시 다시 측정하고 키보드·분할 화면처럼 크게 줄어든 영역은 제외한다. 사진과 OS 시작 이미지 canvas는 보정하지 않는다. 측정이 끝나 임시 client-log 진단 코드·테스트를 제거했다. 에뮬레이션 재현에서 물리 중심425.996/기대426, Android 중심457.496/기대457.5 확인. 사용자 수정 후 실기기 재확인은 별도다.
