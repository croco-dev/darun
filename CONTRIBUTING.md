# Contributing to darun.io

## 환경 설정

### 사전 요구사항

- Node.js `26.x`
- pnpm `>= 10`

### 의존성 설치

```bash
pnpm install
```

`pnpm install`은 Lefthook git hook도 자동으로 설치합니다 (`prepare` 스크립트).

### 환경 변수

각 앱 디렉토리에 `.env.sample`을 복사해 실제 값을 채웁니다.

```bash
cp apps/graphql-api/.env.sample apps/graphql-api/.env
cp apps/service-web/.env.sample apps/service-web/.env.local
cp apps/admin-web/.env.sample apps/admin-web/.env.local
cp apps/visual-web/.env.sample apps/visual-web/.env.local
```

GraphQL 개발 서버(`pnpm --filter graphql-api dev`)는 호출 프로세스의 환경변수 →
`apps/graphql-api/.env.local` → `apps/graphql-api/.env` 순으로 값을 선택합니다.
빈 문자열도 명시한 값으로 유지하며, 파일이 없어도 실행을 계속합니다.
Node.js 26의 내장 환경 파일 파서로 인용값, 여러 줄 값, 주석과 `export` 접두어를 읽습니다.
`INFRA_ENV`가 없으면 `local`을 사용합니다.
환경변수 값은 개발 로더에서 출력하지 않습니다.

#### `apps/graphql-api`

| 변수 | 설명 | 필수 |
| --- | --- | --- |
| `INFRA_ENV` | 인프라 환경 식별자 (`local` 또는 `prod`) | 필수 |
| `RUNNING_ENV` | 런타임 환경 식별자. Sentry 환경 이름과 Cloudinary 폴더 prefix에 영향을 줍니다. 실제 운영 환경에서는 반드시 `prod`로 설정해야 합니다 | 필수 |
| `DATABASE_URL` | PostgreSQL 연결 문자열 (Drizzle ORM) | 필수 |
| `FIREBASE_PROJECT_ID` | Firebase 프로젝트 ID | 필수 |
| `FIREBASE_PRIVATE_KEY` | Firebase Admin SDK 비공개 키 | 필수 |
| `FIREBASE_CLIENT_EMAIL` | Firebase Admin SDK 클라이언트 이메일 | 필수 |
| `MONGODB_URI` | MongoDB 연결 문자열 (Mongoose) | 필수 |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary 클라우드 이름 | 필수 |
| `CLOUDINARY_API_KEY` | Cloudinary API 키 | 필수 |
| `CLOUDINARY_API_SECRET` | Cloudinary API 시크릿 | 필수 |
| `SENTRY_AUTH_TOKEN` | Sentry 소스맵 업로드 토큰 | 선택 |
| `OPEN_ROUTER_API_KEY` | OpenRouter AI API 키 | 선택 |
| `VOTE_IP_SALT` | IP 기반 투표 중복 방지를 위한 해시 salt | 필수 |
| `CURSOR_SIGNATURE_SECRET` | 페이지 커서 HMAC 서명 키. 누락·빈 값·공백만 있는 값은 API 초기화 시 거절 | 필수 |

#### `apps/service-web`

| 변수 | 설명 | 필수 |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase 웹 API 키 | 필수 |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Firebase 프로젝트 ID | 필수 |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Firebase 인증 도메인 | 필수 |
| `FIREBASE_CLIENT_EMAIL` | Firebase Admin SDK 클라이언트 이메일 | 필수 |
| `FIREBASE_PRIVATE_KEY` | Firebase Admin SDK 비공개 키 | 필수 |
| `NEXT_PUBLIC_GRAPHQL_URL` | 브라우저용 GraphQL API 엔드포인트 URL | 필수 |
| `GRAPHQL_INTERNAL_URL` | SSR/서버 사이드용 내부 컨테이너 GraphQL API URL (Docker Compose 환경에서 사용) | 선택 |
| `NEXT_PUBLIC_BASE_URL` | 서비스 베이스 URL | 필수 |
| `NEXT_PUBLIC_INFRA_ENV` | 인프라 환경 식별자 (`local` 설정 시 Firebase emulator 연동) | 선택 |
| `FIREBASE_AUTH_EMULATOR_HOST` | Firebase Auth 에뮬레이터 호스트 주소 (`localhost:9099`) | 선택 |
| `SENTRY_AUTH_TOKEN` | Sentry 소스맵 업로드 토큰 | 선택 |
| `NEXT_PUBLIC_POSTHOG_KEY` | PostHog 프로젝트 API 키 | 선택 |
| `NEXT_PUBLIC_POSTHOG_HOST` | PostHog 호스트 URL | 선택 |

#### `apps/admin-web`

| 변수 | 설명 | 필수 |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase 웹 API 키 | 필수 |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Firebase 프로젝트 ID | 필수 |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Firebase 인증 도메인 | 필수 |
| `FIREBASE_CLIENT_EMAIL` | Firebase Admin SDK 클라이언트 이메일 | 필수 |
| `FIREBASE_PRIVATE_KEY` | Firebase Admin SDK 비공개 키 | 필수 |
| `NEXT_PUBLIC_GRAPHQL_URL` | 브라우저용 GraphQL API 엔드포인트 URL | 필수 |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | 상품 로고·스크린샷·매거진 이미지를 업로드할 Cloudinary cloud name | 업로드 시 필수 |
| `NEXT_PUBLIC_CLOUDINARY_API_KEY` | 위 Cloudinary 계정의 공개 API key. GraphQL API의 `CLOUDINARY_API_KEY`와 같은 값 | 업로드 시 필수 |
| `GRAPHQL_INTERNAL_URL` | SSR/서버 사이드용 내부 컨테이너 GraphQL API URL (Docker Compose 환경에서 사용) | 선택 |
| `NEXT_PUBLIC_INFRA_ENV` | 인프라 환경 식별자 (`local` 설정 시 Firebase emulator 연동) | 선택 |
| `FIREBASE_AUTH_EMULATOR_HOST` | Firebase Auth 에뮬레이터 호스트 주소 (`localhost:9099`) | 선택 |

관리자 이미지 업로드를 사용하려면 `apps/admin-web/.env.sample`을 복사한
`.env.local`에 두 `NEXT_PUBLIC_CLOUDINARY_*` 값을 채웁니다. GraphQL API에는 같은
계정의 `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`을
설정합니다. 브라우저는 공개 cloud name·API key와 서버가 발급한 서명으로
업로드하며, **API secret은 GraphQL API 서버에만 둡니다.** 공개 변수나 관리자
웹 설정에 secret을 넣지 않습니다.

직접 실행할 때는 설정 후 `pnpm --filter admin-web dev`를 시작하거나 재시작합니다.
Docker Compose의 관리자 웹도 같은 `.env.local`을 읽습니다. 이미 실행 중이면
`pnpm local up -d --force-recreate admin-web`으로 컨테이너를 다시 만듭니다.
배포 시에는 관리자 웹 배포 프로젝트의 대상 환경에 두 공개 변수를 설정한 뒤
새로 빌드·배포합니다. `NEXT_PUBLIC_*` 값은 Next.js 빌드에 포함되므로 서버의
런타임 변수만 바꾸어서는 기존 브라우저 번들에 반영되지 않습니다.

둘 중 하나라도 없으면 이미지 업로드 설정 누락 안내를 표시하고 서명·업로드
요청을 보내지 않습니다. 상품·스크린샷의 작성 값과 선택 파일, 매거진의 작성
값과 기존 배경은 유지합니다. 설정을 보완한 뒤 개발 서버를 재시작하거나
다시 배포하고 업로드를 재시도합니다. 페이지를 새로 열기 전에는 저장하지 않은
글을 별도로 보관합니다.

Cloudinary 이미지 업로드 요청은 서버가 서명한 `folder`, `timestamp`, `public_id`와 동일한 값을 전송해야 합니다. 공유 `useImageUpload`의 `displayName`은 서명 입력과 업로드 요청의 `public_id`에 함께 사용하며, 이를 누락하거나 변경하면 `Invalid Signature` 오류가 발생합니다.

스크린샷 부분 수정(`updateProductScreenshot`)에서 `imageAlt`·`title`·`platform`·`screenType`·`uiElements`를 생략하면 잠긴 최신 저장값을 유지합니다. 명시적인 `null`은 해당 값을 비우지만 `imageAlt`는 `null`이나 공백으로 비울 수 없으며, 플로가 참조 중인 화면의 플랫폼 삭제·변경은 계속 거절합니다. 생성할 때는 `imageAlt`가 필수이고, 생략한 나머지 메타데이터는 기존처럼 `null`로 저장합니다. 스크린샷 플랫폼 변경·삭제의 잠금 안 참조 검사는 저장소가 제공하는 현재 트랜잭션의 reader로 실행합니다. 전역 flow 저장소를 다시 호출해 추가 연결을 빌리지 않으며, Product-first·화면 행 잠금과 참조 중인 화면의 변경·삭제 거절을 유지합니다.

상품 편집 폼은 실제 입력과 레이블·오류 설명을 연결합니다. 요약을 빈 문자열로 저장할 수 있으며, 편집 중 닫았다 다시 열거나 저장에 실패해도 입력을 보존합니다. 저장 중에는 중복 제출과 닫기를 막습니다. AI 소개 후보는 현재 상품과 `productId`가 일치할 때만 검토·적용할 수 있고, 검토자가 비운 값은 재조회로 복원하지 않습니다.
LLM 모델 조회는 Firebase 토큰으로 확인된 관리자만 `POST /api/llm/models`의 JSON 본문 `{endpoint?, apiKey?}`로 요청합니다. 인증된 GET은 `405`와 `Allow: POST`를 반환하며 키를 query에 넣지 않습니다. 공개 HTTPS 호스트와 기본 443 포트만 허용하고, 전체 DNS 결과를 검증한 뒤 연결 주소를 고정합니다. 내부 주소·IP literal·credential/query/fragment·redirect는 허용하지 않습니다. 요청 JSON은 16KiB, 공급자 응답은 2MiB, DNS부터 응답 종료까지는 10초로 제한합니다. 프록시 실패 시 브라우저에서 공급자로 직접 재요청하지 않습니다. 모델의 구조화 응답 표시는 공급자 메타데이터에 따른 힌트이며 Darun schema 검증 결과가 아닙니다.

LLM 설정의 부분 저장은 단일 transaction에서 singleton 잠금과 행 잠금을 잡은 뒤 최신 설정을 읽고 병합합니다. 최초 생성도 같은 잠금을 사용하므로 서로 다른 항목의 동시 저장이 생략한 값을 되돌리지 않습니다. 같은 항목은 잠금을 얻어 저장한 순서대로 반영하며, 엔드포인트 변경·키 삭제 정책도 잠금 안의 최신 값으로 판단합니다. `LLM_SETTING_TEST_DATABASE_URL`을 별도 로컬 `darun_llm_settings` DB로 지정해 `pnpm --filter graphql-api exec vitest run __tests__/llmSettingConcurrency.pg.test.ts`로 실제 두 연결의 경합·rollback을 검사합니다. PR CI에서는 전용 DB와 필수 PostgreSQL reporter로 skip 없이 실행합니다.

브라우저에서 LLM 모델 기본값과 타입은 `@darun/utils-llm/model`에서 가져옵니다. 패키지 루트는 Node.js `AsyncLocalStorage`를 사용하는 서버용 LLM 클라이언트를 포함하므로 클라이언트 컴포넌트에서 참조하지 않습니다.

추론 강도를 비워 저장한 `null`은 모델 기본값이며, `OPEN_ROUTER_THINKING_LEVEL`이 있어도 실제 요청에 강도를 지정하지 않습니다. 설정 행이나 provider가 없으면 환경 기본값을 사용합니다. provider의 `thinkingLevel` 생략은 환경값을 상속하고, 명시적 `null`과 호출별 `thinkingLevel: null`은 강도를 지정하지 않습니다.

`OPEN_ROUTER_API_KEY`는 정규화된 base가 정확히 `https://openrouter.ai/api/v1`인 경우에만 fallback으로 사용됩니다. 커스텀 엔드포인트에는 별도의 입력·저장 키만 사용하며, 모델 목록은 키 없이 공개 조회할 수 있지만 completion에는 키가 필요합니다. 커스텀 요청에 환경 기본 키와 같은 키를 명시해도 전송을 거절합니다. 정상 DB row 부재에서만 환경 기본 구성을 사용하고, 조회 장애는 retryable `LLM_CONFIG_READ_FAILED`로 전달합니다. 저장 장애는 SQL·parameter·cause 원문 없이 `LLM_SETTING_SAVE_FAILED`로 전파하며 성공으로 처리하지 않습니다. 환경 키는 관리자 설정 응답이나 최초 저장값으로 복사하지 않습니다. 엔드포인트 변경 시 새 키 입력이 없으면 기존 공급자 키를 비우고, 같은 엔드포인트에서 입력을 생략하면 저장 키만 유지합니다. GraphQL의 기존 Sentry 오류 이벤트는 `apiKey`·`braveApiKey` 인자를 문서에서 식별해 query·variables·exception extras에서 원문을 제거합니다. 변수 이름·field alias·inline literal·변수 기본값과 같은 요청의 다른 field 오류에도 적용합니다. 키 변수가 배열·객체이면 중첩 property 이름과 문자열 값, GraphQL 오류의 escaped 표현과 구조화 이벤트의 property 이름도 제거하며, scalar coercion의 `BAD_USER_INPUT`·HTTP 400 거절과 resolver/설정 저장 미실행은 그대로 유지합니다. 개행이 있는 property 이름을 SDK가 가짜 stack frame으로 분해하기 전에 telemetry용 오류 사본의 stack을 정제하며 공개 GraphQL 오류는 바꾸지 않습니다. Lambda와 로컬 서버가 함께 사용하는 Sentry 초기화는 공통 `beforeSend`·`beforeSendTransaction` 정책을 등록합니다. 오류별 임시 scope에 의존하지 않고 HTTP/RequestData가 붙인 원문 본문·query string과 SDK 내부 요청 사본을 제거하며, 전체 batch에서 식별한 키의 원문·JSON escaped·URI 인코딩 사본을 송신 직전에 정제합니다. 따라서 오류 없는 정상 저장의 실제 HTTP transaction/span과 같은 POST batch의 다른 operation 오류도 보호합니다. GraphQL GET mutation은 기존 `405`·`Allow: POST`로 거절하고 설정을 저장하지 않으며, 변수·inline·기본값 키가 든 percent-encoded URL/query와 span의 URL/target 사본도 송신하지 않습니다. HTTP batching은 유지하며 비민감 operation·path·오류 code/message/stack과 HTTP method·URL 경로·header·trace 진단은 보존합니다. production DSN·tracesSampleRate 0.1·profiling과 기본 integrations는 변경하지 않습니다. GraphQL 오류 로그와 기본 Console breadcrumb은 원문 message를 제외한 code·path·locations·실제 호출 위치만 남깁니다. 전체 message의 경계를 확인한 뒤 stack frame을 읽으므로 property 이름의 개행이나 `at ... (marker)` 가짜 frame이 앞선 Console breadcrumb를 통해 다른 batch operation에 전달되지 않습니다. Node 26 로컬 회귀는 격리 fork의 임시 HTTP port에서 실제 JSON middleware·Apollo plugin·설정 resolver/service·기본 Sentry Console/HTTP/RequestData와 ContextLines integration 및 incoming HTTP tracing을 연결하고 변수·inline·기본값 키와 batch 순서 반전, 두 키 각각의 배열·객체·중첩/escape 변수와 credential-keyed map·개행/가짜 frame/escaped property 거절을 단건·batch 양방향 순서로 검증합니다. GET의 form·percent·전체 byte 인코딩과 `+ / =` 예약문자는 실제 URL search로 Apollo에 전달합니다. fixture 키는 런타임에 생성해 소스 context의 합성 상수와 실제 credential 노출을 혼동하지 않으며 Node 26가 아니면 명시적으로 실패합니다. 설정 오류의 실제 Console 수집이 끝난 뒤 같은 batch의 비민감 오류를 발생시키고, 늦은 SDK 이벤트에 안전한 code·존재하는 path/실제 호출 위치를 담은 실제 console breadcrumb와 SDK 정규화된 `data.arguments`가 있는지 확인한 다음 키 원문·escaped 사본의 부재를 검사합니다. 요청 전 breadcrumb를 비워 이전 요청의 로그로 통과하지 않게 하며, 단건 오류는 SDK capture 뒤의 자기 로그가 같은 이벤트에 있다고 가정하지 않고 실제 logger 인자를 검사합니다. plugin 단위 회귀의 `beforeSend` 관찰·`null` 차단은 유지하고, HTTP 회귀는 같은 공통 송신 정책을 거친 실제 error/transaction envelope 전체를 로컬 in-memory capture transport에서 수집합니다. fixture에서만 sampling을 1로 고정하며 정상 저장의 실제 `http.server` transaction 존재와 원문·복원 가능한 URI 인코딩 사본의 부재를 필수 단언합니다: `pnpm --filter graphql-api exec vitest run __tests__/llmSettingTelemetry.test.ts __tests__/llmSettingHttpTelemetry.test.ts --pool=forks --maxWorkers=1 --no-file-parallelism`. 합성 DSN과 로컬 transport로 실제 Sentry·공급자 송신을 막으며 DB·브라우저는 사용하지 않습니다.

거절된 키 객체의 `type`·`id` 같은 property 이름은 오류 message·extra·Console 인자처럼 사용자 입력을 담은 사본에서만 정제하며, 구조화 입력 bag에서는 property 이름 전체가 일치하는 key만 치환해 `providerCredential` 같은 비민감 변수명을 보존합니다. 이 전체 key 비교는 percent hex 대소문자만 동등하게 취급하고 실제 문자의 대소문자는 구분합니다. 실제 secret 값과 그 JSON·URI 표현은 입력 bag key의 일부로 들어가도 제거합니다. scalar 검증에서 거절되는 inline 객체·배열과 참조된 변수 기본값의 객체·배열도 runtime 변수와 같이 중첩 문자열·property 이름을 수집해 보호하며, 중복 ObjectField의 앞선 문자열과 inline 객체·배열 내부 Variable이 참조하는 runtime 값·기본값도 같은 수집에 포함합니다. Sentry의 고정 필드 이름과 event/transaction/span ID·종류, HTTP header 이름과 ContextLines의 실제 소스 문맥은 사용자 property처럼 치환하지 않습니다. `contexts.trace.data`·`spans[].data`의 고정 `http.method`·`http.target`·`http.url`·`http.route` 문자열은 거절 property 이름이 `POST`·`graphql`이어도 비민감 method/path를 보존하되, 실제 secret 값과 그 JSON·URI 표현은 제거합니다. 이 중 `http.target`·`http.url`의 search·fragment는 query 파라미터의 이름이나 존재 여부와 무관하게 먼저 제거하고, 비민감 scheme·host·path 진단은 보존합니다. 다른 span data와 `http.request.header.*` 값은 계속 입력으로 정제합니다. `event.request`와 SDK 내부 `normalizedRequest`의 header 값 및 cookie 이름·값은 입력으로 정제하며, 입력 key가 `type`·`event_id`·`trace_id`·`span_id`·`parent_span_id`여도 실제 protocol identity 위치 밖에서는 값 정제를 건너뛰지 않습니다. `x-transaction-id`에서 파생된 오류의 transaction 이름도 입력 사본으로 정제하며, 비민감 이름과 실제 incoming HTTP transaction의 method/path는 보존합니다. 실제 incoming transaction의 이름은 SDK가 요청 줄에서 만들어 이 header와 우연히 같은 문자열이어도 route 진단으로 보존하는데, `contexts.trace.op`이 `http.server`인 transaction 이름에만 이 구분을 적용하고 같은 protocol 경로의 이름에 실제 secret 값이 들어가면 계속 제거하며, trace op 없는 transaction 이름은 기존 header 사본 정책을 따릅니다. Apollo 오류 processor와 batch 전체 credential을 수집하는 최종 송신 hook에 같은 정책을 적용합니다. SDK가 cookie 이름을 소문자로 바꾸고 하이픈을 밑줄로 치환한 사본도 `contexts.trace.data`·`spans[].data`의 `http.request.header.cookie.`·`http.request.header.set_cookie.` suffix에서 제거하며, 이 표현 비교를 일반 secret 값이나 입력 bag key로 확장하지 않습니다. descriptor로 복사한 lazy stack accessor는 오류 사본에서 `undefined`가 되어 SDK 송신 전부터 frames가 사라질 수 있으므로, telemetry 오류 사본은 stack 문자열을 own data property로 지정해 진단을 보존하고 공개 오류는 그대로 둡니다. 두 telemetry suite의 `type`/`id` 객체·실제 envelope/trace ID 양성 검사와 SDK 송신 전후 stack 비교는 위 격리 명령으로 실행합니다.

