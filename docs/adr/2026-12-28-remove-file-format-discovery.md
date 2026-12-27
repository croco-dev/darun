# 파일 형식으로 서비스 찾기를 화면·API에서 먼저 없애고 테이블은 다음 배포에서 지운다

## 맥락

「파일 형식으로 서비스 찾기」는 확장자와 보기·편집·내보내기를 고르면 근거 링크가 있는 서비스를 보여 주는 화면이다(#1232). 관리자가 서비스마다
형식을 하나씩 넣어야 결과가 생긴다.

2026-12-27 운영 GraphQL API에 흔한 확장자 21개를 조회했고 모두 등록된 공개 서비스가 없었다(`formatKnown: false`). 홈 버튼을 누른
방문자는 이 확장자를 넣으면 빈 결과만 봤다. 미발행 서비스에 저장된 행이 있는지는 공개 API로 알 수 없다.

이 기능은 GraphQL의 `productsByFileFormat`·`adminProductFileFormats`·`saveAdminProductFileFormat`·`removeAdminProductFileFormat`과
`product_file_formats` 테이블만 쓴다. 제거 전 commit `320db96d`에서 이 API를 부르는 곳은
service 웹의 검색 화면(`apps/service-web/app/[locale]/file-formats/`)과 admin 웹의 입력창
(`apps/admin-web/features/products/ProductDetailDescriptionSection/ProductFileFormatsModal.tsx`)뿐이다.

## 결정

- 홈 버튼, 검색 화면, 관리자 입력창, 위 네 API를 한 번에 없앤다. 옛 주소 `/{ko,en}/file-formats`는 각 언어의 홈으로 영구 이동(308)한다.
- `product_file_formats` 테이블과 Drizzle 선언은 이번에 남긴다. 테이블을 지우는 migration은 API보다 먼저 실행되므로, 같은 배포에 넣으면
  배포가 끝나기 전의 구버전 API가 없는 테이블을 읽는다.

검토한 대안:

- 홈 버튼만 숨긴다: 쓰이지 않는 화면·관리자 입력창·API를 계속 유지해야 한다.
- 그대로 두고 데이터를 채운다: 서비스마다 형식과 근거를 손으로 모아야 하고, 그때까지 빈 화면이 남는다.

## 실행 순서와 되돌리기

1. 이 변경을 배포한다. API와 웹은 따로 배포된다. API가 먼저 바뀐 동안 구버전 검색 화면은 「불러오지 못했습니다」를, 구버전 관리자
   입력창은 오류를 보인다. 다른 화면은 이 API를 읽지 않는다. 배포 뒤 웹만 이전 버전으로 되돌려도 같으므로, 되돌릴 때는 API도 함께
   되돌린다.
2. API와 웹이 모두 바뀐 뒤 테이블에 남은 행을 확인한다. 행이 있으면 버려도 되는지 먼저 정한다.
3. 별도 PR에서 Drizzle 선언을 지우고 테이블을 지우는 migration을 넣는다.

2까지는 이 변경을 revert하면 화면·API와 기존 데이터가 그대로 돌아온다. 3은 데이터를 지우므로 되돌릴 수 없다. 영구 이동은 브라우저가
기억하므로, 같은 주소를 다시 쓰면 전에 들어온 브라우저는 홈으로 갈 수 있다.

## 결과

- 홈에 결과 없는 검색으로 가는 버튼이 없다. 「다른 방법으로 찾기」의 다른 목적지도 모두 비어 있으면 그 줄을 숨긴다.
- 이 저장소 밖에서 위 API를 부르는 곳이 있으면 GraphQL 검증 오류를 받는다. 조직의 다른 저장소에서는 GitHub code 검색으로
  나오지 않았고(2026-12-28), 조직 밖의 호출자는 확인하지 못했다.
- 테이블을 지우는 후속 PR이 남는다.
