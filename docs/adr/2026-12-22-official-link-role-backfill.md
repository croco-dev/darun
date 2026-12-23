# 역할이 비어 있는 「공식 홈페이지」 링크를 migration으로 공식 사이트로 채운다

## 맥락

링크 역할(`product_links.role`)은 #1014에서 생겼다. 그 전에 등록한 링크는 역할이 비어 있다. 상세 화면의 공식 사이트 버튼,
비교 열 머리의 공식 사이트 링크, 공개 공식 주소 조회(`productsByOfficialUrl`)는 모두 `role = 'official'`인 링크만 읽는다.
그래서 역할 도입 전에 등록한 서비스는 공식 사이트가 있어도 이 세 곳에서 없는 것처럼 보인다.

편집자는 공식 사이트 링크의 제목을 「공식 홈페이지」로 써 왔다.

## 결정

배포 때 실행되는 SQL migration `0082_official_link_role_backfill.sql`이 아래 조건을 모두 만족하는 링크의 역할을 `official`로 채운다.

- 역할이 비어 있다.
- 제목이 정확히 「공식 홈페이지」다.
- 같은 서비스에 이미 `official` 링크가 없다.
- 같은 서비스에 역할이 비고 제목이 「공식 홈페이지」인 다른 링크가 없다.

조건에 들지 않는 링크(다른 제목, 같은 제목이 둘 이상)는 편집자가 admin에서 역할을 고른다.

검토한 대안:

- 읽을 때 제목으로 공식 링크를 추정한다: 상세·비교·주소 조회 세 곳에 같은 추정 규칙이 생기고, 저장된 역할과 화면이 어긋난다.
- 지금대로 두고 편집자가 하나씩 고친다: 역할 도입 전 서비스 전체를 손으로 고쳐야 한다.

## 실행 순서와 되돌리기

- `.github/workflows/Deploy.yaml`의 「Verify production prerequisites and apply migrations」 단계(`pnpm --filter graphql-api run predeploy:prod`)가 API 배포(`sst deploy`) 전에 이 migration을 적용한다. 구버전 앱도
  `official` 역할을 이미 읽으므로 migration 뒤 배포 사이에 구버전이 깨지지 않는다.
- 이 migration은 되돌리는 SQL을 두지 않는다. migration 뒤 편집자가 같은 링크를 `official`로 둔 경우와 구분할 표식이 없기 때문이다.
  잘못 채운 링크는 admin 링크 편집에서 역할을 바꾼다.
- 이 migration은 `beginProductContentWrite`를 거치지 않아 `products.content_revision`을 올리지 않는다. 링크 역할은 검색 문서와 번역
  대상 field에 들지 않아 재색인·재번역이 필요 없고, revision만 앞서가면 검색·번역 intent 없이 recovery가 다시 판정해야 한다. 그 대신
  배포 전에 연 발행 검토의 token은 migration 뒤에도 유효해, 검토 화면에서 「역할 미지정」으로 본 공식 링크가 채워진 상태로 발행될 수 있다.

## 결과

- 조건에 맞는 서비스는 배포 직후 상세·비교·공식 주소 조회에서 공식 사이트가 보인다.
- 조건에 들지 않는 서비스는 그대로이고, 편집자가 역할을 지정해야 보인다.