#### `apps/visual-web`

| 변수 | 설명 | 필수 |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase 웹 API 키 | 필수 |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Firebase 프로젝트 ID | 필수 |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Firebase 인증 도메인 | 필수 |
| `FIREBASE_CLIENT_EMAIL` | Firebase Admin SDK 클라이언트 이메일 | 필수 |
| `FIREBASE_PRIVATE_KEY` | Firebase Admin SDK 비공개 키 | 필수 |
| `NEXT_PUBLIC_GRAPHQL_URL` | 브라우저용 GraphQL API 엔드포인트 URL | 필수 |
| `GRAPHQL_INTERNAL_URL` | SSR/서버 사이드용 내부 컨테이너 GraphQL API URL (Docker Compose 환경에서 사용) | 선택 |
| `NEXT_PUBLIC_BASE_URL` | 서비스 베이스 URL | 필수 |
| `NEXT_PUBLIC_INFRA_ENV` | 인프라 환경 식별자 (`local` 설정 시 Firebase emulator 연동) | 선택 |
| `FIREBASE_AUTH_EMULATOR_HOST` | Firebase Auth 에뮬레이터 호스트 주소 (`localhost:9099`) | 선택 |
| `SENTRY_AUTH_TOKEN` | Sentry 소스맵 업로드 토큰 | 선택 |

## 개발 서버 실행

전체 워크스페이스를 함께 실행합니다.

```bash
pnpm dev
```

앱별로 실행하려면 필터를 사용합니다.

```bash
pnpm --filter graphql-api dev   # http://localhost:4000
pnpm --filter service-web dev   # http://localhost:3000
pnpm --filter admin-web dev     # http://localhost:3001
pnpm --filter visual-web dev    # http://localhost:3002
```

직접 실행할 때 `.env.sample`의 `CURSOR_SIGNATURE_SECRET` 로컬 전용 고정값을 `.env` 또는
`.env.local`에 유지합니다. 기존 파일의 값이 비어 있다면 이 값을 채워야 합니다. 같은 값을
유지하면 API 프로세스를 재시작해도 이미 발급한 페이지 커서를 사용할 수 있습니다.
운영에는 이 공개된 로컬 값을 사용하지 말고 별도의 무작위 비밀값을 설정합니다. API는
모든 환경에서 키 누락·빈 값·공백만 있는 값을 요청 처리 전에 거절하며 운영 기본값은 없습니다.

로컬 개발 명령은 투표 IP 해시에 쓰는 `VOTE_IP_SALT`가 없으면 Compose와 같은 `local-salt`를 사용합니다.
기존 `.env` 또는 `.env.local`에 `VOTE_IP_SALT=`가 남아 있다면 해당 줄을 삭제하거나 로컬 전용 값을 지정합니다.
운영에서는 배포 환경에 별도의 무작위 비밀값을 설정해야 하며, 누락되거나 비어 있으면 API 초기화가 실패합니다.

## 로컬 개발 환경 (Docker Compose)

Docker Compose로 웹 애플리케이션과 데이터베이스, 에뮬레이터 같은 인프라 서비스를 컨테이너 환경에서 실행할 수 있습니다.

### 사전 요구사항

- Docker 및 Docker Compose
- pnpm `>= 10`

### 실행 순서

1. **환경 변수 파일 생성**:
   각 앱 디렉토리 아래에 있는 `.env.sample`을 `.env.local`로 복사합니다.
   ```bash
   cp apps/graphql-api/.env.sample apps/graphql-api/.env.local
   cp apps/service-web/.env.sample apps/service-web/.env.local
   cp apps/admin-web/.env.sample apps/admin-web/.env.local
   cp apps/visual-web/.env.sample apps/visual-web/.env.local
   ```

   GraphQL 개발 서버의 파일 우선순위는 직접 실행할 때와 같습니다(외부 환경변수 →
   `.env.local` → `.env`). Compose의 `environment`에 명시된 DB·에뮬레이터 연결값은
   프로세스 환경변수로 전달되므로 파일보다 우선합니다. `.env.local`의 나머지 값은
   `env_file`로 전달하며, 여기에 없는 값은 개발 로더가 `.env`에서 보충합니다.

2. **서비스 실행**:
   `pnpm local:up` 명령으로 모든 컨테이너를 백그라운드에서 실행합니다.
   ```bash
   pnpm local:up
   ```
   실행되는 서비스와 로컬 포트는 다음과 같습니다.
   - `postgres`: 5432 (PostgreSQL)
   - `mongo`: 27017 (MongoDB)
   - `firebase-auth`: 9099 (Firebase Auth 에뮬레이터)
   - `graphql-api`: 4000 (GraphQL API 서버)
   - `service-web`: 3000 (사용자 서비스 웹)
   - `admin-web`: 3001 (어드민 웹)
   - `visual-web`: 3002 (비주얼 웹)

3. **데이터베이스 준비·갱신**:
   `pnpm local:bootstrap`은 빈 DB에 스키마를 만들고, 이후에는 미적용 Drizzle migration만 적용합니다. 반복 실행해도 기존 데이터와 migration 이력을 보존합니다. 기존 스키마나 이력이 호환되지 않으면 진단과 함께 중단하며 자동으로 삭제하거나 baseline하지 않습니다.
   ```bash
   pnpm local:bootstrap
   ```
   전체 삭제가 필요한 경우에만 `pnpm local:reset --confirm-delete-local-data`를 사용합니다. 이 명령은 대상 호스트·포트·DB와 삭제 범위를 먼저 표시하고, `public`의 모든 객체·데이터와 `drizzle` migration 이력을 삭제한 뒤 스키마를 다시 만듭니다. 삭제 옵션이 없으면 실행하지 않습니다. reset 이후 migration이 실패해도 삭제한 데이터는 복구되지 않습니다. 두 명령은 로컬 호스트의 `darun` DB만 허용합니다.

   회귀 검사는 기존 개발 DB와 분리된 빈 PostgreSQL 서버에서만 실행합니다. `bootstrap_fixture` 사용자와 `darun` DB를 만들고 `LOCAL_BOOTSTRAP_TEST_DATABASE_URL`을 지정한 뒤 `pnpm --filter graphql-api exec vitest run __tests__/bootstrapLocal.pg.test.ts`를 실행합니다. 검사는 일반 준비·재실행·migration 실패·명시 reset을 비교하며, 비어 있지 않은 DB는 거절하고 자신이 만든 스키마만 정리합니다.

4. **접속 확인**:
   브라우저로 아래 주소에 접속해서 정상 작동하는지 확인합니다.
   - 사용자 웹: http://localhost:3000
   - 어드민 웹: http://localhost:3001
   - 비주얼 웹: http://localhost:3002
   - GraphQL API: http://localhost:4000/graphql

5. **테스트**:
   - 단위 테스트 실행: `pnpm test`
   - E2E 테스트 실행: `pnpm --filter service-web e2e`

Compose는 `INFRA_ENV=local` API에만 로컬 커서 키 기본값을 제공합니다. Compose 호출 환경의
`CURSOR_SIGNATURE_SECRET` 또는 루트 `.env` 값으로 재정의할 수 있으며, 이 `environment`
설정이 API의 `env_file`보다 우선합니다. 재시작 사이에 키를 바꾸면 이전 커서는 유효하지 않습니다.
초기 데이터 준비 뒤에는 빈 DB의 `{ __typename }` 성공만 확인하지 말고, 실제 상품이 있는
`productsByCategory(slug: "실제-카테고리-slug", first: 1)`에서 `edges { node { id } cursor }`와
`pageInfo { hasNextPage endCursor }`를 조회합니다. API를 재시작한 후 같은 카테고리의
`after`에 `endCursor`를 전달해 다음 상품이 조회되는지 확인합니다.

## 검색 결과가 없었던 검색어 분류

관리자 **운영 → 검색 결과 0건**에서 한국 시간 기준 시작일과 종료일을 선택합니다. 화면에 나온 SQL을 서비스의 PostHog 프로젝트에서 실행하고 `repeated` 열의 값만 한 줄에 하나씩 붙여 넣습니다. 예를 들어 `["2026-12-01","2026-12-07","팀 위키",0,3]`은 1일부터 7일까지 ‘팀 위키’로 검색해 결과가 없었던 횟수가 3회라는 뜻입니다. 결과가 없으면 빈칸으로 두고, 10,000행을 넘으면 기간을 줄여 다시 조회합니다. 원문별로 두 번 이상인 검색만 가져오며 사용자 식별자나 개별 이벤트는 가져오지 않습니다.

집계는 PostHog에 도착한 `search_performed`만 포함합니다. 분석 설정이 없거나 수집이 차단된 검색은 집계되지 않습니다. 집계를 다시 읽으면 화면의 횟수를 교체합니다. **대조 및 분류**에서 공개 서비스를 연결하면 검색어 보강 후보, 연결 없이 저장하면 취재 후보입니다. 같은 검색어는 마지막으로 저장한 분류만 남습니다. 서비스가 삭제돼도 보강 후보는 남습니다. 동의어 사전이나 조사 작업은 바뀌지 않습니다.

배포 순서는 `0076_search_candidates` 적용 → GraphQL API → 관리자 웹입니다. 격리 로컬 `darun_search_candidates` DB의 주소를 `SEARCH_CANDIDATES_TEST_DATABASE_URL`로 지정하고 `pnpm --filter graphql-api exec vitest run __tests__/searchCandidates.pg.test.ts`로 권한과 저장·재분류를 검증합니다.

### 공식 주소 검색과 제보

검색창에 `https://` 또는 `http://`로 시작하는 주소를 넣거나 검색 결과가 없을 때 공식 주소를 확인합니다. 검색창에 입력한 주소는 페이지 URL에 남기지 않으므로 새로고침하거나 다른 탭에서 열면 다시 입력해야 합니다. 공개 서비스의 공식 링크만 대조하며, `www.`가 있든 없든 같은 사이트로 보고, 같은 도메인의 다른 주소는 구분해 표시합니다. 링크 역할이 생기기 전에 등록한 링크 중 제목이 「공식 홈페이지」인 것은 migration `0082`가 공식 링크로 채웠고([ADR](docs/adr/2026-12-22-official-link-role-backfill.md)), 그 밖의 역할 없는 링크는 편집자가 공식 링크로 지정해야 검색됩니다.

일치하는 주소가 없으면 조사 시 경로가 바뀌지 않는 공개 도메인 주소를 제보할 수 있습니다. 검색 매개변수나 경로 끝의 `/`가 있으면 이를 뺀 주소를 다시 확인합니다. `play.google.com`은 `id`가 있는 앱 상세 주소만 제보할 수 있으며, 이때는 `id` 매개변수만 남깁니다. 같은 주소의 미처리 제보는 한 건으로 남습니다. 관리자는 `/products/new`에서 **독자가 제보한 주소 보기**를 열어 기존 서비스와 대조하고, 필요한 경우 **조사 요청**을 누릅니다. **검토 완료**는 조사나 발행 없이 제보를 삭제합니다.

DB 마이그레이션 → API → 웹 순으로 적용합니다. 격리 로컬 `darun_product_candidates` DB의 주소를 `PRODUCT_CANDIDATES_TEST_DATABASE_URL`로 지정하고 `pnpm --filter graphql-api exec vitest run __tests__/existingProductCandidates.pg.test.ts`로 공개 범위와 동시 제보를 확인합니다.

## 로컬 MongoDB Search

실제 `$search`를 실행하려면 기본 Compose 파일에 검색용 설정을 함께 적용합니다.
Docker Engine 28.0.0 이상과 Compose 2.24.4 이상이 필요합니다. 검색 MongoDB는 호스트의 `127.0.0.1:27017`에서
접속할 수 있으며, 기존 `mongo-data`와 분리된 볼륨에 문서와 인덱스를 저장합니다.
같은 Compose 프로젝트에서 전환하면 MongoDB 컨테이너가 교체되며 기존 볼륨의 데이터는 보존됩니다.

```bash
docker compose -f docker-compose.yml -f docker-compose.search.yml up -d --wait --wait-timeout 180 mongo &&
  docker compose -f docker-compose.yml -f docker-compose.search.yml exec -T mongo \
    mongosh 'mongodb://darun:darun@127.0.0.1:27017/darun?authSource=admin&directConnection=true' \
    --quiet --file /opt/darun/prepare-local-search.js &&
  docker compose -f docker-compose.yml -f docker-compose.search.yml up -d --wait --wait-timeout 180 &&
  pnpm local:bootstrap
```

초기화는 `searchableProducts` 컬렉션과 `searchable_products_index`를 준비하고 실제 `$search`가
실행될 때 성공합니다. 다시 실행해도 기존 문서를 유지하며, 기존 인덱스가 현재 코드가 검색하는
필드를 모두 포함하지 않으면 매핑을 갱신합니다. 인덱스가 준비되지 않으면 초기화 명령이 오류로
종료됩니다. 준비가 끝난 뒤 `searchProducts: []`는 일치하는 문서가 없다는 뜻입니다.
새 문서가 검색에 표시되기까지는 인덱스 반영 시간이 걸릴 수 있습니다.

색인의 이전 이름 검색은 `previousNames` 필드를 사용합니다. 기존 배포의 정적 mapping에 이 필드가 없으면
색인은 현재 이름·요약·본문·태그·카테고리만으로 검색하고 이전 이름 일치만 생략합니다. 배포 후
`searchable_products_index`가 `previousNames` 문자열을 검색하도록 mapping을 갱신해야 색인의 이전 이름
검색이 켜집니다. 정확히 같은 이전 이름은 mapping과 상관없이 아래의 PostgreSQL 조회로 찾습니다. 운영 index
mapping 변경은 배포에서 자동 실행하지 않습니다.

색인에서 일치하는 공개 서비스가 하나도 없으면 PostgreSQL에서 이름·slug·이전 이름의 부분 일치로 한 번 더
찾습니다. 색인 결과가 있으면 이름·slug·이전 이름이 검색어와 같은 서비스만(띄어쓰기 차이는 무시)
PostgreSQL에서 찾아 색인 결과에 없는 것을 더합니다. 이름이나 이전 이름으로 찾은 서비스가 있으면 API 로그에
`Product search index missed registered names`를 남깁니다. 색인 검색은 slug를 보지 않으므로 slug로만 찾은 서비스는
세지 않습니다. 발행이나 이름 변경이 아직 색인되지 않았을 때와, 색인 검색의 기본 20건 한도 밖으로 밀린 서비스를
더했을 때도 남을 수 있습니다. 이 경고가 계속 나오면 색인이 비었거나 `searchable_products_index`가 없는 상태일 수
있으므로 색인을 먼저 확인하고 복구합니다.
요약·본문·태그·카테고리 검색은 색인만 사용합니다.

