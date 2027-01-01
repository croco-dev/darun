# 공개 목록과 저장함의 잘못된 커서를 서버 오류가 아니라 별도 코드로 알린다

## 맥락

커서의 서명을 확인하는 `Cursor.decode`(`libs/shared/utils-apollo-server/src/pagination/Cursor.ts`)는 잘못된 커서를 일반 `Error`로
거절했다. 서버는 공개하기로 정한 오류만 코드와 메시지를 그대로 보내므로, 이 오류를 따로 바꾸지 않는 목록은 오래되거나 잘린 주소의
커서를 받아도 `INTERNAL_SERVER_ERROR`와 `Internal server error`를 돌려줬다. 호출자는 주소가 잘못된 것과 서버 장애를 구분할 수 없었다.

매거진 목록은 [매거진 목록의 잘못된 커서를 별도 코드로 알린 결정](2026-12-30-magazine-cursor-code-and-empty-publish.md)에서 이미
`pagination/invalid-cursor`를 쓰고, 관리자 목록도 같은 코드를 쓴다.

## 결정

- `Cursor.decode`는 서명이 없거나 맞지 않는 커서를 `pagination/invalid-cursor`로 거절한다. 메시지도 `pagination/invalid-cursor`다.
- 아래 query의 응답 코드가 `INTERNAL_SERVER_ERROR`에서 `pagination/invalid-cursor`로 바뀐다.

| query | 커서 인자 | 서명은 맞지만 그 목록의 커서가 아닐 때 |
| --- | --- | --- |
| `visualScreenshots` | `after`, `before` | 화면 ID 형식이 아니면 같은 코드로 거절한다 |
| `visualFlows` | `after` | 플로 ID 형식이 아니면 같은 코드로 거절한다 |
| `myVisualSavedScreenshots`, `myVisualSavedFlows` | `after` | 계정·종류·저장 시각·저장 ID가 맞지 않으면 같은 코드로 거절한다 |
| `visualApps`, `productsByCategory`, `productsByTag` | `after` | 확인하지 않는다. 전과 같다 |
| `allProducts`(관리자) | `after`, `before` | 확인하지 않는다. 전과 같다 |

- 커서 서명 키가 없는 것처럼 서버가 잘못된 경우는 전처럼 `INTERNAL_SERVER_ERROR`다.
- 잘못된 커서를 자기 코드로 바꾸던 목록은 코드와 메시지가 그대로다. 이 목록 대부분이 `Cursor.decode`의 메시지로 잘못된 커서를
  알아보므로 메시지 문자열을 바꾸지 않았다.

검토한 대안:

- query마다 오류를 잡아 코드를 붙인다: 같은 처리를 여덟 곳에 되풀이하고, 새 목록이 빠뜨리면 다시 서버 오류로 나간다.
- `product/invalid-args`로 거절한다: Visual 웹의 화면·플로 목록은 이 코드를 검색어나 화면 언어 입력 오류로 읽어, 주소가 잘못됐는데
  입력을 고치라고 안내한다.
- 잘못된 커서를 무시하고 첫 화면을 돌려준다: 다음 쪽을 요청한 호출자가 거절된 줄 모르고 처음 항목을 다시 받는다.

## 읽는 쪽

이 저장소의 `apps/`·`libs/`에서 확인한 호출자다. 위 query를 읽는 화면 중 `INTERNAL_SERVER_ERROR`나 `pagination/invalid-cursor`로
동작을 가르는 곳은 없어, 보이는 화면은 바뀌지 않는다.

| 호출자 | 잘못된 커서를 받았을 때 |
| --- | --- |
| Visual 웹 화면·플로 목록(`useExplorerQuery.ts`) | `product/invalid-args`만 입력 오류로 가르고, 나머지는 불러오지 못했다는 안내와 다시 시도를 보인다 |
| Visual 웹 앱 목록(`useScreenshotCatalog.ts`) | 코드를 구분하지 않고 불러오기 실패로 보인다 |
| Visual 웹 저장함(`useSavesPage.ts`) | `UNAUTHENTICATED`만 로그인 안내로 가르고, 나머지는 불러오기 실패로 보인다 |
| Visual 웹 플로 비교(`FlowComparison.tsx`) | 코드를 구분하지 않고 불러오기 실패로 보인다 |
| Visual 웹 화면 상세의 이전·다음(`ScreenshotResultNavigation.tsx`) | 코드를 구분하지 않고 이전·다음 링크를 보이지 않는다 |
| Visual 웹 비슷한 화면(`SimilarScreenshots.tsx`) | 응답에서 받은 커서만 다시 보낸다 |
| Visual 웹 sitemap | 응답에서 받은 커서만 다시 보내고, 거절되면 전체를 실패로 처리한다 |
| service 웹 카테고리·태그 목록(`CategoryProductSection.tsx`) | 코드를 구분하지 않고 더보기 실패로 보인다 |
| service 웹 카테고리 Markdown(`app/api/markdown/[...path]/route.ts`) | 응답에서 받은 커서만 다시 보내고, 거절되면 500으로 응답한다 |

`allProducts`를 부르는 화면은 찾지 못했다. 서버의 오류 수집(`createGraphQLDiagnostics`)은 이 코드를 제외하지 않으므로 잘못된 커서는 전처럼
Sentry에 보고된다.

이 저장소 밖에서 위 query를 부르는 곳이 있는지는 확인하지 않았다. 있다면 잘못된 커서를 `INTERNAL_SERVER_ERROR`나
`Internal server error`로 알아보던 호출자는 `pagination/invalid-cursor`도 처리해야 한다. 서버 오류일 때만 다시 시도하는 호출자는 이
코드를 다시 시도하지 않고 첫 화면부터 읽어야 한다.

## 웹과 API 버전이 섞일 때

API와 웹은 따로 배포된다. GraphQL schema, 커서 형식, 저장 데이터는 바뀌지 않아 정상 요청은 어느 조합에서나 같고, 배포 전에 받은 커서도
그대로 쓸 수 있다.

| 조합 | 잘못된 커서 |
| --- | --- |
| 새 API, 구버전 웹 | 새 코드를 받지만 가르는 곳이 없어 전과 같은 안내를 보인다 |
| 구버전 API, 새 웹 | 웹은 바뀌지 않았으므로 전과 같은 안내를 보인다 |

배포 순서는 정하지 않아도 된다.

## 되돌리는 방법

API를 이전 버전으로 되돌리면 위 query가 다시 `INTERNAL_SERVER_ERROR`를 돌려준다. 되돌릴 데이터나 함께 되돌릴 웹 버전은 없다. 그 사이
`pagination/invalid-cursor`로 가르는 호출자가 생겼다면 그 호출자는 다시 서버 오류를 받는다.

## 결과

- 호출자가 잘못된 주소와 서버 장애를 구분할 수 있다. 첫 화면으로 안내하는 일은 이번에 하지 않는다.
- 위 query의 코드는 `apps/graphql-api/__tests__/invalidPageCursor.test.ts`가 고정한다.
- 화면별 플로 목록(`VisualScreenshot.flows`)과 관리자 플로 목록은 잘못된 커서를 계속 `product/invalid-args`로 거절한다.
