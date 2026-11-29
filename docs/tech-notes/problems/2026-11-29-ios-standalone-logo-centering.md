# iOS 설치 웹앱의 로고 수직 중앙과 상태바 영역

> 카테고리: problems
> 날짜: 2026-11-29
> 관련 기능: 개인 시작 화면

## 상황/배경

투명 로고 PNG의 실제 내용 경계로 SVG viewBox와 iOS 시작 이미지 canvas를 맞췄다. Chromium 모바일 에뮬레이션에서는 DOM 중심 오차가0.004CSS px 미만이었지만 실제 iPhone 스크린샷에서는 약27.5CSS px 아래에 보였다. 이미지 전체 여백과 물리 화면의 콘텐츠 원점을 별도로 조사해야 했다.

## 내용

본인 계정에만 임시 좌표 관측을 배포하고 실제 재실행 값 한 건을 확인했다. 화면393×852, innerHeight793, overlay top0/height793, SVG top318.875/height155.234375, visualViewport scale1/offsetTop0, safe-area top0/bottom34, standalone=true, 상태바 모드default였다. DOM 중심396.492에 제외된 상단59를 더하면 물리 중심455.492가 되어 전체 화면 중심426보다29.492CSS px 낮다. 스크린샷 내용 경계의 차이와도 약2px 이내로 맞는다.

Apple 문서는 default 상태바일 때 웹 콘텐츠가 상태바 아래에 배치된다고 명시한다. 여백을 이미 잘라낸 이미지 크기만 바꾸거나 단순flex 중앙 검증으로 해결됐다고 판단할 수 없었다.

해결 방향은 iOS standalone·default 상태바·확대되지 않은 일치하는 화면 영역에서만 로고 내용의 중심을 제외된 상단 높이의 절반만큼 위로 보정하는 것이다. 일반 브라우저, Android, 사진 레이아웃과 전체 화면으로 그리는 OS 시작 canvas는 유지한다. 임시 관측 코드는 측정 완료 후 제거한다.

## 결론

DOM viewport의 중앙과 물리 화면 중앙은 iOS 상태바 모드에 따라 다르다. 실제 기기 측정으로 구분하고 기기 값에 따른 보정을 사용한다. 수정 후 시각적 최종 확인은 사용자 실기기와 에뮬레이션을 구분해 기록한다.

## 참고

- [Apple 지원 메타태그: apple-mobile-web-app-status-bar-style](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariHTMLRef/Articles/MetaTags.html)
- [시작 화면 설계](../../specs/personal-startup-splash/SDD.md)