로컬 관리자에서 테스트 상품을 발행하고 이름, 본문, 태그에 서로 다른 검색어를 넣은 뒤 아래의
`pnpm local:sync-search`를 실행합니다. 각 검색어로 다음 GraphQL 요청을 보내 같은 상품의 `slug`가
나오는지 확인합니다. 일치하지 않는 검색어에는 빈 배열이 반환됩니다. 고정 fixture를 사용하려면
[서비스 웹의 격리 E2E 실행 절차](apps/service-web/tests/README.md#1-compose-모드-권장)를 사용합니다.

```bash
curl --fail-with-body http://127.0.0.1:4000/graphql \
  -H 'Content-Type: application/json' \
  --data '{"query":"query($query: String!) { searchProducts(query: $query) { slug } }","variables":{"query":"테스트 상품 검색어"}}'
```

검색 환경을 중지하려면 두 파일을 지정해 `docker compose -f docker-compose.yml -f docker-compose.search.yml down`을
실행합니다. 이후 `pnpm local:up`으로 실행하면 기존 일반 MongoDB 볼륨을 다시 사용합니다.

### 로컬 상품의 검색 문서 동기화

로컬 관리자에서 상품을 발행하거나 공개된 내용을 수정한 뒤, 호스트에서 다음 명령을 실행합니다.
먼저 위의 MongoDB Search 절차를 완료합니다. 검색 문서 저장만 확인할 때는 일반 개발 환경의
`pnpm local:up`과 `pnpm local:bootstrap`도 사용할 수 있습니다. 검색용 설정을 적용한 상태에서는
같은 Compose 파일 조합을 계속 사용합니다.

```bash
INFRA_ENV=local \
DATABASE_URL=postgresql://darun:darun@127.0.0.1:5432/darun \
MONGODB_URI=mongodb://darun:darun@127.0.0.1:27017/darun \
pnpm local:sync-search --limit 50
```

명령은 due search intent를 최대 50개 처리하고 종료합니다. `--limit`은 1~100이며 기본값은 50입니다.
`--watch`를 명시하면 배치 종료 후 5초마다 다시 확인하며, Ctrl+C 또는 SIGTERM으로 종료합니다.
기존 worker의 dispatch 예약·claim·lease·revision 검증을 사용하므로 중복 실행은 완료 작업을 다시 적용하지 않고,
이전 revision이 새 검색 문서를 덮어쓰지 않습니다. 번역·LLM 작업과 AWS 큐는 실행하지 않습니다.

`INFRA_ENV=local`, `DATABASE_URL`, `MONGODB_URI`를 모두 명시해야 하며 `.env` 파일은 읽지 않습니다.
두 대상 모두 IP literal `127.0.0.1`의 `darun` DB만 허용합니다.
DNS 호스트명·IPv6·여러 호스트·SRV·query·fragment는 연결 전에 거절합니다.
Mongo는 단일 직접 연결과 Compose의 `admin` 인증 DB를 사용합니다.
접속 문자열과 자격 증명은 출력하지 않습니다.

출력 JSON의 `processed`와 각 intent의 ID·revision·status·시도 횟수로 결과를 확인합니다.
`exhausted`는 마지막 시도가 중단된 채 만료돼 이번 확인에서 실패로 확정한 작업 수입니다.
한 번 실행에서 처리한 intent가 `failed`이거나 `exhausted`가 1 이상이면 종료 코드는 1입니다. 실패는 기존 retry budget과 60초 대기 뒤
다음 실행에서 재시도하며, 예산이 소진된 작업은 관리자에서 원인을 확인한 뒤 명시적으로 재시도합니다.
`processed: 0`은 현재 처리할 due intent가 없다는 뜻이며 전체 동기화 완료를 뜻하지 않습니다.
로컬 PostgreSQL에서 다음 읽기 전용 조회로 대기·실패·lease 상태를 확인할 수 있습니다.

```sql
SELECT id, product_id, source_revision, status, attempt_count, retry_after, lease_until
FROM product_content_sync_intents
WHERE kind = 'search'
ORDER BY created_at;
```

Mongo의 `darun.searchableProducts`에서 같은 `productId`와 `sourceRevision`의 문서를 확인한 뒤 검색을 실행합니다.
실제 `$search`를 실행하려면 위의 MongoDB Search 설정과 인덱스 준비가 필요합니다.

회귀 검사는 개발 DB와 분리된 빈 PostgreSQL·Mongo의 `darun` DB에만 실행합니다.
`LOCAL_SEARCH_SYNC_TEST_DATABASE_URL`과 `LOCAL_SEARCH_SYNC_TEST_MONGODB_URI`를 지정하고
`pnpm --filter graphql-api exec vitest run __tests__/localSearchSync.pg.test.ts`를 실행합니다.
Mongo fixture도 Compose처럼 `admin`에 인증 사용자를 생성하고 URI에 해당 자격 증명을 지정합니다.
기존 테이블·컬렉션이 있으면 거절하며 자신이 만든 스키마·검색 컬렉션만 정리합니다.

### 로그 확인 및 서비스 종료

- 컨테이너 로그 확인: `pnpm local:logs`
- 컨테이너 종료 및 삭제: `pnpm local:down`

## 프로덕션 배포

기능 개발이나 버그 수정을 완료하면 다음 흐름을 거쳐 프로덕션 환경에 배포합니다.

1. **코드 병합**:
   작업 브랜치에서 개발을 마치면 `trunk` 브랜치로 squash merge합니다.

2. **자동 품질 검사 (품질 게이트)**:
   `trunk` 브랜치에 병합되거나 코드가 푸시되면 GitHub Actions가 품질 검사를 실행합니다.
   검사 순서: `lint` → `typecheck` → `test`
   Production Deploy는 push·workflow_dispatch·repository_dispatch 모두 해당 실행의 `github.sha`를 quality와 deploy에서 동일하게 checkout합니다. quality는 저장소 루트의 세 검사를 실행합니다. typecheck와 test는 Turbo 로그의 패키지·작업 목록으로 공유 라이브러리의 수집 범위를 확인하고, lint는 루트에서 한 번 실행하는 oxlint 출력의 검사 파일 수로 확인합니다. quality가 실패하거나 취소되면 `needs: quality`에 의해 migration과 SST 배포 job은 실행되지 않습니다. 별도 PR workflow나 과거 revision의 성공으로 이 검사를 대체하지 않습니다.
   GraphQL 변경은 TypeGraphQL 선언에 canonical 공개 타입 이름을 명시해 번들러의 클래스명 변경이 API 이름에 반영되지 않게 합니다. Node.js 26에서 `pnpm --filter graphql-api build:lambda` 다음 `pnpm --filter graphql-api verify:lambda`를 실행합니다. 검증은 임시 RSA·검증 전용 환경과 네트워크 연결 차단 아래 7개 배포 handler를 초기화하고, 배포와 같은 decorator metadata·minify 설정의 전체 resolver schema와 저장 SDL이 일치하는지 확인합니다. codegen 설정이 수집하는 libs 및 admin/service/visual 앱의 모든 operation·fragment를 두 schema에 검증한 뒤 health query만 실행하며, DB 연결·업무 mutation·worker 실행은 하지 않습니다. 문서는 앱 모듈을 실행하지 않고 정적으로 추출하며, 일치하는 파일의 문서 파싱 오류도 생략하지 않고 실패로 처리합니다. SDL 갱신이 필요하면 `pnpm --filter graphql-api verify:lambda -- --emit-schema`로 생성하고 `pnpm --filter @darun/provider-graphql codegen`으로 저장 SDL의 실제 문서 검증과 생성 타입 갱신을 완료합니다.

3. **배포 실행**:
   품질 검사를 모두 통과하면 백엔드 리소스가 자동으로 배포됩니다.
   저장소의 수동 배포 명령은 `pnpm --filter graphql-api run deploy`입니다. `INFRA_ENV=prod`, `RUNNING_ENV=prod`, `DATABASE_URL`을 실행 환경에 설정해야 합니다. `NODE_ENV=test` 환경에서는 migration이 실행되지 않으므로 배포 명령이 이를 거절합니다. CI와 수동 명령 모두 일회성 cutover 변수를 요구하지 않습니다. 비밀 값은 로그나 명령 이력에 남기지 않습니다.

   수동 명령은 환경 확인 → `check:migrations` → `build:lambda` → `verify:lambda` → `predeploy:prod` → SST 순서로 실행합니다. `check:migrations`는 최상위 SQL 파일과 journal 항목을 양방향으로 대조한 뒤 스키마와 migration 스냅샷의 일치를 검사합니다. CI와 수동 명령이 공유하는 `predeploy:prod`는 prod 환경을 다시 확인한 뒤 `migrate`로 journal의 pending SQL을 실제 적용합니다. 어느 단계든 실패하면 이후 migration 또는 SST를 호출하지 않습니다. CI는 quality 성공 후 Lambda build/verify와 이 공통 단계를 거쳐 배포합니다.

   migration 실패 시 오류와 DB 상태를 확인하고 후속 migration 등으로 원인을 해결한 뒤 같은 명령을 다시 실행합니다. 이미 적용된 SQL을 수정하거나 journal을 지우지 않습니다. migration 성공 뒤 SST가 실패한 경우에도 같은 명령으로 재실행하며 이미 기록된 migration은 다시 적용하지 않습니다. 이 명령은 자동 rollback이나 실행 간 직렬화를 제공하지 않으므로 수동 실행은 다른 운영 배포가 진행 중이지 않을 때 수행합니다.
   이때 `RUNNING_ENV=prod` 값은 Sentry 환경 분류와 Cloudinary 업로드 폴더 규칙에 영향을 주므로 그대로 유지해야 합니다.

`migrate`는 새 SQL이나 baseline 이력을 쓰기 전에 기록된 timestamp와 현재 SQL의 SHA-256을 대조합니다.
기존 SQL 변경, 중복 timestamp, journal에 없는 이력(NULL 포함), 중간 이력 누락은 실행을 중단합니다.
오류에 표시된 migration tag를 기준으로 원래 SQL과 적용 이력을 읽기 전용으로 확인하고 원본 SQL을 복구합니다.
기록된 hash를 자동 보정하거나 이력을 삭제하지 않습니다. 적용 후에도 hash와 전체 journal 기록을 검증합니다.

### 기존 DB의 초기 migration 기준 등록

일반 `migrate`는 기존 테이블을 발견해도 초기 migration을 자동으로 기록하지 않습니다.
이력이 없는 기존 DB는 배포·다른 migration·DDL 작업을 중지한 유지보수 시간에 먼저 구조를 확인합니다.
초기 SQL을 실제 적용한 빈 DB는 별도 기준 등록이 필요하지 않습니다.

기존 구조를 초기 migration으로 등록하려면 대상 `DATABASE_URL`을 안전하게 설정한 뒤
`pnpm --filter graphql-api run migrate --baseline-initial`을 명시적으로 실행합니다.
이 명령은 초기 snapshot의 모든 테이블·컬럼 타입·NULL 허용·기본값·PK·unique·FK·인덱스를
PostgreSQL catalog와 읽기 전용으로 비교합니다. 요구하는 구조가 없거나 다르면 차이만 출력하고
baseline 이력을 기록하지 않습니다. 검증을 통과하면 초기 SQL의 hash와 timestamp를 기록한 뒤
후속 migration을 정상 적용합니다. 이미 이력이 있는 DB에서는 이 옵션을 거절하며 이력을 고치지 않습니다.
기준 등록 후에는 일반 `pnpm --filter graphql-api run migrate`를 사용합니다.

불일치한 DB를 이 명령으로 자동 보정하지 않습니다. 출력된 차이를 초기 SQL·snapshot과 대조하고
별도 검토된 복구 절차로 해결한 뒤 다시 검증합니다. 적용된 SQL이나 journal을 수정하지 않습니다.
후속 migration 실패는 이미 검증·기록한 초기 기준을 취소하지 않으므로 오류를 해결한 뒤 일반 명령으로 재실행합니다.

로컬 회귀는 빈 전용 `darun_migration_baseline` DB를
`MIGRATION_BASELINE_TEST_DATABASE_URL`로 지정하고
`pnpm --filter graphql-api exec vitest run __tests__/migrationBaseline.pg.test.ts`로 실행합니다.
각 테스트는 자체 DB를 생성·삭제하며 지정한 DB의 테이블은 변경하지 않습니다.
PR CI의 PostgreSQL 필수 검사에서도 skip 없이 같은 회귀를 실행합니다.

### 운영 배포 직렬화·재실행·rollback

Production Deploy의 `deploy` job은 트리거·브랜치·revision과 무관하게 고정 `prod-graphql` concurrency group을 사용합니다. 잠금은 revision 확인부터 migration·SST 배포와 향후 같은 job에 추가되는 후속 검증까지 유지합니다. 새 요청은 실행 중인 배포를 취소하지 않습니다. GitHub concurrency는 FIFO가 아니며 대기 중인 요청은 더 새로운 요청으로 대체될 수 있습니다.

잠금을 얻은 뒤 `scripts/deployment-guard.mjs`가 GitHub API로 현재 trunk SHA를 다시 읽습니다. push와 repository_dispatch는 실행 SHA가 최신 trunk와 다르면 `Skip stale deployment`를 기록하고 설치·운영 자격 증명 설정·migration·SST 단계를 건너뜁니다. 수동 실행과 재실행도 기본적으로 같은 정책을 사용합니다. API 조회 실패는 배포를 중단합니다. 확인 뒤 trunk가 전진해도 다음 배포는 같은 잠금이 풀린 뒤 시작하므로, 먼저 시작한 배포가 나중에 완료한 배포를 덮어쓰지 않습니다.

실패한 최신 배포는 GitHub Actions에서 해당 실행을 재실행합니다. 이미 trunk가 전진했다면 과거 실행을 재시도하는 대신 최신 trunk에서 Production Deploy를 수동 실행합니다. 과거 revision을 의도적으로 배포할 때만 `workflow_dispatch`의 `allow_rollback`을 명시합니다. 예를 들어 `gh workflow run Deploy.yaml --repo croco-dev/darun --ref <보호된-배포-workflow가-포함된-ref> -f allow_rollback=true`로 요청합니다. 선택한 ref에 이 직렬화·revision 확인 workflow가 포함되어 있어야 하며, 도입 전의 workflow를 직접 실행하지 않습니다. 더 오래된 코드로 복구해야 하면 현재 workflow를 유지한 revert commit을 만들어 정상 검증·병합 경로를 거칩니다. rollback도 선택된 SHA의 quality를 통과해야 하며 DB migration을 되돌리지 않으므로, 이전 코드와 이미 적용한 schema의 호환성을 먼저 확인합니다. 이후 최신 자동 배포는 rollback을 다시 대체할 수 있습니다.

이 정책 도입 전에 이미 실행 중인 구 workflow는 새 잠금을 사용하지 않습니다. 최초 전환 시 기존 migration·배포가 종료됐는지 확인하고, 진행 중인 migration을 수동 취소하지 않습니다. 이 잠금은 GitHub Actions 밖의 직접 AWS CLI 실행에는 적용되지 않습니다.

`node --test scripts/deployment-guard.test.mjs`는 실제 guard subprocess로 최신·오래된 세 이벤트, 명시적 rollback과 API 실패를 검증합니다. PR의 Deployment guard CI는 운영 설정에서 concurrency 정책을 읽어 실행별 별도 group에 두 합성 배포를 요청합니다. 운영 자격 증명 없이 시작·종료 시각을 artifact로 보관하고, 두 요청이 취소 없이 끝나며 임계 구간이 겹치지 않아야 성공합니다.

### 배포 후 GraphQL 응답 확인과 실패 대응

운영 workflow는 실제 배포 대상으로 선택된 revision의 SST 성공 후 `node scripts/verify-deployment.mjs`를 필수 실행합니다.
오래된 revision을 건너뛰면 응답 검사도 건너뛰며, 검사는 같은 `prod-graphql` 잠금이 유지되는 deploy job 안에서 실행합니다.
[SST가 성공한 배포의 출력을 기록하는 `.sst/outputs.json`](https://sst.dev/docs/reference/config/#run)의
`api` URL에 `/graphql`을 붙이며 URL이나 출력 파일 전체를 로그에 남기지 않습니다.
`query { __typename }`로 초기화를, `query { categories(first: 1) { id } }`로 DB 읽기를
각각 확인합니다. HTTP 200, GraphQL 오류 부재, 예상 data 구조를 모두 요구하며 빈 categories는 정상입니다.
두 검사를 모두 수행하므로 초기화 성공과 DB 조회 실패를 별도로 확인할 수 있습니다.
각 검사는 최대 3회, 요청·응답 본문 수신을 포함한 회당 10초 제한, 재시도 간격 2초,
응답 64KiB 제한을 사용합니다. redirect는 따르지 않으며 하나라도 끝내 실패하면 job이 실패합니다.

JSON 로그의 `revision`, UTC `time`, `probe`, `attempt`, HTTP `status`, UUID 형식의
`requestId`, 정제된 `result`를 확인합니다. 응답 본문·GraphQL 오류 문구·조회된 ID·자격 증명은
출력하지 않습니다. `initialization: ok`만으로 DB가 정상이라고 판단하지 않습니다.
검사 실패는 이미 적용된 migration이나 SST 배포를 자동으로 되돌리지 않습니다.
기록된 revision·시각·request ID를 같은 시간대의 Lambda 로그와 대조해 일시적 라우팅 지연인지,
초기화 예외인지, DB 조회 실패인지 확인합니다. 일시 장애 복구 뒤 동일 revision의 출력을 사용해
검사만 다시 실행할 수 있습니다. 로컬에서는 해당 revision의 checkout에서 `GITHUB_SHA=<40자리 revision> node scripts/verify-deployment.mjs`를 사용합니다.
출력 파일은 스크립트와 같은 checkout의 `apps/graphql-api/.sst/outputs.json`으로 고정하며 임의 경로 인자를 받지 않습니다.
재배포가 필요하면 검증을 통과한 revision으로 workflow를 다시 실행합니다. rollback은 현재 DB 스키마와
이전 코드의 호환성을 먼저 확인한 뒤 승인된 배포 절차로 수행하며, 이미 적용된 SQL 이력을 수정하지 않습니다.

`node --test scripts/verify-deployment.test.mjs`는 격리 HTTP 서버와 임시 SST 출력으로 성공·빈 결과·
HTTP/GraphQL 오류·잘못된 JSON/data·timeout·재시도·로그 정제를 검사하고 실패 시 명령 종료 코드도 확인합니다.
HTTP는 이 로컬 fixture의 loopback 주소에만 허용하고 실제 배포 URL은 HTTPS를 사용합니다.
운영 배포나 실제 DB 데이터를 사용하는 검사는 아닙니다.

## 비동기 작업 복구

SST의 `JobRecoveryTick`은 `CronV2`로 매분 번역·AI 소개·리서치·상품 콘텐츠 동기화 작업의 복구 handler를 실행하며, 네 작업 큐에 대한 `sqs:SendMessage` 권한과 큐 URL을 전달합니다. 배포 출력의 `jobRecoveryScheduleArn` ARN으로 생성된 스케줄을 확인할 수 있습니다. 번역 결과는 작업 행을 잠근 뒤 lease를 다시 확인한 같은 트랜잭션에서만 저장합니다. 동일 대상·종류·언어의 활성 번역 작업은 중복 생성하지 않으며, 번역·소개 작업은 logical job별로 최대 5회 시도합니다. 수동 재시도는 실패한 작업 이력을 보존하고 `retryOfJobId`로 연결한 새 logical job을 만듭니다.

격리 PostgreSQL 주소를 `W4_DATABASE_URL`에 지정하고 `W4_PG=1 pnpm --filter @darun/products-datasource exec vitest run src/__tests__/W4JobLeaseRecovery.pg.test.ts`로 lease 소유권과 만료된 실행의 확정 쓰기 거절을 검증합니다. 운영 DB를 이 회귀 검증에 사용하지 않습니다. 공개 GraphQL mutation 이름은 유지하며 내부 소개 생성 호환 alias는 사용하지 않습니다.

### SQS 실패 메시지 조사와 재전송

번역·AI 소개·리서치·상품 콘텐츠 동기화는 각각 전용 dead-letter queue(DLQ)를 사용합니다. Lambda에는 한 번에 메시지 하나를 전달합니다. Lambda가 성공 처리하지 못한 메시지는 원본 큐에서 5회 수신된 뒤 해당 DLQ로 이동합니다. 원본 큐 보존 기간은 4일, DLQ 보존 기간은 최초 원본 큐 등록 시점부터 14일입니다. 번역·소개·리서치 큐의 visibility timeout은 30분, 콘텐츠 동기화는 6분입니다.

1. GitHub Actions의 성공한 `Production Deploy` 실행에서 `Deploy` 단계의 SST 출력 `jobQueues`를 찾습니다. 직접 실행한 배포에서는 `apps/graphql-api/.sst/outputs.json`에도 같은 값이 있습니다. 해당 작업의 `source`와 `deadLetter`에서 URL·ARN·보존 기간·redrive 정책을 확인합니다. 현재 설정과 적재 상태는 각 URL로 아래 명령을 실행해 확인합니다. 원본 큐의 `RedrivePolicy`는 해당 DLQ ARN과 수신 상한 5를 설정하고, DLQ의 `RedriveAllowPolicy`는 짝이 맞는 원본 큐 ARN만 허용해야 합니다. DLQ의 현재 적재량과 처리 중인 메시지 수는 `ApproximateNumberOfMessages`와 `ApproximateNumberOfMessagesNotVisible`에 표시됩니다.

   ```bash
   aws sqs get-queue-attributes --profile darun --region ap-northeast-2 \
     --queue-url "$queue_url" --attribute-names All
   ```

2. 해당 Lambda의 CloudWatch 로그에서 `SQS job message failed`를 검색합니다. `queueArn`, `messageId`, `receiveCount`와 같은 호출의 예외를 대조합니다. 메시지 본문은 이 로그에 기록하지 않습니다. 포맷이나 식별자가 잘못된 메시지는 그대로 재전송해도 실패하므로 원인과 처리 대상을 먼저 확인합니다.
3. 원인을 해결한 뒤 재전송이 승인된 경우, 대상 DLQ의 메시지가 모두 다시 처리 가능한지 확인합니다. SQS redrive는 개별 메시지를 선택할 수 없고 아래 속도는 초당 처리량만 제한합니다. 이미 실행 중인 작업이 없는지 확인하고, SQS가 기록한 원본 큐로 초당 1개를 이동합니다.

   ```bash
   aws sqs list-message-move-tasks --profile darun --region ap-northeast-2 --source-arn "$dlq_arn"
   aws sqs start-message-move-task --profile darun --region ap-northeast-2 \
     --source-arn "$dlq_arn" --max-number-of-messages-per-second 1
   ```

4. 같은 `list-message-move-tasks` 명령으로 이동 상태를 확인하고 원본 큐와 Lambda 실패 로그, DB 작업 상태를 대조합니다. 새 SQS 메시지 ID가 발급되며 본문의 job 또는 intent ID로 같은 업무를 추적합니다. 실패가 재발하면 작업이 `RUNNING`인 동안 `cancel-message-move-task --task-handle "$task_handle"`로 남은 이동을 중지할 수 있습니다. 이미 이동한 메시지는 원본 큐에 남습니다.

SQS 수신 횟수와 DB 논리 작업의 시도 횟수는 별개입니다. 복구 스케줄이 같은 job을 새 메시지로 다시 전달할 수 있고, 완료된 job이나 intent는 같은 식별자로 다시 도착해도 기존 lease와 상태 검사로 업무 쓰기를 중복 적용하지 않습니다. 이미 최종 실패한 작업의 재실행은 해당 작업의 기존 재시도 절차를 사용합니다.

worker 코드를 되돌려야 하면 DLQ 선언을 포함한 현재 설정을 유지한 채 worker 변경을 되돌립니다. DLQ 도입 전 revision을 배포하면 기존 운영 DLQ와 허용 정책은 AWS에 남지만 원본 큐의 DLQ 연결은 해제됩니다. 직전 배포의 `jobQueues`에서 이전 DLQ를 찾으면 보존 기간이 끝날 때까지 남은 메시지를 조사할 수 있습니다. 재전송하려면 승인된 SST 설정으로 원본 큐와 이전 DLQ의 연결을 복원한 뒤 1단계에서 실제 `RedrivePolicy`가 이전 DLQ ARN을 가리키는지 확인합니다. [AWS StartMessageMoveTask](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_StartMessageMoveTask.html)

## 대안 목록 교체 검증

대안 목록 저장은 상품별 transaction advisory lock을 획득한 후 최신 목록을 읽고, 차집합 삭제·추가를 같은 트랜잭션에서 확정합니다. 유지된 행 ID는 보존하고 조회 캐시는 commit 후에만 비웁니다. 스키마 변경은 없습니다.

운영 DB 대신 전용 로컬 `darun_alternative_integrity` DB를 사용합니다. 아래 회귀는 실제 migration을 적용한 후 테스트 테이블 데이터를 비우고 실패 주입 trigger를 설치하므로 다른 작업과 DB를 공유하지 않습니다.

```bash
ALTERNATIVE_TEST_DATABASE_URL=postgresql://alternatives:isolated-only@127.0.0.1:55449/darun_alternative_integrity pnpm --filter graphql-api exec vitest run __tests__/alternativeReplacement.pg.test.ts
```

추가 실패 시 기존 행 ID까지 롤백되는지, 빈 목록을 포함한 병렬 교체가 한 요청의 전체 목록으로 수렴하는지, 변경 없는 요청의 쓰기 생략과 최신 DB 조회·commit 후 캐시 갱신을 검증합니다. 환경변수가 없으면 이 DB 전용 회귀는 건너뜁니다.

## AI 소개 후보의 근거와 출력 계약

소개 생성은 Writer/Reviewer 두 번의 구조화 응답을 검증합니다. 각 backed text는 `text`, `evidenceRefs`, `bullets`, `quote`, `link`를 모두 요구하며 미사용 값은 `[]`, `false`, `null`입니다. 새 생성은 직접 인용을 입증할 근거 계약이 없어 `quote:true`를 거절합니다. 근거에 없는 한자·가나와 한글 바로 뒤에 붙여 쓴 두 글자 이상의 영어 낱말(전부 대문자인 약어 제외)도 거절합니다. 섹션 문단과 추천 항목은 규칙에 어긋난 것만 빼고, 인용한 근거와 맞지 않는 링크는 링크만 뺀 뒤 뺀 개수를 작업의 완료 안내와 검토 창에 남깁니다. 도입·맺음·섹션 제목이 어긋나거나 섹션 문단이 하나도 남지 않으면 응답 전체를 거절하고 기존 재시도를 따릅니다. 기존 blockquote와 저장된 후보 HTML은 그대로 유지하며, schema·근거 ID 존재·LLM reviewer 결과를 사실성 인증으로 표시하지 않습니다. 근거가 적으면 짧은 소개와 빈 추천 목록을 허용합니다.

`pnpm eval:llm-content`는 기본 또는 `--mode=deterministic`에서 키가 있어도 원격 호출 0회이며 실제 모델 미실행을 명시합니다. `--mode=manual-live`만 승인된 합성 fixture로 기존 소개 Writer/Reviewer와 실제 TranslationProvider를 실행하고, 키가 없으면 SKIPPED로 보고합니다. 소개는 같은 문서 validator를 쓰되 모든 Feature 언급을 강제하지 않습니다. `writerResponse`·`reviewerResponse`는 호출 직후의 `rawContent`와 처리 `status`를 보존하고, `failureStage`는 실패한 단계를 표시합니다. 요청 실패는 원문 `null`, 빈 응답은 빈 문자열로 구분하며 JSON 파싱·문서 검증 실패에도 원문을 남깁니다. `writerDraft`·`finalDocument`에는 검증된 정규화 문서만 기록합니다. HRV·불확실성·비판·가격·브랜드/URL·HTML/Markdown·sparse/rich·injection·same-host 번역은 원문, 최종 번역, model/version, 형식 실패를 함께 출력해 사람이 비교합니다. 형식 통과나 근거 ID 존재는 의미 합격이 아니며 golden 영어 문장, 운영 데이터, telemetry, LLM judge는 사용하지 않습니다. 로컬 transport 스텁으로 실제 Provider와 보고 출력을 검증하려면 `pnpm test:eval-llm-content`를 실행합니다. 이 명령은 키·DB·외부 LLM 요청 없이 `node:test` 회귀를 skip 없이 실행하고, assertion 실패 시 0이 아닌 종료 코드를 반환합니다. 루트 `pnpm test`는 이 회귀가 성공한 뒤 workspace 테스트를 실행하며, PR CI도 같은 명령을 별도 필수 단계로 실행합니다. 실제 모델을 호출하는 `manual-live` 평가는 자동 실행하지 않습니다.

생성 snapshot은 PostgreSQL의 fresh transaction 조회와 하나의 순수 projector를 사용합니다. 선택된 8종 근거의 전체 LLM 입력(링크 `displayText` 포함)을 v2로 해시하고 `evidence_hash_version`에 저장합니다. 근거 조회 오류는 retryable `EVIDENCE_READ_FAILED`이며 정상 빈 근거로 처리하지 않습니다. 미적용 legacy 후보는 현재 선택 링크가 없고 v1 전체 hash와 본문 base hash가 일치할 때만 적용합니다. 링크가 있거나 hash/version을 확인할 수 없으면 `STALE_CANDIDATE`로 거절하고 다시 생성해야 합니다. 과거 applied 후보는 현재 본문을 다시 쓰거나 재해시하지 않고 과거 적용 사실만 반환합니다.

후보 적용은 Product 행을 먼저 잠근 뒤 job을 다시 읽어 잠그고, 같은 PostgreSQL transaction에서 fresh projector의 hash를 비교해 저장된 `candidateHtml`과 `appliedAt`을 기록합니다. Product/Feature/Tag/Link/Screenshot/Flow 및 step 변경과 `seed:categories`의 Product 갱신은 공통 Product mutex를 사용합니다. 공통 mutex는 Product 행 잠금 전에 transaction-scoped Category membership advisory gate를 공유 모드로 획득하고, Category 수정은 같은 gate를 독점 모드로 획득한 뒤 owner 집합을 확정합니다. 새 Product 삽입도 공유 gate를 사용하며 Research 등록은 기존 job 행 잠금 다음, Category 공유 read와 Product 삽입 전에 진입합니다. 따라서 미commit 연결·해제는 Category 수정과 직렬화되고, 행 잠금은 기존 Product-first → Category 순서와 Category 근거의 공유 잠금을 유지합니다. Category label 변경은 확정된 모든 owner의 fresh before/after·revision·검색 intent와 한 번에 commit하며 어느 checkpoint가 실패해도 함께 rollback합니다. timestamp-only/no-op은 revision을 만들지 않고 Category-only 변경은 기존 번역 intent·job·영어와 provenance를 보존합니다. `STALE_CANDIDATE`는 GraphQL `errors.extensions.code`로 전달하고, `alreadyApplied: true`는 현재 본문이 아닌 과거 적용 사실입니다. 이미 적용한 후보는 본문·상태·후보 HTML이 이후 바뀌어도 다시 적용하거나 후처리하지 않습니다. 발행된 내용의 실제 변경은 같은 transaction에서 revision과 독립 검색·번역 intent를 기록합니다.

관리자는 `/products/{slug}?descriptionJobId={jobId}` 또는 LLM 작업 목록의 후보 링크로 저장된 소개 HTML을 다시 열 수 있습니다. 다른 Product의 후보는 거절하며, 3분 polling 종료는 작업 실패가 아니라 화면 대기 종료입니다. 재조회 중에도 새 소개 생성을 시작할 수 있고, 새 생성이나 주소의 후보 ID 제거·변경 또는 다른 제품으로 이동하면 이전 조회의 대기 상태를 해제합니다. 이전 조회의 늦은 응답·오류·종료 처리는 현재 후보와 새 조회의 대기 상태를 바꾸지 않습니다. 생성 중에 외부에서 후보 주소(ID 변경·제거, 다른 제품)를 선택하면 진행 중 생성의 화면 쓰기 권한과 생성 대기가 함께 종료되고 현재 주소로 재진입 조회를 시작합니다. mutation 응답 전에는 생성 시작 시점의 후보 주소를 기준으로 외부 전환을 판단하므로, 시작 주소의 후보 ID 제거도 즉시 생성 대기를 종료합니다. 생성 자신이 수락한 job을 `onJobChange`로 반영한 주소는 외부 전환과 구분해 정상 생성이 화면을 계속 담당하며, 권한이 종료된 생성의 늦은 mutation·polling·timeout·종료 처리는 현재 주소·후보/preview·입력·알림·대기 상태를 바꾸지 않습니다. 서버의 생성 job을 취소·삭제하지 않습니다. 생성 완료·화면 대기 종료 또는 조회 오류 후에는 LLM 작업 목록의 후보 링크로 같은 후보 주소를 다시 열어 복구합니다. 후보 링크는 대기·진행 중·완료 작업에만 있고, 실패한 작업은 목록에서 재시도합니다. 관리자 상세 화면에는 후보 작업 ID 입력이 없습니다. 생성이 자기 주소를 반영해 주소 effect의 cleanup이 없는 경우에도 unmount는 이후 재조회의 화면 권한을 종료합니다. Apollo의 unmount abort와 후착 성공·network/GraphQL 오류·종료 처리는 떠난 화면의 후보/preview·입력·알림·주소 callback·후속 조회나 재방문한 화면의 대기를 바꾸지 않으며, 같은 slug와 후보 ID로 돌아와도 옛 권한은 복원되지 않습니다. Apply 대기 중 외부 후보 주소 선택·ID 제거·제품 전환·unmount는 이전 Apply의 화면 후처리 권한과 대기를 종료합니다. 같은 ID로 다시 방문해도 이전 실행의 권한은 복원되지 않으며, 후착 성공·과거 적용 응답·실패·종료 처리는 현재 후보의 저장 HTML/Apply 대상·preview·입력·오류/알림·새 조회와 Apply 대기를 바꾸지 않습니다. 이 화면 권한 종료는 서버에서 진행한 원자 Apply나 적용 이력을 취소·삭제하지 않습니다. 과거 적용 후보의 `alreadyApplied`는 이후 사람 편집을 덮어쓰지 않았다는 뜻이며 `STALE_CANDIDATE`는 메시지 문자열이 아닌 오류 코드로 구분합니다. failed job 재시도는 후속 작업이 대기·진행 중·완료일 때 새 logical job ID의 제품 주소로 이동하고, 실패·폐기면 목록에 남습니다. TipTap 저장 실패는 입력과 열린 편집창을 유지하며 HTML round-trip은 h2·list·link·blockquote·text의 의미와 href로 검증합니다. 소비 문서에 쓰인 `EditProductInput`, `GenerateProductDescriptionInput`, `IndexProductInput`, `Product`, `Link`는 명시 GraphQL 이름을 사용해 번들 class suffix에 흔들리지 않게 합니다.

LLM 목록의 후보 링크와 실패 소개 job의 새 logical retry 이동은 job의 `productId`가 가리키는 Product의 현재 slug를 사용합니다. 단건·목록·retry 응답의 주소 조회는 Product repository의 요청 간 DataLoader cache를 우회하므로, 같은 warm reader라도 별도 writer가 canonical slug 수정을 commit한 뒤에는 새 주소를 반환합니다. 목록에서 시작한 retry는 다른 route 이동·unmount로 화면 후처리 권한이 종료됩니다. 다른 소개 작업을 새로 재시도하면 이전 retry의 상세 이동만 하지 않고 결과 알림과 목록 재조회는 그대로 합니다. 같은 job ID로 목록을 재방문해도 이전 권한은 복원되지 않으며, 후착 mutation과 후속 조회의 성공·실패·종료 처리는 현재 route·알림·목록 재조회·새 실행의 대기를 바꾸지 않습니다. 이미 서버에 등록된 새 logical job은 취소·삭제하지 않습니다.

소개·번역 job의 단건/목록 조회와 생성·request·retry·소개 Apply 응답은 `dispatchStatus`, `runNotBefore`, `nextDispatchAt`, `retryOfJobId`를 전달합니다. `BACKOFF`는 실행 재시도 대기, `DISPATCH_RESERVED`는 dispatcher 전송 예약, `DUE`는 실행 가능한 대기 상태이며 SQS acknowledgement나 완료를 뜻하지 않습니다. 정상 NULL retry 관계는 NULL로 반환하고 실패 작업의 새 logical retry에는 원본 job ID를 남깁니다. 세 worker의 LLM 설정 snapshot은 claim 성공 후 첫 사용에서 읽어 attempt 안에 고정합니다. `LLM_CONFIG_READ_FAILED`도 해당 token의 실패로 기록되어 30초·120초 backoff 후 최대 세 번째 시도에서 failed로 수렴하며 키 정책 거절은 기존 오류 분류에 따라 fenced 실패로 남습니다. 소개 Writer/Reviewer와 번역의 status 없는 SDK 연결 오류(`APIConnectionError`·`APIConnectionTimeoutError`)도 SDK 자체 재시도 없이 기존 bounded provider retry와 소유 token의 job backoff를 따르며, caller abort는 재시도나 terminal 확정 없이 기존 lease 만료·recovery에 맡깁니다. claim을 얻지 못한 중복·terminal 메시지는 설정이나 공급자 호출을 시작하지 않습니다.

조사 검토 등록은 research job `FOR UPDATE`부터 새 미발행 Product, 관계, `reviewed_input`, `materialized_product_id`, `applied_at`까지 한 transaction으로 저장합니다. 같은 job으로 서로 다른 slug를 동시에 보내도 하나의 Product만 생성하며 재요청은 기존 Product를 반환합니다. `MaterializeResearchedProductInput.officialUrlConfirmed`는 필수 Boolean입니다. 조사 입력과 공식 URL이 달라졌다면 경로만 바뀐 경우에도 `true`를 명시해야 합니다. hostname 일치나 근거 ID는 공식 인증이 아니며, 관리자가 직접 확인합니다. 자동 발행·소개 생성·번역·색인은 실행하지 않습니다. `reviewed_input`은 migration `0013_stale_lester`로 추가하는 nullable JSONB이며 기존 사람 편집·적용 이력은 수정하지 않습니다.

조사 요청은 UUID v4 `requestId`가 필수이며 `request:UUID` unique key로 같은 ID·정규화 URL의 중복 전송을 하나의 job으로 묶습니다. 같은 ID에 다른 URL을 보내면 GraphQL `errors.extensions.code: IDEMPOTENCY_KEY_CONFLICT`로 거절합니다. 표준 하이픈 UUID와 기존 32자리 compact v4 입력을 지원합니다. 후속 `research_request_namespace` 데이터 migration은 지원 bare UUID 키만 UUID 텍스트를 그대로 둔 `request:UUID`로 원자 이관합니다. 기존 `request:`·`url:` 키와 지원 UUID가 아닌 키는 변경하지 않으며 job ID·상태·attempt/lease·예약·결과·provenance·재시도 관계·사람 편집과 등록/적용 이력을 보존합니다. bare 키와 이관 대상 `request:UUID`가 함께 있으면 URL 일치 여부와 관계없이 migration 전체를 rollback하고 명시적으로 거절하며 행 삭제나 이력 병합으로 우회하지 않습니다. 이관 뒤 조회는 `request:UUID` 하나만 사용합니다. 같은 URL의 새 조사 action과 실패 작업 재조사는 새 UUID·새 job으로 이전 결과를 보존합니다. 검색 결과는 질의별 rank를 round-robin으로 합친 뒤 canonical URL을 중복 제거해 최대 15개를 사용합니다. 비표준 port와 path는 보존합니다. 같은 호스트의 출처가 `/products/` 아래의 다른 제품을 가리키거나, 입력 URL에 제품 경로가 있는데 출처가 다른 제품의 경로이면 서버가 `AMBIGUOUS_PRODUCT`를 표시합니다. 입력 URL이 Google Play, Chrome 웹 스토어, App Store, Microsoft Store의 앱 주소이면 경로 대신 앱 ID가 다른지로 판단합니다. 요금·도움말·블로그 같은 공용 페이지와 언어 경로만으로는 표시하지 않으며, 모델이 보낸 `AMBIGUOUS_PRODUCT`는 그대로 남깁니다. `INPUT_HOST`는 검색 입력 호스트 근거라는 뜻이지 공식 인증이 아닙니다. 외부 근거의 독립성은 hostname별로 구분합니다.

Brave 검색 키를 정상 조회했지만 저장 키와 환경 키가 모두 없거나 공백이면 조사는 첫 attempt에서 `SEARCH_NOT_CONFIGURED`로 종료합니다. 조회 SQL 장애는 키 부재로 바꾸거나 환경 키로 우회하지 않고 retryable `LLM_CONFIG_READ_FAILED`를 기존 조사 실패 처리에 전달합니다. 이 경우 `SEARCH_UNAVAILABLE`로 기록하며 같은 job을 30초·120초 backoff 후 재시도하고 최대 세 번째 attempt에서 failed로 끝납니다. backoff·활성 lease·terminal 상태의 중복 메시지는 키 조회나 검색·모델 호출을 시작하지 않습니다. 조회가 복구되면 기존 due job의 다음 attempt를 실행하며 키·SQL·원시 cause는 로그와 job에 남기지 않습니다. 검색 요청의 10초 budget과 부모 중단 신호는 성공 헤더 이후 응답 본문 수신이 끝나거나 실패할 때까지 실제 요청에 연결되어, 헤더만 도착하고 멈춘 본문도 중단하며 이전 요청이 끝난 뒤에만 다음 질의를 시작합니다. 본문 수신 중단의 `TIMEOUT`은 기존 실패 카운트·재시도 분류를 따르고 부모 중단은 terminal 확정 없이 lease 만료·recovery에 맡깁니다.

조사 wire shape는 `name`, `nameAnchors`, `summary`, `summaryAnchors`, `categoryCandidates`, `features[{name,summary,emoji,anchors}]`, `tags`, `companyCandidate`, `alternativeCandidates`, `suggestedSlug`, `warnings`입니다. anchor는 `{sourceId,excerpt}`이며 제공된 출처에 발췌가 실제로 있어야 합니다. sparse 응답은 `summary`·`companyCandidate`에 null과 빈 배열을 사용하고 이름 근거는 생략하지 않습니다. validator는 sparse 초안에서 생략된 선택 값을 복원합니다. 카테고리·태그·기능·회사·대안 중 한 항목의 형식이 잘못되면 그 항목만 빼고, 그 항목의 발췌가 출처에 없으면 한 번 교정한 뒤에도 맞지 않을 때 뺍니다. 뺀 종류와 개수는 `warnings`의 `OMITTED_<종류>:<개수>`로 관리자에게 알립니다. `sourceComparisons`의 내용이 잘못된 기능은 빼지 않고 `heldFeatures`로 보류합니다. 이름·요약의 조작된 anchor와 목록 자체의 타입·개수 초과, 허용되지 않은 경고, 출처를 비교하는 조사에서 `sourceComparisons` 목록이 없는 기능이 하나라도 있는 응답, 모델이 낸 기능이 검증 오류로 빠져 하나도 남지 않은 응답은 전체를 거절하고 `INVALID_GENERATION`으로 종료합니다. 모델이 처음부터 빈 기능 목록을 냈거나 남은 기능이 모두 `heldFeatures`로 갔으면 완료합니다. 회사·대안은 근거를 붙인 읽기 전용 제안이며 등록 입력에 자동 포함하지 않습니다.

관리자 `/products/new?researchJobId=...`는 해당 job의 편집값만 복원합니다. job별 localStorage 상태와 기존 최신 workspace 형식을 함께 보존하며 polling·조회·등록 실패가 사람 입력을 초기화하지 않습니다. 페이지가 보일 때 3초마다 조회하고 숨기면 중단하며 다시 보이면 즉시 조회 후 필요한 polling을 재개합니다. 현재 job 조회가 성공했지만 결과가 null이면 작업을 찾을 수 없다는 안내와 함께 polling을 중단하며, 미조회·조회 중·조회 오류와 구분합니다. 저장된 편집값을 유지한 채 수동 새로고침·새 조사 요청·수동 등록으로 복구할 수 있고, 부재만으로 자동 조사나 재조사를 요청하지 않습니다. 수동 조회에서 정상 job을 다시 찾으면 안내를 해제하고 진행 중 작업의 가시 페이지 polling을 재개합니다. 재조사·새 조사 요청·검토 등록은 같은 단조 증가 action 세대를 공유해, 후착한 이전 응답이 최신 action의 입력·사람 편집·workspace·job 이동을 덮어쓰지 않고 후착한 이전 action의 network/GraphQL 오류도 최신 화면에 남지 않습니다. 최신 action의 실제 실패만 오류로 표시하며 새 action 시작과 route 재진입이 이전 오류를 해제합니다. 검토 등록은 첫 로고 await 전에 최신 action 권한을 획득하므로, 완료된 A 화면에서 새 조사 B를 요청한 뒤 A를 등록해도 B의 후착 응답과 이미 시작한 조회가 A의 입력·로고·workspace·polling·알림·상세 이동을 바꾸지 않습니다. 이때 대체된 조회의 대기도 즉시 종료하되 기존 job·근거·사람 편집·로고·workspace는 유지합니다. 현재 등록이 로고 부재·업로드 실패·network/GraphQL 실패로 같은 화면에 남아도 결과 새로고침을 다시 사용할 수 있으며, 이후 시작한 조회의 대기는 이전 조회의 후착 응답이나 후처리가 해제하지 못합니다. 로고 업로드 또는 검토 등록 대기 중에는 로고 URL 직접 입력도 파일 선택·선택 취소와 함께 비활성화합니다. 현재 업로드·등록이 실패하면 URL 입력을 다시 사용할 수 있으며, 실패 후 수정한 URL은 화면·기존 v1 workspace·명시 재제출에 보존합니다. 다른 편집 필드와 새 조사·재조사·route 전환은 이 로고 잠금에 포함하지 않습니다. 검토 등록과 로고 업로드 후처리도 시작 시의 action 세대·job에 귀속되므로, 새 요청·재조사·route 재진입 이후에는 새 job ID가 아직 없어도 이전 실행의 성공·실패가 입력·로고·workspace·polling·알림·상세 이동을 바꾸지 않습니다. 서버에서 진행하거나 완료한 원자 등록과 이력은 그대로 보존합니다. 재조사나 검토 등록이 대체한 조사 요청의 중복 전송 키는 즉시 종료하므로, 현재 action 실패와 이전 응답 도착 후 같은 URL의 새 action은 새 UUID를 사용하고 실행 중인 동일 form의 중복 전송만 같은 키를 공유합니다. 검토한 이름·Feature·URL·로고·category로 미발행 생성 후 Product 상세로 이동하고 수동 등록 경로도 유지합니다. 서버 등록 후 응답 유실·새로고침으로 `materializedProductId`만 있고 저장된 `materializedSlug`가 없어도 기존 생성 버튼으로 검토를 명시적으로 재제출할 수 있습니다. 기존 idempotent 등록이 반환한 Product의 현재 slug로 이동하며 제안 slug나 저장 검토의 옛 slug로 주소를 추정하지 않습니다. 기존 Product·사람 편집·관계·검토 및 적용 이력을 다시 쓰거나 새 job·자동 발행·색인·번역·소개를 만들지 않으며, 현재 복구 실패는 입력을 보존한 오류로 표시해 같은 검토를 다시 제출할 수 있습니다. 이 복구 응답에도 같은 action 세대·job fence를 적용합니다. 브라우저용 합성 GraphQL transport는 화면 증거일 뿐 실제 DB 등록·DI 검증이 아니며, 실제 저장 계약은 위 격리 PostgreSQL suite로 별도 확인합니다.
태그는 편집 중 쉼표 구분자와 공백을 그대로 보여 주며, blur 없이 등록해도 최신 입력을 기존 `parseTagsInput`의 중복·빈 항목 제거와 공백 정규화에 따라 전달합니다. 편집용 원문은 현재 job 화면 안에서만 유지하고, 저장·재방문에는 기존 v1 형식의 정규화된 `review.tags` 배열을 사용합니다.

원자성 검증은 격리된 로컬 `darun_atomic_integrity` DB에만 연결하며 `ATOMIC_TEST_DATABASE_URL`이 없으면 명시적으로 SKIPPED입니다. 임시 PostgreSQL에 migration을 적용한 후 아래 명령으로 별도 connection의 phantom·잠금 경쟁·rollback·실제 DI/schema mutation을 확인합니다.

```bash
ATOMIC_TEST_DATABASE_URL=postgres://postgres:synthetic-only@127.0.0.1:55441/darun_atomic_integrity pnpm --filter @darun/products-datasource exec vitest run src/__tests__/W3AtomicApplyMaterialize.pg.test.ts
```

격리 PostgreSQL evidence 검증은 로컬 `darun_description_integrity` DB에만 연결합니다. `DESCRIPTION_EVIDENCE_TEST_DATABASE_URL`이 없으면 해당 suite는 명시적으로 SKIPPED입니다. 운영 DB 연결 문자열을 사용하지 않습니다.

```bash
DESCRIPTION_EVIDENCE_TEST_DATABASE_URL=postgres://postgres:synthetic-only@127.0.0.1:55433/darun_description_integrity pnpm exec vitest run libs/products/datasource/src/__tests__/descriptionEvidence.postgresql.test.ts
```

`pnpm --filter graphql-api seed:categories`는 발행된 상품의 기존 카테고리와 순서를 보존하고,
태그 매핑에 해당하는 누락된 카테고리만 뒤에 추가합니다. 이미 매핑이 있거나 매핑할 태그가
없으면 상품을 갱신하지 않습니다. 상품별 Product-first transaction에서 최신 분류를 읽고
revision과 검색 동기화 intent를 함께 저장하므로 재실행은 추가 revision/job을 만들지 않습니다.
전체 교체 모드는 제공하지 않습니다. 격리 로컬 `darun_category_backfill` DB에
`CATEGORY_BACKFILL_TEST_DATABASE_URL`을 지정하고
`pnpm --filter graphql-api exec vitest run __tests__/seedCategories.pg.test.ts`로
실제 시드 명령의 보존·반복 실행·intent 실패 rollback을 검증할 수 있습니다.

## 기존 검색 문서에 카테고리 이름 반영하기

검색 worker는 연결된 모든 카테고리의 `labelKo`·`labelEn`·`slug`를 MongoDB의
`categoryText` 배열로 저장합니다. 기존 `category`의 첫 카테고리 ID는 유지합니다.
카테고리 이름 변경은 기존 Product-first transaction이 만든 새 revision의 검색 intent로
반영되며, 새 배열로 교체하므로 이전 이름을 남기지 않습니다.

기존 문서는 배포만으로 자동 재색인하지 않습니다. 새 API와 검색 worker를 배포하고,
`searchable_products_index`가 `categoryText` 문자열 배열을 검색할 수 있는지 확인한 뒤
관리자가 대상 상품 상세의 **검색 인덱싱**을 실행합니다. 동적 mapping을 사용하는
검증 환경에서는 별도 필드 설정이 필요 없지만, 정적 mapping 환경에는 해당 필드를
먼저 포함해야 합니다. 운영 index 변경이나 전체 재색인은 자동 실행하지 않습니다.

현재 revision에 `categoryText`가 없는 구형 문서는 같은 revision의 명시적 요청으로
해당 필드와 `categoryTextRevision`을 채웁니다. 구버전 worker가 원문 revision만 올려
두 revision이 달라진 경우도 같은 방법으로 복구합니다. 기존 내용과 투표 수는 유지하며,
카테고리 텍스트의 revision까지 일치하는 중복 요청과 이전 revision은 덮어쓰지 않습니다.
검색 동기화의 `completed`는 MongoDB 쓰기
완료이므로 검색 반영까지 확인하려면 상품 이름·요약에 없는 카테고리 한영 이름으로 조회합니다.
실패하면 상세의 오류와 intent revision을 확인하고 기존 검색 동기화 재시도를 사용합니다.
이전 버전으로 rollback하면 새 revision의 카테고리 텍스트를 갱신하지 못하므로,
재배포 후 해당 상품을 다시 확인해야 합니다.

`categorySearch.mongodb.test.ts`는 별도 로컬 `darun_category_search` PostgreSQL과
MongoDB Search에서 실제 worker·저장 문서·검색 후보·카테고리 rename을 검증합니다.
일반 MongoDB만으로는 `$search`를 검증할 수 없습니다. 두 환경변수가 없으면 skip하며,
PR CI는 격리 smoke 인프라의 Atlas Local에서 두 검사를 실행합니다.

```bash
CATEGORY_SEARCH_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55777/darun_category_search CATEGORY_SEARCH_TEST_MONGODB_URI='mongodb://127.0.0.1:27777/darun_category_search?directConnection=true' pnpm --filter graphql-api exec vitest run __tests__/categorySearch.mongodb.test.ts
```

## 번역 작업의 완전성과 출처

`requestTranslation(entityType, entityId, fields)`의 공개 이름과 인자는 유지합니다. 응답은 실제 `pending` job이며 LLM을 기다리지 않습니다. 요청 `fields`는 migration `0014_superb_maverick`의 nullable `text[]`에 저장하고 Product/Magazine/ProductFeature worker와 retry가 같은 목록을 사용합니다. 기존 Product의 NULL fields만 전체 Product/Feature bundle로 읽습니다. 다른 엔티티의 NULL 또는 빈/알 수 없는 fields는 명시적으로 거절합니다. 전송 실패는 pending을 보존하며 기존 recovery tick이 다시 전송합니다.

앱의 `PostgresqlTranslationSourceStore`가 source를 fresh PostgreSQL transaction으로 읽습니다. Product/Feature는 공통 Product-first mutex, Magazine 갱신은 Magazine 행 잠금을 사용합니다. LLM 실행 후 같은 transaction에서 source를 다시 읽고 job/token을 잠근 다음 모든 번역 row와 server snapshot hash 및 `completed`를 함께 기록합니다. source 변경은 rows 없이 `superseded`, 조회 실패나 일부 field 실패는 rows 없이 실패하며 기존 영어와 사람 편집을 보존합니다. 독립 `completed` 상태 업데이트와 단건 저장 fallback은 없습니다.

단건/배치 값 변경에는 `sourceHash`, `model`, `promptVersion`이 모두 필요합니다. 누락/null로 기존 출처를 새 값에 상속하지 않습니다. 같은 값의 legacy no-op은 기존 provenance를 수정하지 않습니다. 실제 Provider의 bundle validator가 ID 길이·집합·중복·누락과 source가 있는 모든 field의 nonempty 번역을 확인하며 source가 없는 optional만 빈 값으로 허용합니다. 저장할 row hash는 provider 입력이 아닌 서버 source snapshot에서 계산합니다.

공개 Product/Feature 단건·배치 조회는 저장된 영어 값이 있고 그 row의 `sourceHash`가 현재 정규화 원문의 SHA-256과 직접 일치할 때만 영어를 반환합니다. hash 불일치나 legacy null provenance는 현재 한국어 원문으로 fallback합니다. row의 hash는 실제 번역 입력의 출처이고 job의 hash는 전체 snapshot을 식별하며, 어느 쪽도 서식 동등성을 입증하는 저장 원문이 아닙니다. 조회가 기존 영어·provenance를 수정하거나 번역 작업을 만들지는 않습니다.

parse5와 remark의 위치 정보로 HTML/Markdown 구문, quoted `>`, 중첩 목록, comment, entity, URL, 브랜드·숫자와 literal placeholder를 보호합니다. Markdown이 실제 HTML로 해석한 `code`·`pre`의 직접 텍스트와 중첩 하위 텍스트는 공백까지 Writer/Reviewer에 노출하지 않고 원문 바이트로 복원하며, 그 밖의 본문은 계속 번역합니다. 상품 소개는 서비스 이름을 `code`로 강조하므로 한글이 든 `<code>`의 글자만 예외로 번역하고 교정할 수 있으며, `pre` 안의 글자와 한글이 없는 `code`, 태그의 수와 순서는 그대로 보호합니다. 사람의 교정은 Markdown code에도 같은 규칙을 적용해, 한글이 없는 code의 글자를 바꾸면 거절합니다. 한글이 있어도 닫는 태그가 없는 `<code>`, Markdown 참조 링크·참조 이미지(`[안내][]` 등 definition이 있는 표기)가 든 `<code>`는 보호하고, backtick code는 번역에 넘기지 않습니다. `[카카오] 톡채널`처럼 참조가 아닌 대괄호는 번역합니다. `\<code>`·`\<pre>`처럼 backslash로 escape된 태그 표기는 HTML 보호 범위를 만들지 않으므로 표기 자체는 보존하되 그 사이 일반 본문·강조·참조 표시 문구는 번역합니다. 요청마다 충돌 없는 nonce를 사용하고 토큰 순서와 문서 구조를 검사합니다. 영문 이름과 숫자 토큰은 같은 요소의 같은 문장 안에서만 자리를 옮길 수 있고, 누락·중복·다른 문장으로의 이동은 거절합니다. 만·억·조 단위로 쓴 수는 `500만 명`은 `5 million`, `1천500만 명`은 `15 million`, `1억 2,000만 원`은 `120 million`으로 바꾼 값을 한 토큰으로 가립니다. 세는 말(명·원·개·건·회·곳·달러)이 흔한 조사와 함께 뒤에 오거나, 억이 들었거나, `1,000만 다운로드`·`5천만 사용자`처럼 만·조 앞에 쉼표나 십·백·천이 있거나, `3만~5만 다운로드`처럼 범위의 양쪽에 단위가 있으면 단위로 봅니다. `500만 다운로드`·`Windows 11만 지원`처럼 `만`이 단위인지 확실하지 않거나, `3~5만`처럼 앞 숫자의 단위가 빠졌거나, `1억 5천 명`·`1억 이천만 명`·`2만 3명`처럼 한 값으로 읽을 수 없는 표기는 일부도 바꾸지 않고 숫자만 가립니다. 강조·링크·글자용 태그로 나뉜 수도 이어서 판단합니다. 문장은 `.`·`!`·`?`·`…` 뒤에 공백(`&nbsp;` 같은 entity 포함), 여는 괄호·따옴표, 본문 끝이 올 때와 줄바꿈에서 나누며, 닫는 괄호·따옴표는 앞 문장에 붙여 봅니다. `다.`처럼 끝난 문장에 다음 문장이 공백 없이 붙어도 나누고, `v1.2`·`Node.js`·`3.5`와 `Inc.`·`No.` 같은 약어는 나누지 않습니다. `8월` 같은 달은 가리지 않고, 원문 문장마다 나온 달이 번역문의 그 문장 자리에 문장 순서대로 있는지 대조합니다. `8~9월`·`8·9월`처럼 `월`을 한 번만 쓴 표기는 두 달로 대조합니다. 다만 `2024-9월`·`2024.8월`처럼 다른 숫자에 구분자로 바로 붙은 달, `8, 9월`·`8 - 9월`의 앞 숫자, `3월간`처럼 날짜가 아닌 표기는 숫자로 가리며, 이렇게 가린 숫자를 포함해 원문에서 날(`8일`, `1~5일`)이나 연도가 아닌 한두 자리 수를 영어 달 이름에 붙여 「September 8」 같은 날짜로 만든 번역은 거절합니다. 참조 링크의 collapsed(`[안내][]`)·shortcut(`[안내]`) 표기는 표시 문구와 definition identifier를 분리한 full 참조로 보호하므로 영어 표시 문구를 번역해도 원래 definition의 실제 목적지와 공유 참조 관계를 유지합니다. 이 변환은 번역용 문서에만 적용하며 `sourceHash`는 실제 현재 원문에서 계산합니다. 이 보호는 Product `description`, Magazine `content`, `isHtml` 요청 같은 문서 필드에만 적용하며, Product/Feature의 name·summary, Magazine의 title/summary와 Product bundle의 name/summary·Feature name/summary 같은 일반 텍스트는 들여쓰기·backtick·fenced-code처럼 보이는 literal 표기여도 placeholder로 숨기지 않고 원문 전체를 Writer/Reviewer에 전달합니다. Magazine의 title/summary/content와 Product bundle은 Writer/Reviewer 검증을 모두 통과해야 하며 reviewer 실패를 writer fallback으로 숨기지 않습니다. 새 Magazine 본문 UI는 추가하지 않습니다.

관리자 전용 `translationFreshness(entityType, entityId, fields)`는 각 원문 필드의 영어 번역을 `current`·`stale`·`missing`으로 표시합니다. row가 없으면 missing, hash 불일치와 legacy `sourceHash: null`은 stale이고 원문 없는 optional 필드는 current입니다. 서비스의 이름·요약·본문은 현재 원문으로 쓴 수동 교정이 있으면 자동 번역 row와 관계없이 current입니다. 의미가 같은 서식 편집이어도 원문 hash가 달라지면 공개 조회는 한국어 fallback이고 freshness는 stale입니다. Product는 기존 `requestProductTranslation`(기능 포함), Magazine는 기존 `requestTranslation`을 명시적으로 호출합니다. 관리자 상세 화면은 기능별 번역 상태와 요청을 따로 두지 않고, 서비스 단위 상태에 서비스 자체 필드와 함께 기능 수와 확인이 필요한 기능 수를 보여 줍니다. 실제 pending job의 worker가 현재 원문의 전체 요청 rows·새 provenance와 completed를 원자 저장한 뒤 current 영어 조회가 복구됩니다. Magazine 목록에서는 title/summary/content 번역 액션만 제공합니다. 번역 등록과 연결 job의 completed를 구분하고 전역 일괄 재예약이나 Magazine 본문 편집 화면은 추가하지 않습니다.

HTML `img`의 `alt`와 Markdown 이미지의 설명도 별도 구간으로 Writer/Reviewer에 전달합니다. 이미지의 shortcut·collapsed 참조도 원래 definition 이름을 명시한 full 참조로 고정하므로 설명 번역이 목적지를 바꾸지 않으며, `sourceHash`는 변환 전 실제 원문에서 계산합니다. 복원할 때 새 따옴표·entity·괄호·줄바꿈을 해당 문법에 맞게 이스케이프하며, 이미지 URL·다른 속성·개수·참조 목적지는 유지합니다. 빈 장식용 alt와 code/pre 안 이미지 리터럴은 원문 그대로 보존합니다. 다만 상품 소개에서 한글이 있어 번역하는 `code` 안의 이미지 설명은 함께 번역합니다. 설명을 통째로 누락하거나 문서 구조를 바꾼 응답은 저장 전에 거절합니다. 기존 번역 row를 일괄 변경하거나 자동 재생성하지 않으므로 기존 영어를 갱신하려면 해당 번역을 명시적으로 요청합니다.

격리 PostgreSQL 검증은 `127.0.0.1`의 `darun_translation_integrity` DB만 허용합니다. 환경변수가 없으면 suite는 명시적으로 SKIPPED입니다. 운영이나 기존 개발 volume을 사용하지 않습니다.

```bash
TRANSLATION_TEST_DATABASE_URL=postgres://translation_test:isolated_only@127.0.0.1:55439/darun_translation_integrity pnpm --filter graphql-api exec vitest run __tests__/translationIntegrity.pg.test.ts
```

## 발행 검색·번역의 durable sync

Migration `0015_eminent_ezekiel`은 기존 이력을 변경하지 않고 Product의 bigint `content_revision`, `(product_id, source_revision, kind)` unique intent와 translation job의 unique `idempotency_key`를 추가합니다. canonical 편집·소개 Apply·발행·Tag·Category·Feature 및 관련 source 변경은 Product-first mutex 안에서 실제 before/after를 비교해 revision과 intent를 같은 commit에 저장합니다. 로고·timestamp 등 UI metadata만 바뀌면 작업을 만들지 않고, 의미가 같은 HTML 서식 변경은 검색 intent만 만들며 자동 translation intent·LLM job을 생성하지 않습니다. 저장 영어의 value/sourceHash/model/promptVersion과 과거 job 결과는 그대로 남고 새 원문에 자동 귀속하지 않습니다. 서식 변경으로 원문 hash가 달라지면 위 공개 조회 계약에 따라 한국어 fallback·stale로 표시하며 기존 명시 재번역으로 복구합니다. 실제 의미·URL·문서 구조 변경은 기존 durable 번역 경로를 사용합니다. HTML `pre`·`code`와 그 하위 텍스트의 줄바꿈·들여쓰기·앞뒤 및 연속 공백 변경도 의미 변경으로 구분해 검색·번역 intent와 연결 pending job을 같은 commit에 등록하며, 번역 결과는 상품 소개에서 번역하는 한글 `code`를 빼고 변경된 코드 공백을 그대로 보존합니다. 문서 codec이 지원하는 fenced·indented Markdown code block의 줄바꿈·들여쓰기·연속 공백 변경도 같은 durable 번역 경로를 사용합니다. Markdown 문단의 병합·분리와 inline code literal 안의 연속 공백·tab 변경도 문서 구조·literal 의미 변경이므로 같은 revision의 검색·번역 intent와 연결 pending job을 원자 등록합니다. Markdown inline code 안의 line ending(LF·CRLF·CR)은 CommonMark 0.31.2 §6.1에 따라 space 하나와 동등하게 비교하므로 같은 구조·본문·literal의 편집은 search-only입니다. 이는 의미 비교에만 적용하며 번역용 literal 바이트나 원문 hash를 바꾸지 않고, HTML `code`·`pre`나 fenced·indented code의 공백을 일반화하지 않습니다. 같은 문단 안의 soft newline·표시용 공백이나 같은 문단 구조·code literal을 유지하는 편집은 계속 search-only입니다. 목록의 `ol.start`·`ol.reversed`·`li.value`로 실제 번호나 순서가 달라지는 편집도 의미 변경이며 검색·번역 intent와 연결 pending job을 같은 commit에 등록합니다. 속성 순서·class/style·presentation wrapper만 바뀌거나 `start` 생략과 기본값 `1`처럼 실제 번호가 같으면 계속 search-only입니다. 미발행 변경은 revision만 기록하며 최초 발행은 검색과 번역을 등록합니다. 발행 자체는 `content_revision`을 올리지 않아 같은 내용을 검토한 기록이 유효하게 남습니다. 이미 적용한 후보의 재요청은 추가 revision이나 intent를 만들지 않습니다.
Markdown 제목의 병합·분리와 깊이 변경은 remark의 `heading` 경계·`depth`를 최종 의미 비교까지 보존해 같은 revision의 검색·번역 intent와 연결 pending job을 원자 등록합니다. 같은 제목 경계·깊이·본문의 ATX/setext·닫는 marker 표현 차이와 일반 본문 표시용 공백은 계속 search-only이며 새 번역 job을 만들지 않습니다. code 안의 제목 표기는 heading으로 재해석하지 않고 기존 literal 계약을 따릅니다.
Markdown 인용문도 remark의 `blockquote` 계층과 실제 text를 보존해 `> 소개` 다음 줄의 `> 주의`와 한 줄의 `> 소개 > 주의`를 구분합니다. 본문 literal `>`의 추가·제거와 인용 경계·중첩 변경은 같은 revision의 검색·번역 intent와 연결 pending job을 원자 등록합니다. 같은 인용 계층·본문·code literal에서 soft newline·표시용 공백·유효 marker 표현만 다르면 계속 search-only이며 새 번역 job을 만들지 않습니다. code 안의 `>`는 인용 구조로 재해석하지 않습니다.
Markdown 순서·비순서 목록의 중첩·평탄화와 부모 항목·목록 종류·실제 시작 번호 변경도 remark의 `list`/`listItem` 계층으로 구분해 같은 revision의 검색·번역 intent와 연결 pending job을 원자 등록합니다. 반대로 같은 계층·실제 번호·code literal을 유지하는 marker·표시용 들여쓰기·본문 공백 차이는 search-only이며 새 번역 job을 만들지 않습니다.
Markdown 문단의 명시 hard break(two-space·backslash) 추가·제거·위치 이동이나 soft newline으로의 변경·그 반대 방향도 remark의 `break` 구조로 구분해 같은 revision의 검색·번역 intent와 연결 pending job을 원자 등록합니다. 같은 위치·본문의 hard break가 two-space와 backslash 표현으로 바뀌거나 soft newline·표시용 공백으로만 다른 편집은 계속 search-only이며, code 안의 hard break 표기는 code literal 공백 계약을 따릅니다.
Markdown autolink(`<https://example.com/a>`·`<contact@example.com>`)의 목적지 URL과 표시 내용 변경도 remark의 `link` 해석을 보존해 같은 revision의 검색·번역 intent와 연결 pending job을 원자 등록합니다. 같은 URL·본문·문서 구조에서 주변 표시용 공백·soft newline만 바뀌면 계속 search-only이며 새 번역 job을 만들지 않습니다. code 안의 autolink 표기는 링크로 재해석하지 않습니다.
일반 Markdown 링크·이미지의 angle 목적지(`[안내](<https://example.com/old>)`·`![대체](<https://example.com/old.png>)`)도 remark가 해석한 URL을 HTML 의미 비교까지 보존합니다. 표시 내용/alt가 같아도 실제 목적지가 바뀌면 같은 revision의 검색·번역 intent와 연결 pending job을 원자 등록하며, entity·escape가 HTML에서 다시 해석되어 다른 URL로 합쳐지지 않습니다. 같은 URL·표시 내용/alt·문서 구조에서 주변 표시용 공백·soft newline만 바뀌면 계속 search-only이고 새 번역 job을 만들지 않습니다. Markdown이 실제 HTML로 해석한 `code`·`pre` 및 Markdown code 안의 링크·이미지 표기는 링크로 재해석하지 않습니다. 반면 backslash로 escape된 `\<code>`·`\<pre>`는 문자 표기이므로 그 사이에서 Markdown이 해석한 링크·이미지·autolink·참조의 실제 목적지는 의미 비교에 남으며, 실제 HTML literal과 섞여 있어도 같은 구분을 적용합니다.
참조형 Markdown 링크·이미지도 full(`[안내][d]`)·collapsed(`[안내][]`)·shortcut(`[안내]`) 참조와 remark가 정규화한 identifier의 첫 definition URL을 연결해 비교합니다. 같은 표시 내용/alt에서 `[d]: <https://example.com/old>`의 실제 목적지만 바뀌어도 HTML 의미 비교에서 사라지지 않으며 같은 revision의 검색·번역 intent와 연결 pending job을 원자 등록합니다. entity·escape는 해석된 실제 URL 그대로 보존하고, 같은 URL·표시 내용/alt·문서 구조의 주변 표시용 공백·soft newline은 계속 search-only입니다. code 안의 정의·참조 표기는 링크로 재해석하지 않고 기존 literal 계약을 따릅니다.

스크린샷 삭제는 Product-first·screenshot 잠금 안에서 Flow 참조를 확인하고, 행 삭제·revision·검색 intent와 `screenshot_cleanup_intents`의 이미지 URL·상태·재시도 정보를 같은 transaction으로 commit합니다. checkpoint나 commit 실패 시 원격 삭제 호출 없이 기존 공개 참조를 보존합니다. 공개 삭제 응답은 이 commit으로 확정하며 Cloudinary를 기다리지 않습니다. 기존 recovery tick은 `SCREENSHOT_CLEANUP_QUEUE_URL`로 정리 의도를 보내고 전용 `screenshot-cleanup-worker`가 DB 잠금 밖에서 이미지를 삭제하고 CDN에 남은 사본도 비우도록 요청합니다. 공급자의 `not found`도 성공입니다. 전송 실패는 1분 예약 만료 뒤 다시 전송하며, 원격 실패는 1분부터 최대 1시간까지 backoff 후 계속 재시도합니다. worker의 90초 lease가 만료되면 중단된 작업도 재처리하고 lease token이 다른 후착 응답은 상태를 바꾸지 않습니다. 영구적인 공급자 오류는 pending/error로 남으므로 정리 테이블의 오래된 미완료 행을 확인합니다. 실제 이미지 삭제나 운영 migration은 로컬 검증에 포함하지 않습니다.

번역 job과 `sync:product:intentRevision:translation` intent는 같은 transaction에 한 번 등록됩니다. 실제 후속 **동일 kind** intent만 이전 의도를 대체합니다. 이름 변경 후 Tag 변경처럼 search-only revision이 늘어도 기존 번역 의도를 유지하고 worker가 현재 source를 읽습니다. 검색·번역의 상태와 실패는 독립적이며 한쪽 장애가 canonical commit이나 다른 작업의 성공을 취소하지 않습니다. 전송 누락·실패·만료 검색 lease는 기존 `job-recovery-tick`이 매분 재발견하며, 검색은 `PRODUCT_CONTENT_SYNC_QUEUE_URL`, 번역은 `TRANSLATION_QUEUE_URL`의 SQS worker로 보냅니다. 검색 intent의 실행 `retry_after`와 dispatcher 예약 `dispatch_after`는 별도입니다.

검색의 세 번째 실행이 중단되면 만료되거나 NULL인 lease를 tick 또는 재전송 처리에서 `SEARCH_ATTEMPTS_EXHAUSTED` failed로 전환하고 기존 token을 무효화합니다. 활성 lease와 completed/superseded는 종료하지 않습니다. 같은 revision의 수동 `indexProduct`는 pending/in_progress의 예산·예약·lease를 그대로 재사용하고, terminal intent만 같은 ID의 pending·시도 0·현재 due 예약·빈 lease로 원자 복구합니다. 복구 이후 이전 worker의 terminal 쓰기는 거절합니다.

Mongo 연결은 검색에서만 지연 초기화하므로 Mongo 장애 중에도 편집·Apply·번역 API/worker가 시작됩니다. 검색은 `SEARCH_UNAVAILABLE` intent로 남고 복구 후 재처리합니다. `productId` unique index 생성 전 중복 문서를 비파괴적으로 거절하며 자동 삭제·병합하지 않습니다. 검색 `sourceRevision`은 10진수 문자열→BigInt/BSON signed64 Long으로 변환하고 Number를 거치지 않습니다. 기존 revision이 없을 때만 -1로 읽으며 null/string/double/범위 밖 값은 `SEARCH_REVISION_INVALID`로 거절합니다. 원자 Mongo update pipeline은 동일·이전 revision 후착을 무시하고 기존 votes를 보존합니다.

`indexProduct(input:{slug})`는 `indexed`가 아니라 `intentId`, `productId`, 10진수 문자열 `sourceRevision`, `status`를 반환합니다. 예약·전송 실패·Mongo 지연은 완료가 아닙니다. 관리자 조회 `productContentSyncStatus(slug)`는 현재 전역 `sourceRevision`과 검색·번역 각각의 최신 intent 및 연결 번역 job 상태를 반환합니다. 검색 전용 후속 revision이 이전 번역 intent를 숨기지 않으며 `registered`는 영어 번역 완료가 아닙니다. 색인 화면은 소유한 예약이 있거나 검색·번역 intent 중 하나라도 `pending`/`in_progress`일 때만 1초 상태 polling을 하며, 둘 다 없는 terminal·`not_required` 응답 뒤에는 유휴 조회를 예약하지 않습니다. 상품 상세에서 원문 편집을 저장하면 상태를 한 번 다시 읽어, 새로 생긴 intent를 같은 조건으로 관찰합니다. 초기 미응답이나 조회 실패를 자동 재시작하지 않고, 관찰 중이던 외부 intent가 모두 terminal이 되면 마지막 결과를 표시한 채 다음 타이머를 취소합니다. 외부 진행 중 intent의 색인 완료 알림을 새로 만들지 않습니다. `retryProductContentSync(slug)`는 각 kind 최신 failed intent만 Product-first transaction에서 재예약하고 실패 번역에는 새 logical job ID를 연결합니다. 일반 `retryTranslationJob`도 같은 최신 intent의 포인터만 새 ID로 옮기고 과거 job·canonical 원문을 보존합니다. 이때 새 pending job 등록과 그 최신 번역 intent의 `translationJobId`·상태 갱신은 Product-first 잠금 안 같은 PostgreSQL commit에 저장하므로, 등록이나 포인터 갱신 실패·commit 전 중단은 새 runnable job 없이 기존 intent·job을 그대로 남기고, commit 뒤 전송 누락·실패만 기존 `job-recovery-tick`이 새 job으로 완료합니다. 최신 intent가 이전 job을 가리키지 않으면 포인터를 빼앗지 않습니다. 최신 실패가 없으면 `CONTENT_SYNC_NOT_RETRYABLE`로 거절합니다. 관리자 색인 성공 알림은 요청한 Product와 검색 intent의 실제 `completed`만 근거로 합니다. 같은 revision ID를 재사용하거나 편집으로 새 ID를 받는 모든 색인 예약은 fresh 조회와 polling을 재개합니다. 예약 이후 시작한 현재 세대의 성공한 network 조회가 같은 Product의 다른 검색 intent와 더 큰 intent `sourceRevision`을 반환하면, Number를 거치지 않는 정수 비교로 기존 예약의 대체를 확인하고 그 화면 대기와 polling을 종료합니다. 대체는 완료나 성공이 아니며 최신 intent의 pending/in_progress/failed/completed 상태는 조회 영역에 그대로 유지합니다. 전역 revision 증가만으로는 대체를 판단하지 않고, 같은·이전 intent revision의 다른 ID·다른 Product·cache·예약 전 조회·이전 route/action 응답도 대체 근거가 아닙니다. 이후 현재 intent를 색인 재예약하거나 실패 재시도하면 새 요청 세대에서 다시 관찰하며, 그 intent의 실제 완료만 성공으로 알립니다. 최초 조회가 실패해도 예약 이후 시작한 후속 network 조회가 성공하면, 현재 요청 세대·slug·Product·intent가 일치하는 완료 응답으로 cached terminal fence를 해제합니다. Apollo cache가 값과 객체 참조를 재사용해도 성공을 한 번 알리며, 성공한 조회 없는 cached terminal이나 예약 전 in-flight·이전 route/request·다른 Product/intent 응답은 완료 근거가 아닙니다. 실패 동기화 재시도의 후속 조회·대기 갱신·알림도 현재 제품과 요청 세대에 귀속되므로, 제품 이동·재방문·새 action·unmount 뒤 이전 응답이 현재 조회를 되돌리거나 알림을 표시하지 않습니다. 이 화면 권한 해제는 이미 서버에 재예약된 intent·job을 취소하지 않습니다. 미존재·미발행 Product와 intent 기록 실패는 GraphQL 오류입니다.

격리 PostgreSQL 17/MongoDB 8 검증은 로컬 `darun_content_sync` DB만 허용하며 환경변수가 없으면 명시적으로 SKIPPED입니다. PR CI는 임시 서비스와 아래 suite, migration completeness 및 Node 26의 실제 7개 Lambda handler·전체 resolver schema 초기화를 연결합니다. 합성 모델·관리자 인증 fixture만 사용하며 운영 DB, 기존 volume, 원격 모델을 사용하지 않습니다.

PR CI는 MongoDB 8 이미지의 Linux 6.19 기동 호환 문제를 피하려고 `ubuntu-22.04` 실행기를 사용합니다([SERVER-121912](https://jira.mongodb.org/browse/SERVER-121912)). 실행기를 변경할 때는 PostgreSQL·MongoDB 서비스의 health check와 실제 저장소 통합 검사가 모두 통과하는지 확인합니다.

```bash
CONTENT_SYNC_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55447/darun_content_sync CONTENT_SYNC_TEST_MONGODB_URI=mongodb://127.0.0.1:27047 CONTENT_SYNC_TEST_PROXY_PORT=27048 pnpm --filter graphql-api exec vitest run __tests__/contentSync.mongodb.test.ts __tests__/contentSyncMigration.test.ts
```

## 상품 공개 중지와 재공개

`PRODUCT_VISIBILITY_WRITES_ENABLED`는 기본값이 `false`입니다.

1. DB migration, GraphQL API와 검색 worker, 관리자 웹, 서비스 웹과 Visual을 배포합니다.
   이전 공개 응답의 CDN 캐시가 만료되거나 제거될 때까지 쓰기를 비활성 상태로 유지합니다.
2. 쓰기가 비활성화된 동안 동일 revision의 격리 환경에서 중지 전 조회로 브라우저 캐시를 채운 뒤
   중지·재공개에 따라 공개 상세, 검색, 카테고리, 랭킹, 대안, Visual, 기능과 이미지 metadata,
   Markdown과 사이트맵 결과가 바뀌는지 확인합니다. 검색 worker의 실패·재시도와 이전 revision의
   지연 도착도 확인합니다. 운영에서는 이 검증을 통과한 revision이 각 공개 앱과 worker에 배포됐는지 확인합니다.
3. GitHub `prod-graphql` 환경 변수 `PRODUCT_VISIBILITY_WRITES_ENABLED`를 `true`로
   설정하고 현재 `trunk`의 `Production Deploy`를 수동 실행합니다. 배포와 운영 GraphQL
   검증이 통과한 뒤 발행된 상품의 관리자 상세에 공개 상태 변경 버튼이 나타나는지 확인합니다.
4. 쓰기를 중단할 때는 같은 변수를 `false`로 바꾸고 현재 `trunk`를 다시 배포합니다.
   운영 GraphQL 검증이 통과하고 변경 버튼이 사라지는지 확인합니다.
   중지된 상품은 계속 숨겨지므로 롤백할 때도 공개 상태를 확인하는 버전을 사용합니다.

중지와 재공개는 최초 발행일과 주소를 그대로 유지합니다. 공개 상태나 기능 이미지 연결의
변경은 소개·기능 검토의 원문 revision을 바꾸지 않습니다. 중지가 저장되면
GraphQL 공개 조회에서 즉시 제외됩니다. 검색 worker는 같은 revision으로
검색 문서를 비활성화합니다. 색인 반영 상태는 관리자에서 별도로 확인하고,
실패 시 기존 검색 색인 다시 요청으로 최신 revision을 다시 처리할 수 있습니다.

## UX 플로 기능 출시 절차 (VISUAL_FLOW_WRITES_ENABLED)

UX 플로 API는 `VISUAL_FLOW_WRITES_ENABLED` 환경 변수로 쓰기를 제어합니다. 값이 정확히 `true`일 때만 플로 생성·수정·삭제 mutation이 동작하고, 값이 없거나 `false`, 그 외 어떤 값이어도 Admin 권한 검사를 통과한 뒤 DB 작업 전에 `product-flow/writes-disabled` 오류로 거절합니다. 조회와 "플로가 참조 중인 스크린샷 삭제·플랫폼 변경 거절" 방어는 flag 값과 무관하게 항상 동작합니다. 기본값은 `false`입니다.

운영 활성 상태의 기준은 GitHub **Settings → Environments → prod-graphql → Environment variables**의 `VISUAL_FLOW_WRITES_ENABLED`입니다. 승인된 `true` 또는 `false`를 이곳에 기록하며 같은 이름의 repository/organization 변수는 두지 않습니다. `Production Deploy`는 모든 배포 진입 경로에서 이 값을 SST에 전달하고, 미설정·빈 값이면 `false`를 전달합니다. SST도 환경변수 누락 시 `false`를 사용합니다. 활성화 후 연속 배포에서도 `true`가 유지되며, 같은 코드 revision을 다시 배포해 `false`로 비활성화할 수 있습니다. Lambda 환경변수만 직접 수정하면 다음 배포에서 기준 설정으로 돌아가므로 이 절차에서 직접 수정하지 않습니다.

수동 CLI 배포도 위 기준 설정을 확인하고 같은 승인값을 `VISUAL_FLOW_WRITES_ENABLED` 환경변수로 명시해 실행합니다. 아래는 비활성화 예시이며 활성 배포는 이 값만 `true`로 지정합니다. 운영 자격 증명과 나머지 필수 환경변수는 먼저 준비해야 합니다. 값을 생략하면 GitHub 설정을 자동 조회하지 않으며 SST 기본값 `false`가 적용됩니다.

```bash
VISUAL_FLOW_WRITES_ENABLED=false INFRA_ENV=prod RUNNING_ENV=prod pnpm --filter graphql-api deploy
```

이 기능의 DB 확장과 두 Vercel 웹(admin-web, visual-web) 배포가 겹치지 않도록, 아래 순서를 그대로 따릅니다. 각 단계에서 확인이 실패하면 해당 시점 이후 단계를 진행하지 않습니다.

### 사전 확인

1. Vercel 콘솔에서 두 웹(production `darun-admin`, `darun-visual`)의 **domain assignment(자동 도메인 할당)을 중지**합니다. 출시 절차가 끝날 때까지 자동 할당이 새 deployment를 프로덕션 도메인에 붙이지 않아야 합니다.
2. 두 웹의 현재 프로덕션 deployment URL과 커밋을 기록해 둡니다. 승격 실패 시 Instant Rollback 대상입니다.
3. 플로 스키마 확장 migration을 격리 환경에서 먼저 실행해 성공을 확인합니다. migration이 실패하면 이후 단계를 진행할 수 없습니다. GitHub Actions의 `Run Database Migrations` 단계는 `continue-on-error`가 없으므로 migration 실패 시 배포가 중단됩니다.
4. GitHub Secrets(`DATABASE_URL`, Vercel 토큰, AWS 자격 증명)과 Vercel 권한이 현재 계정에서 유효한지, 두 웹과 API의 기존 프로덕션 상태가 정상인지 확인합니다. 하나라도 확인되지 않으면 병합·승격을 진행하지 않습니다.

### 배포

1. 최초 출시 전에는 `prod-graphql`의 `VISUAL_FLOW_WRITES_ENABLED`를 `false`로 기록합니다. `trunk`에 병합하면 품질 검사 → migration 순으로 실행되고 새 API는 플로 쓰기를 거절합니다. 이미 출시한 이후의 일반 배포는 기록된 활성 상태를 유지합니다.
2. 새 API 배포가 끝나면 Lambda의 `CodeSha256`이 GitHub Actions 로그의 배포 결과와 일치하는지, CloudFormation `LastUpdateStatus`가 `COMPLETE`인지, Lambda가 전체 트래픽을 받고 있는지(별칭 가중치 100%), 최대 `Timeout` 설정이 의도한 값인지를 AWS 콘솔에서 확인합니다.
3. 확인이 모두 끝나면 `prod-graphql` 환경 변수 `VISUAL_FLOW_WRITES_ENABLED`를 정확히 `true`로 저장합니다(대소문자·공백 구분). `Production Deploy`를 같은 `trunk` revision으로 수동 실행하고, 2번의 배포 확인과 읽기 전용 GraphQL smoke check를 다시 통과한 뒤 웹 승격을 진행합니다. 이후 배포도 이 설정을 사용합니다.
4. Vercel 콘솔에서 같은 커밋의 새 deployment가 두 웹 모두 **staged** 상태로 존재하는지 확인합니다. 커밋 해시가 일치하지 않으면 승격하지 않습니다.
5. **admin 승격**: admin-web의 staged deployment를 프로덕션으로 승격하고, admin-web에서 제품 상세 → 플로 등록·수정·삭제가 동작하는지 확인합니다.
6. **visual 승격**: visual-web의 staged deployment를 프로덕션으로 승격하고, `/flows` 목록·검색·필터와 `/flows/[id]` 단계 탐색이 동작하는지 확인합니다.
7. 두 웹의 검증이 모두 끝났을 때만 domain assignment를 복구합니다.

### 승격·검증 실패 시 복구

- 두 웹 중 하나라도 승격이 실패하거나 검증이 실패하면, **바뀐 두 웹 모두** 사전에 기록해 둔 기존 deployment로 Instant Rollback합니다.
- 롤백 후에도 새 API, DB 확장, 스크린샷 삭제 방어는 그대로 유지합니다. `prod-graphql`의 `VISUAL_FLOW_WRITES_ENABLED`를 `false`로 저장하고 같은 `trunk` revision으로 `Production Deploy`를 다시 실행합니다. 배포와 읽기 전용 smoke check 완료 후 Lambda에 `false`가 반영됐는지 확인합니다. 이 배포가 끝나기 전에는 쓰기가 비활성화됐다고 판단하지 않습니다.
- 복구와 재시도 동안 domain assignment는 계속 꺼 둡니다. 재시도는 사전 확인부터 다시 시작하며, 두 신규 웹이 모두 성공한 뒤에만 자동 할당을 복원합니다.
- Instant Rollback 자체가 실패하면 이후 승격을 시도하지 않고 운영 장애로 처리합니다. (장애 처리 절차를 따릅니다.)

### 비고

- 격리 환경 검증은 flag 기본 동작(true/false/누락·오타), flag `false`에서도 참조 화면 삭제 방어가 유지됨, mutation 실패 시 입력 보존을 확인합니다. 위 절차의 AWS/Vercel 콘솔 조작은 실제 프로덕션에서 수행하는 작업이므로 격리 환경 검증과 혼동하지 않습니다.

## 외부 정리 체크리스트 (수동 작업)

원격 `dev` 환경을 제거함에 따라, 저장소 외부의 클라우드 리소스와 설정을 정리해야 합니다. 아래 항목은 수동으로 진행하며, 서비스 영향도를 꼭 확인하고 실행해야 합니다.

- [ ] **GitHub environment 정리**:
  GitHub 저장소 설정에서 사용하지 않는 `dev-graphql` environment를 제거합니다.
- [ ] **AWS Stack 삭제**:
  실제 유입되는 트래픽이 없는 것을 확인한 다음, AWS CloudFormation 또는 Serverless로 생성된 `dev-graphql-api` 스택을 삭제합니다.
- [ ] **Vercel 설정 검토**:
  사용자 웹, 어드민 웹, 비주얼 웹의 Vercel preview 및 dev 환경 설정을 점검하고 불필요한 연결을 끊습니다.
- [ ] **Sentry 환경 검토**:
  Sentry 대시보드에서 dev 환경으로 들어오는 이벤트를 필터링하거나 더 이상 쓰지 않는 dev 환경 관련 데이터를 정리합니다.
- [ ] **Cloudinary 폴더 검토**:
  Cloudinary 미디어 라이브러리에서 dev 전용으로 사용하던 업로드 폴더를 정리합니다. 프로덕션 환경(`RUNNING_ENV=prod`)에 영향을 주지 않도록 주의합니다.
- [ ] **개발용 시크릿(Secrets) 정리**:
  외부 서비스나 GitHub Secrets에 등록되어 있던 dev 환경용 API 키와 인증 토큰 정보를 삭제합니다.
- [ ] **Serverless Framework 정리**:
  GitHub Secrets의 `SERVERLESS_ACCESS_KEY`를 삭제합니다. Serverless Dashboard `croco/darun` 앱을 정리합니다. SST 마이그레이션 전환 완료 후 기존 `prod-graphql-api` CloudFormation 스택을 AWS 콘솔 또는 `serverless remove --stage prod`로 삭제하고, `darun-deploy-bucket` S3 버킷의 serverless 배포 아티팩트를 비웁니다.

상품 소개 후보의 `baseDescriptionHash`와 번역 `description`/`content`의 `sourceHash`는 `document:v1:` 형식을 사용합니다. 문서에서는 CRLF만 LF로 통일하고 코드 들여쓰기와 끝 공백을 보존합니다. 이름·제목·요약의 기존 trim 계약은 유지합니다. 기존 형식의 문서 번역은 원문으로 fallback하며 재번역이 필요하고, 미적용 소개 후보는 다시 생성해야 합니다. 이미 적용한 후보의 재요청은 기존 `alreadyApplied` 응답을 유지합니다. 기존 hash를 새 원문에 맞춰 자동 갱신하지 않습니다.

## 코드 품질

### Tier 메모 저장과 migration

Tier SQL은 trunk에 merge하면 배포 workflow가 새 웹보다 먼저 운영 DB에 적용합니다. 새 SQL은 지금 운영 중인 웹이 그대로 동작하는 변경이어야 합니다.
이력이 없는 수동 적용 DB에서는 자동 배포가 멈추며, [Tier DB 이력 등록 절차](apps/tier-web/README.md#처음-한-번-수동-적용-이력-등록)로 한 번 등록합니다. `drizzle-kit migrate`로 초기 DDL을 다시 실행하지 않습니다.
`memos.app_id`의 유일 제약으로 병렬 최초 저장은 먼저 저장한 메모만 남습니다.
관리자 목록은 단일 객체인 메모 응답을 읽으며, PostgREST schema cache 갱신 전의 배열 응답도 보존해서 표시합니다.
수정과 삭제는 편집기가 마지막으로 받은 메모의 `updated_at`이 그대로일 때만 DB가 반영합니다. 편집하는 동안 목록이 새 메모를 받아 오면 그 사실을 알리고 그 메모를 기준으로 삼습니다. 그 뒤에 메모가 또 바뀌었으면 저장하지 않고 입력과 최신 메모를 함께 보여 주며, 다시 저장하면 그 최신 메모를 기준으로 반영합니다. 빈 내용은 해당 앱의 메모를 삭제합니다.
기존 중복 메모가 있으면 migration은 자료를 보존한 채 `Duplicate app memos` 오류로 중단합니다.
중복 본문을 보존·대조해 명시적으로 정리한 뒤 다시 적용하며 자동 삭제나 병합은 하지 않습니다.
수동 스키마 복구도 같은 유일 제약을 확인하고 중복 자료를 임의로 지우지 않습니다.

격리 로컬 `darun_memo_integrity` PostgreSQL과 그 DB를 연결한 PostgREST를 준비하고
`MEMO_TEST_DATABASE_URL`·`MEMO_TEST_POSTGREST_URL`을 지정해
`pnpm --filter tier-web exec vitest run src/app/admin/app-memo.pg.test.ts`로 검증합니다.
검사는 빈 DB만 허용하며 migration·실제 Supabase 요청·동시 저장·조회·수정·삭제와 중복 자료 보존을 확인합니다.
인증과 Next.js 캐시 무효화는 합성이며 운영 DB를 사용하지 않습니다. 두 URL이 없으면 이 통합 검사는 건너뜁니다.

### PostgreSQL 무결성 검사

PR CI는 임시 PostgreSQL 17 서비스에 suite별 전용 DB를 생성하고 실제 migration을 적용합니다.
작업 설정·번역 저장·소개 적용/materialization, 대안 교체의 rollback·병렬 실행,
fresh evidence·lease 복구, 플로 상세의 동시 수정·삭제, migration baseline을 검사합니다. 외부 공급자는 mock으로 대체하며 운영 자격 증명은 사용하지 않습니다.
CI 전용 reporter는 `REQUIRED_POSTGRES_GROUP`으로 필수 suite와 URL을 연결합니다.
필수 URL·suite 수집 누락이나 skip/todo/실패가 하나라도 있으면 명령을 실패시키고,
suite별 실행 건수와 skip 건수를 기록합니다. lease 검사는 `W4_PG=1`과 명시적인 로컬
`darun_lease_integrity` DB만 허용하며 기존 개발 DB를 기본값으로 사용하지 않습니다.

일반 `pnpm test`는 URL 또는 opt-in이 없는 DB suite를 계속 건너뜁니다. 직접 검증하려면
**격리된 로컬 PostgreSQL**에 아래 URL에 해당하는 DB를 먼저 생성하고 세 그룹을 CI와 같은 명령으로 실행합니다.
예시 포트는 PR CI와 같은 `55437`입니다. 각 suite가 자기 DB의 migration을 준비합니다.

```bash
export JOB_CONFIG_ATTEMPTS_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_job_config_attempts
export TRANSLATION_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_translation_integrity
export ATOMIC_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_atomic_integrity
export ALTERNATIVE_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_alternative_integrity
export PRODUCT_DETAIL_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_detail_freshness
export RELATED_FLOW_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_related_flows
export ADMIN_FLOW_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_admin_flows
export ADMIN_JOB_HISTORY_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_job_history
export PRODUCT_CONTENT_REVIEW_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_product_reviews
export PRODUCT_USAGE_CONDITIONS_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_product_usage_conditions
export PRODUCT_CANDIDATES_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_product_candidates
export COMPANY_CORRECTION_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_company_corrections
export VISUAL_SAVE_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_visual_save
export VISUAL_APP_SEARCH_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_visual_app_search
export FLOW_DETAIL_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_flow_detail
export DESCRIPTION_EVIDENCE_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_description_integrity
export W4_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_lease_integrity
export MIGRATION_BASELINE_TEST_DATABASE_URL=postgresql://sync:sync@127.0.0.1:55437/darun_migration_baseline
export W4_PG=1
reporter="$PWD/apps/graphql-api/scripts/required-postgres-reporter.ts"
REQUIRED_POSTGRES_GROUP=baseline pnpm --filter graphql-api exec vitest run __tests__/migrationBaseline.pg.test.ts --reporter=default --reporter="$reporter"
REQUIRED_POSTGRES_GROUP=graphql pnpm --filter graphql-api exec vitest run __tests__/jobConfigAttempts.pg.test.ts __tests__/translationIntegrity.pg.test.ts __tests__/alternativeReplacement.pg.test.ts __tests__/productDetailFreshness.pg.test.ts __tests__/screenshotFlowPagination.pg.test.ts __tests__/adminProductFlowPagination.pg.test.ts __tests__/adminJobHistory.pg.test.ts __tests__/adminProductContentReview.pg.test.ts __tests__/adminProductUsageConditions.pg.test.ts __tests__/existingProductCandidates.pg.test.ts __tests__/adminCompanyCorrections.pg.test.ts --reporter=default --reporter="$reporter"
REQUIRED_POSTGRES_GROUP=products pnpm --filter @darun/products-datasource exec vitest run src/__tests__/W3AtomicApplyMaterialize.pg.test.ts src/__tests__/descriptionEvidence.postgresql.test.ts src/__tests__/W4JobLeaseRecovery.pg.test.ts src/__tests__/ProductFlowDetail.pg.test.ts src/__tests__/VisualSave.pg.test.ts src/__tests__/VisualAppSearch.pg.test.ts --reporter=default --reporter="$reporter"
```

PR을 올리기 전에 아래 명령이 모두 통과해야 합니다.

```bash
pnpm audit --audit-level=critical  # Critical 의존성 취약점 검사
pnpm lint           # oxlint(type-aware 포함) + oxfmt 포맷 검사
pnpm typecheck      # tsrs 타입 검사
pnpm test           # 오프라인 평가 회귀 + Vitest 단위 테스트
pnpm test:coverage  # 커버리지 포함 테스트 (lcov/html 리포트 생성)
```

`pnpm typecheck`는 각 패키지의 `tsconfig.json`을 `tsrs`로 검사합니다. 개별 패키지는 `pnpm --filter <package-name> typecheck`로 검사할 수 있습니다. `tsc` 검사는 실행하지 않습니다.

PR CI와 GraphQL 배포 전 quality 검사의 전체 패키지 검사는 `pnpm run typecheck --concurrency=4 -- --checkers 1`을 사용합니다. 로컬 명령과 tier-web 단독 CI 검사는 기본 옵션을 사용합니다. 실행 조건별 비교와 선택 근거는 [CI 성능 측정 결과](docs/tsrs-ci-performance.md)에 기록합니다.

`tsrs`는 버전을 고정하고 `--noEmit --incremental false`로 실행해 JavaScript를 출력하지 않습니다. `typescript` 의존성은 Next.js 빌드, Lambda의 decorator metadata 변환과 테스트에서 사용하는 TypeScript API를 위해 유지합니다. 새 패키지의 `typecheck` 스크립트도 `tsrs --noEmit --incremental false`로 정의합니다.

`pnpm lint`는 저장소 루트에서 한 번 실행하며 모든 패키지의 JS/TS 소스를 검사합니다. 패키지별 `lint` 스크립트는 두지 않습니다. 규칙은 `oxlint.config.mts`, 포맷은 `.oxfmtrc.json`에 있고, type-aware 규칙은 `tsrs-lint`(`OXLINT_TSGOLINT_PATH`)로 실행하며 모두 error입니다. 테스트에서 mock 메서드를 `expect()`나 `vi.mocked()`에 넘길 때는 `@darun/utils-vitest-config/testing`의 `mockedMethods(obj).method`로 참조해 `unbound-method`를 지킵니다.

`tsrs performance` 워크플로는 수동 실행용입니다. 기본 브랜치에 워크플로가 반영된 뒤 GitHub Actions에서 실행하면, Ubuntu 22.04·DB 서비스 조건의 전체 검사와 Ubuntu 최신 실행기의 앱별 검사를 비교합니다. Turbo 결과 캐시를 끄고 각 설정을 3회 실행하며, 매번 별도 cgroup v2의 `memory.peak`로 모든 하위 프로세스의 최대 메모리를 측정합니다. 원본 측정값과 로그는 workflow artifact에 보관합니다. 측정 도구의 회귀 테스트는 `python3 -B -m unittest discover -s scripts -p 'test_benchmark_tsrs.py'`로 실행합니다.

oxlint와 oxfmt 설정은 `__generated__`, `dist`, `build`, `coverage` 생성물과 Next.js가 생성하는 `.next/`, `next-env.d.ts`를 제외합니다. oxlint는 `.gitignore`를 따라 `node_modules`를 탐색하지 않습니다.

`node --test scripts/lint-coverage.test.mjs`는 임시 workspace에서 실제 루트 lint 명령을 실행합니다. 여러 패키지의 깊은 TS/TSX/MJS/CJS 파일 오류를 거절하는지, 오류를 고치면 통과하는지, 생성물의 잘못된 문법은 검사하지 않는지 확인하며 PR CI에서도 실행합니다. 임시 workspace는 설치된 도구를 공유하고 별도 의존성을 설치하지 않습니다.

GraphQL 변경은 Node.js 26에서 `pnpm --filter graphql-api build:lambda`와 `pnpm --filter graphql-api verify:lambda`도 실행합니다. 이 검사는 번들 초기화뿐 아니라 실제 resolver 스키마와 커밋된 `schema.graphql`의 일치 여부를 확인합니다.

작업 복구 tick은 검색 동기화·조사·소개·번역·스크린샷 정리를 종류별로 병렬 실행합니다. 각 종류는 DB 연결 하나와 최대 10초를 사용하며 Lambda 잔여 시간의 마지막 2초는 정리에 남깁니다. DB statement는 최대 1초, SQS 전송은 최대 2초로 제한합니다. 복구 전송은 SDK 내부의 중단할 수 없는 재시도 대기를 피하려고 한 번만 시도하며, 실패한 전송은 다음 tick에 맡깁니다. 일반 호출의 SDK 재시도 설정은 유지합니다. 기한이 되면 SQS를 중단하고 DB driver를 종료한 뒤 소켓이 닫힐 때까지 기다립니다. 종료 시 미완료 transaction은 rollback되고, 이미 commit된 dispatch 예약은 기존 만료 규칙에 따라 다음 tick이 재발견합니다. SQS 수락 뒤 응답만 유실된 경우에는 기존 worker claim으로 중복 업무 실행을 막습니다. 종류별 `recovered`·`attempted`·`queued`·`timedOut`·`failed`를 로그에 남기며, 조사·소개·번역의 `recovered`는 전송 도중 기한이 지나도 예약한 전체 건수입니다. 전송 시도를 업무 완료로 기록하지 않습니다. 격리 로컬 `darun_recovery` DB의 `RECOVERY_TEST_DATABASE_URL`을 지정하고 `pnpm --filter graphql-api exec vitest run __tests__/jobRecoveryTick.pg.test.ts`로 큐 지연 격리·중첩 tick·예약 rollback·TLS 소켓 종료를 검증합니다. PR CI는 필수 PostgreSQL reporter로 이 검사를 skip 없이 실행합니다. `recoveryQueueSignal.test.ts`는 합성 자격 증명과 loopback SQS HTTP fixture에서 다섯 큐의 실제 전송 취소와 Retry-After 응답 후 재시도 대기 생략을 확인합니다.

GraphQL SDL이나 원본 operation을 변경하면 `pnpm --filter @darun/provider-graphql codegen`으로 클라이언트 문서·타입을 갱신합니다. `pnpm --filter @darun/provider-graphql check:codegen`은 같은 설정으로 임시 디렉터리에 생성해 `libs/__generated__`와 비교하며 저장소 파일을 덮어쓰지 않습니다. 차이가 있으면 파일 경로와 재생성 명령을 안내하고 실패하며, PR CI에서도 실행합니다. 더 이상 생성되지 않는 파일은 별도로 제거합니다.

상품 링크·기능·상품/기능 스크린샷·수동 대안의 저장소는 요청 사이에 조회 결과를 캐시하지 않습니다. 같은 tick의 여러 parent ID는 계속 하나의 SQL로 조회하며, 다른 연결이 commit한 변경은 같은 reader의 다음 조회에서 읽습니다. `productDetailFreshness.pg.test.ts`는 별도 로컬 DB에서 수정·삭제·빈 목록의 추가, rollback과 배치 횟수를 검증합니다.

관리자는 상품 상세에서 함께 쓰는 서비스와 사용 맥락을 연결하고, 실제 연동을 확인한 경우에만 그 방식을 기록할 수 있습니다. 이 관계는 한 방향이며 기존 대안 순위와 별도로 표시합니다. 기준이나 대상 상품이 비공개이면 공개 목록에 나오지 않습니다. 배포 시 migration을 API보다 먼저 적용하고, 새 API가 배포되기 전에는 새 웹의 해당 영역을 사용할 수 없습니다. 격리 로컬 `darun_companion_products` DB의 `COMPANION_PRODUCTS_TEST_DATABASE_URL`을 지정해 `pnpm --filter graphql-api exec vitest run __tests__/companionProducts.pg.test.ts`를 실행합니다. PR CI는 해당 DB 검사에서 skip을 허용하지 않습니다.

목록 API의 `productsByCategory`와 `visualApps`는 기본 24개씩 반환합니다. 호출자는 `pageInfo.endCursor`와 `hasNextPage`로 이어 읽으며, 목록 표시를 위해 모든 페이지나 각 앱의 화면 목록을 미리 읽지 않습니다. 앱 카드에는 `coverScreenshot`과 `screenshotCount`를 사용합니다. 상품의 태그·추천 수는 선택된 필드만 배치 조회하며, 변경 가능한 데이터를 읽는 상품 ID loader는 요청 사이에 결과를 보관하지 않습니다.

Visual 앱 자동완성의 `visualAppSuggestions(query, first)`는 기존 상품 검색의 오타·동의어 매칭을 사용합니다. 카탈로그와 같은 공개·스크린샷 보유 조건으로 대상 앱 ID를 조회하고, 검색 결과에 개수 제한을 적용하기 전에 이 조건으로 후보를 거릅니다. 검색어와 이름·slug·이전 이름이 같은(띄어쓰기 차이는 무시) 대상 앱이 색인 결과에 없으면 더하고, 이때는 일치하는 앱이 앞에 오도록 다시 정렬해 `first`개를 반환합니다. 추천 앱의 공개·스크린샷 보유 조건은 응답을 만들 때 다시 확인합니다. `first`는 기본 8개이며 1~8개를 허용합니다. Visual 웹이 해당 필드가 없는 이전 API에 연결되면 카탈로그의 이름·slug 검색으로 제안합니다.

상품의 `voteCount`는 조회 실패 시 `null`, 실제 추천이 없으면 `0`을 반환합니다.
상세·카테고리·대안·비교 화면은 마지막으로 읽은 수치를 유지하면서 실패를 안내하고,
‘추천 수 다시 조회’는 해당 상품의 읽기 query만 실행합니다. 투표 mutation을 다시 실행하지 않습니다.
nullable 응답을 처리하는 웹을 먼저 배포한 뒤 API를 배포할 수 있습니다. 새 웹의 재조회는
기존 `productBySlug`를 사용하므로 새 API 필드를 먼저 제공할 필요가 없습니다.
종합 랭킹과 홈의 인기 랭킹은 순위가 추천 수와 등록 시점을 함께 반영하므로 추천 수를 보이지 않습니다.
최근 7일 랭킹은 기간 안에 받은 추천 수만 보입니다.

계정에 화면·플로를 저장할 때는 `setVisualScreenshotSave(input: { id, saved })`와 `setVisualFlowSave(input: { id, saved })`를 사용합니다. `saved`는 원하는 최종 상태이며, 응답을 받지 못해도 같은 목표로 재시도합니다. 같은 목표의 중복 요청은 기존 저장 시각을 바꾸지 않습니다. 기존 `toggleVisual*Save`는 호환성을 위해 유지하지만 재시도마다 의도가 반전되므로 신규 소비자는 사용하지 않습니다. 두 API는 계정·대상별 같은 transaction 잠금을 사용합니다. 새 클라이언트를 배포하기 전에 두 set mutation을 제공하는 GraphQL API를 먼저 배포해야 합니다.

저장함의 `myVisualSavedScreenshots`·`myVisualSavedFlows`는 `pageInfo.endCursor`를 `after`로 전달해 이어 읽습니다. 커서는 계정·종류와 저장 행의 `(created_at, id)`를 서명하며 시각의 마이크로초를 보존합니다. 앞 항목이나 경계 행을 삭제해도 경계 뒤의 살아 있는 저장이 밀리지 않으며 새 선두 저장은 처음부터 다시 조회할 때 나타납니다. 더보기 실패는 같은 커서로 재시도하고 카드 ID 중복을 방어합니다. 기존 `page` 호출은 유지하지만 `after`가 있으면 offset을 사용하지 않습니다. 새 웹보다 `after`를 제공하는 API를 먼저 배포해야 합니다. 기존 ID 전용 목록은 그대로 유지합니다.

`VISUAL_SAVE_TEST_DATABASE_URL`을 격리 로컬 `darun_visual_save` DB로 지정하고 `pnpm --filter @darun/products-datasource exec vitest run src/__tests__/VisualSave.pg.test.ts`를 실행하면 병렬 목표 저장·해제, 기존 토글 직렬화, 저장 시각·목록·개수와 계정·대상별 독립성을 검증합니다. PR CI는 전용 DB와 필수 PostgreSQL reporter로 skip 없이 실행합니다.

공개 화면의 `VisualScreenshot.flows(first, after)`는 `edges { cursor node }`와 `pageInfo`를 반환합니다. `first`의 기본값은 8이고 1~48을 허용합니다. 플로 ID 내림차순으로 읽으며 다음 페이지에는 같은 화면의 `pageInfo.endCursor`를 전달합니다. `hasNextPage`가 false이면 순회를 마칩니다. 범위를 벗어난 크기와 잘못된 커서는 `product/invalid-args`로 거절합니다. 카드에는 제목·커버·단계 수가 포함됩니다. 플로 본문과 전체 단계는 `visualFlow(id)`에서 읽을 수 있습니다.

기존 배열을 읽던 소비자는 connection으로 이관해야 합니다. GraphQL API와 Visual 웹의 배포·롤백 버전을 함께 맞춥니다. 버전이 어긋나는 동안 관련 목록 요청이 실패할 수 있습니다. Visual 웹은 추가 페이지가 실패하면 읽은 카드를 보존하고 같은 커서로 재시도합니다.

격리 로컬 `darun_related_flows` DB를 `RELATED_FLOW_TEST_DATABASE_URL`로 지정한 뒤 `pnpm --filter graphql-api exec vitest run __tests__/screenshotFlowPagination.pg.test.ts`를 실행합니다. 1,000개 연결의 SQL 한도·전체 순회·공개 범위와 입력 오류를 검사합니다. PR CI도 같은 테스트를 skip 없이 실행합니다.

소개 생성 `generateProductDescription(input: { slug, requestId })`와 실패 작업 재시도
`retryProductDescriptionJob(id, requestId)`는 UUID v4 요청 ID를 받습니다. 같은 ID의 재전송은
같은 작업과 저장된 후보를 반환하며, 다른 상품이나 재시도 부모에 재사용하면
`IDEMPOTENCY_KEY_CONFLICT`로 거절합니다. 관리자는 응답에서 작업 ID를 확인할 때까지
같은 탭의 `sessionStorage`에 요청 ID를 보존하므로 새로고침 뒤 다시 눌러도 같은 요청을
복구합니다. 성공 응답을 확인한 뒤 명시적으로 다시 생성하면 새 ID를 사용합니다.
저장소 접근이 차단되면 복구할 수 없는 요청을 보내지 않고 오류를 알립니다.

배포는 `0022_overrated_cable.sql`의 nullable 요청 키·고유 인덱스를 먼저 적용하고,
새 GraphQL API를 배포한 뒤 관리자 클라이언트를 배포합니다. 기존 행과 요청 ID를
생략하는 이전 클라이언트는 그대로 동작하지만 이전 클라이언트의 재전송은 중복 방지를
보장하지 않습니다. 완료된 작업의 후보·적용 이력과 기존 claim/lease/recovery는 유지합니다.

관리자 `translationJobs`는 기본 50건, `limit` 1~100 정수와 `offset` 0 이상의 안전한 정수를 허용합니다. `status`는 `pending`, `in_progress`, `completed`, `failed`, `superseded`만 허용하며 생략 또는 `null`이면 전체 상태를 조회합니다. 잘못된 입력은 서비스와 SQL 실행 전에 `translation/invalid-job-list-args`로 거절하며 저장소 직접 호출에도 같은 검증을 적용합니다. 입력 오류를 정상 빈 목록으로 처리하거나 한도 안으로 자동 보정하지 않습니다.
관리자 작업 목록은 `translationJobPage`와 `productDescriptionJobPage`로 각각 100건씩 읽습니다.
`nextCursor`가 있으면 같은 작업 종류와 상태의 다음 요청에 `after`로 전달합니다. 커서는 마지막 행의 생성 시각을 마이크로초까지 보존하고, 같은 시각의 행은 ID 내림차순으로 이어 읽습니다. 앞쪽 작업이 상태 필터에서 빠지거나 새 작업이 추가되어도 이전 경계 뒤에서 이어집니다.
갱신은 첫 페이지를 요청한 뒤 열린 페이지 수만큼 새 경계로 다시 읽습니다. 더보기 실패 시 기존 행을 유지하고 같은 커서로 재시도합니다.
기존 `translationJobs`와 `productDescriptionJobs`의 offset 호출은 계속 지원합니다. 관리자 웹이 먼저 배포되어 API에 페이지 필드가 아직 없으면 기존 offset 목록으로 읽습니다. 다음 갱신에서 새 필드를 사용할 수 있으면 커서로 이어 읽습니다.

격리된 로컬 `darun_job_history` DB를 `ADMIN_JOB_HISTORY_TEST_DATABASE_URL`로 지정하고
`pnpm --filter graphql-api exec vitest run __tests__/adminJobHistory.pg.test.ts`를 실행하면 두 목록에서 상태 변경·신규 삽입 전후의 페이지 경계와 권한을 확인할 수 있습니다.

번역·소개 작업의 단건/목록 조회는 SELECT가 성공한 경우에만 `null`/빈 목록을 반환합니다. 접속·시간 초과는 `database/read-unavailable`, 테이블·컬럼 등 스키마 불일치는 `database/read-schema-invalid`, 나머지 조회 실패는 `database/read-failed`로 전달하며 SQL·parameter·원시 cause를 포함하지 않습니다. 관리자 목록은 일부 조회가 실패해도 이미 읽은 행과 오류 안내를 함께 표시합니다. 목록의 다시 시도와 후보 ID 다시 열기는 조회만 반복하며 작업 생성·큐 전송을 자동 실행하지 않습니다.

Next.js 버전은 workspace catalog와 override를 함께 갱신하며 모든 웹 앱은 catalog를 사용합니다. OpenTelemetry API는 웹과 서버 SDK의 공통 호환 범위인 `1.9.1`로 통합합니다. 서로 다른 peer 버전으로 Drizzle 타입이 중복 생성되는 것을 방지하며, Lambda의 Sentry·profiling SDK `10.38.0`과 기존 서버 계측 설정은 유지합니다. 의존성 취약점은 감사 기준을 낮추거나 제외하지 않고 수정 버전과 잠금 파일을 함께 갱신합니다.

HTML/Markdown 의미 전환의 공통 원문과 영어 기대값은 `libs/translation/datasource/src/__tests__/descriptionMeaningTransitions.fixture.ts`에서 관리합니다. 단위 검사와 DB 통합 검사는 같은 입력만 공유하며, 영어 기대값은 생산 비교 함수나 번역 응답으로 계산하지 않는 명시적 리터럴을 유지합니다. 자격 증명 거절 사례는 `apps/graphql-api/__tests__/llmSettingCredential.fixture.ts`에서 실행 시 생성하며, HTTP와 SDK 검사 각각의 URI 인코딩 차이는 해당 검사에 남깁니다.

모델 선택 검사는 모델 ID가 표시되어 목록 로딩이 끝난 뒤 버튼의 접근성 역할·검색 필터·선택 결과를 확인합니다. 로딩을 기다리는 동안 접근성 트리 전체를 반복 탐색하지 않으며, 개별·전역 timeout은 늘리지 않습니다.

공개 매거진 목록 `publishedMagazines(first, after)`는 배열 대신 `edges { cursor node }`와 `pageInfo`를 반환합니다. 기본 24건·최대 100건이며 `publishedAt DESC, id DESC` 순서의 서명된 커서를 사용합니다. 다음 페이지에는 응답의 `pageInfo.endCursor`를 그대로 전달하고 `hasNextPage`가 false이면 종료합니다. 기존 배열을 읽던 외부 소비자도 이 connection으로 이관해야 합니다. API와 소비자를 같은 릴리스로 조율합니다. 배포 버전이 어긋나는 동안 기존 배열 요청과 새 connection 요청은 서로의 서버 버전에서 실패하므로, 롤백할 때도 API와 소비자 버전을 함께 맞춥니다.

목록의 기본 SQL은 본문을 읽지 않습니다. `content`와 `author`를 선택하면 요청 범위에서 각각 ID별로 모아 조회하며 다른 요청의 결과를 캐시하지 않습니다. 공개 웹 목록은 24건씩 이동하고 sitemap과 Markdown 목록은 모든 페이지를 순회합니다. 중간 조회 실패를 빈 목록이나 부분 성공으로 바꾸지 않습니다. 격리 로컬 `darun_magazine_pagination` DB를 `MAGAZINE_TEST_DATABASE_URL`로 지정해 `pnpm --filter graphql-api exec vitest run __tests__/magazinePagination.pg.test.ts`를 실행하면 동시 발행 시각·마이크로초 경계의 257개 글 순회, 초안 제외와 선택 필드별 SQL 수를 확인합니다. PR CI는 필수 PostgreSQL reporter로 skip 없이 실행합니다.

포맷 자동 수정은 다음 명령을 사용합니다.

```bash
pnpm format
```

Lefthook이 설치되어 있으면 커밋 전 Git index에 스테이징된 내용을 oxlint와 oxfmt로 검사합니다. index 전체를 임시 디렉터리에 꺼내 그 안에서 스테이징된 소스만 검사하므로, 작업 파일과 index를 자동 수정하지 않고 부분 스테이징에서 제외한 변경도 검사에 섞이지 않습니다. 검사 실패 시 오류를 수정하고 변경 내용을 검토한 뒤 커밋할 부분만 다시 스테이징합니다. `pnpm format`은 작업 파일을 자동 수정하므로 실행 후 변경 내용을 확인해야 합니다.

`node --test scripts/lint-staged.test.mjs`는 격리 Git 저장소에서 설치된 Lefthook, oxlint, oxfmt를 실행해 정상 입력, 포맷 오류, lint 오류, 부분 스테이징, 이름 변경과 삭제, 임시 디렉터리 준비가 실패했을 때의 정리를 확인합니다. PR CI에서도 같은 검사를 실행합니다.

관리자의 전송 취소 통합 검사는 service/visual 앱의 실제 container도 읽습니다. `apps/admin-web/turbo.json`은 두 container와 service의 로컬 SEO 의존 파일을 관리자 test 입력에 포함합니다. 새 로컬 의존 파일을 참조하면 이 입력도 함께 갱신합니다. `node --test scripts/transport-test-cache.test.mjs`는 격리 workspace에서 실제 Turbo와 전송 회귀를 실행해 변경 없는 캐시 재사용, 각 sibling의 공유 batch 전송 결함에 대한 캐시 무효화·검사 실패, 관리자·공통 링크 변경의 hash 전파를 확인합니다. GraphQL test가 읽는 PR·다른티어 workflow에서 필수 단계를 빼면 캐시 대신 test를 다시 실행해 실패하는지도 확인하며 PR CI에서도 실행합니다.

### 커버리지 목표

계층별 목표 threshold는 `@darun/utils-vitest-config`의 `thresholds` 상수로 관리됩니다. 현재 목표를 충족하는 패키지는 `vitest.config.ts`에서 적절한 threshold를 적용하고, 아직 충족하지 못하는 패키지는 리포트 생성을 먼저 활성화한 뒤 테스트 보강과 함께 threshold를 적용하세요.

| 계층 | lines / branches | 적용 패키지 예시 |
| --- | --- | --- |
| Domain | 85% / 65% | `**/domain` |
| Datasource | 85% / 65% | `**/datasource` |
| Feature (GraphQL resolver) | 70% / 55% | `**/feature` |
| Shell / UI | 60% / 45% | `**/shell`, `**/ui-*` |

### 새 패키지 vitest 설정

테스트가 있는 새 패키지는 `vitest.config.ts`를 포함해야 합니다. `@darun/utils-vitest-config`의 팩토리 함수를 사용하고, 계층별 목표를 충족하는 시점에 `thresholds` 상수를 적용합니다.

```typescript
// 백엔드 domain 패키지 — threshold 포함
import { defineConfig } from 'vitest/config';
import { createNodeConfig, thresholds } from '@darun/utils-vitest-config';
export default defineConfig(
  createNodeConfig({ test: { coverage: { thresholds: thresholds.domain } } }),
);

// 프론트엔드 shell 패키지 — threshold 포함
import { defineConfig } from 'vitest/config';
import { createJsdomConfig, thresholds } from '@darun/utils-vitest-config';
export default defineConfig(
  createJsdomConfig({ test: { coverage: { thresholds: thresholds.shell } } }),
);

// threshold 없이 기본 설정 (barrel·util 패키지)
import { defineConfig } from 'vitest/config';
import { createNodeConfig } from '@darun/utils-vitest-config';
export default defineConfig(createNodeConfig());
```

테스트가 없는 패키지는 `test` 스크립트를 생략합니다. `echo`만 실행하는 작업은 검증이 아니므로 Turbo 테스트 그래프에 추가하지 않습니다. 공통 설정의 `passWithNoTests`는 Vitest를 사용하는 패키지에만 적용됩니다.

타이머로 시작하는 UI 조회 테스트는 가짜 타이머와 `act`로 예약된 작업을 실행한 뒤 결과를 확인하고, 테스트 종료 시 실제 타이머를 복구합니다. 병렬 실행 부하 때문에 실패하는 테스트의 대기 시간을 임의로 늘리지 않습니다.

`pnpm test:coverage` 실행 시 lcov·html 리포트가 각 패키지 `coverage/` 디렉터리에 생성되고, PR CI에서 `coverage-<Node 버전>` 아티팩트로 업로드됩니다. 패키지별 경로와 `coverage/` 내부 구조를 유지한 채 상세 HTML·CSS·JavaScript·이미지와 `lcov.info`를 함께 보존하므로, 내려받은 보고서의 `index.html`에서 오프라인으로 파일별 상세를 탐색할 수 있습니다. 테스트 실패 시에도 이미 생성된 보고서를 업로드하며 보존 기간은 7일입니다.

### Turbo 환경변수

루트 `pnpm build`와 `pnpm dev`는 strict 환경 필터를 유지합니다. 앱별 `turbo.json`에서
`GRAPHQL_INTERNAL_URL`, `ENABLE_EXPERIMENTAL_REACT_COMPILER`, service-web의 `BUNDLE_ANALYZE`는
`env`로 선언하여 전달과 빌드 캐시 무효화를 함께 보장합니다. Firebase 서버 인증 정보와
Sentry 업로드 토큰은 `passThroughEnv`로 전달하며 캐시 키에는 포함하지 않습니다.
GraphQL의 캐시하지 않는 `dev`는 로컬 서버 설정을 `passThroughEnv`로 받습니다.
Next의 `NEXT_PUBLIC_*` 자동 추론, tier-web의 기존 공개 변수 선언과 서버 키 전달,
각 앱의 `.env` 로더는 유지합니다. 새 서버 변수는 해당 앱의 실제 소비 경로를 확인한 뒤 선언합니다.
환경변수 값이나 비밀정보를 진단 로그에 출력하지 않습니다.

`node --test scripts/turbo-environment.test.mjs`는 합성 값만 사용하는 격리 workspace에서
실제 Turbo 자식 프로세스의 변수 전달, 미선언 변수 차단, 빌드 옵션별 해시 변경과
업로드 토큰 교체 시 캐시 유지 여부를 확인합니다. PR CI에서도 같은 검사를 실행합니다.

## 모노레포 구조

```text
.
├── apps/          # 배포 가능한 애플리케이션
│   ├── graphql-api/   # Apollo Server (GraphQL, Lambda)
│   ├── service-web/   # 사용자 대상 Next.js 앱
│   ├── admin-web/     # 운영용 백오피스 Next.js 앱
│   └── visual-web/    # 비주얼 중심 Next.js 앱
└── libs/          # 공유 도메인 라이브러리
    ├── shared/        # 공통 유틸리티
    └── ...            # 도메인별 라이브러리 (accounts, products 등)
```

`libs/`의 패키지는 `apps/`에서만 import합니다. `apps/` 간 직접 import는 하지 않습니다.


### 기존 서비스 기능 재조사

관리자 서비스 상세에서 확인한 공식 사이트 주소로 기능 재조사를 요청합니다. 조사 시작 시점의 콘텐츠 revision을 기록하며, 완료된 제안에서 선택한 기능 이름·요약과 발췌만 반영합니다. 기존 기능을 수정하면 기능 ID와 연결된 화면을 유지합니다. 조사 도중 콘텐츠가 바뀌면 최신 상태에서 다시 조사해야 합니다.

소개 생성에는 최근 반영한 재조사의 채택 발췌가 제공됩니다. 최초 등록에 쓴 조사는 기존 조사 이력에서 열 수 있습니다. 같은 반영 요청을 다시 보내면 기존 반영 내역이 반환됩니다.

격리된 로컬 `darun_feature_research`의 접속 주소를 `FEATURE_RESEARCH_TEST_DATABASE_URL`로 지정하고 `pnpm --filter graphql-api exec vitest run __tests__/productFeatureResearch.pg.test.ts`를 실행합니다. 이 검사는 검색과 모델의 합성 응답으로 조사, 관리자 권한, 선택 반영, 중복 요청과 트랜잭션 롤백을 검증합니다.

## 기여 프로세스

1. 저장소를 fork합니다.
2. 작업 브랜치를 만듭니다. 브랜치 이름은 작업 내용을 반영합니다 (예: `fix-login-redirect`, `feat-product-filter`).
3. 변경 사항을 커밋합니다. 커밋 메시지는 변경의 의도를 담습니다.
4. PR을 올립니다. PR 설명에 변경 이유와 테스트 방법을 적습니다.
5. 리뷰어의 피드백을 반영하고 승인을 받으면 merge합니다.

`trunk` 브랜치에 직접 push하지 않습니다.
