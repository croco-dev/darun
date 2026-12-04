# E2E 테스트

이 프로젝트는 Playwright를 사용한 E2E(End-to-End) 테스트를 지원합니다.

## 사전 준비

### Playwright 브라우저 설치 (최소 1회)

```bash
pnpm --filter service-web e2e:install
```

---

## E2E 테스트 실행 방법

일반 E2E는 **Compose 모드 (권장)** 또는 **Standalone 모드**에서 실행합니다.

### 1. Compose 모드 (권장)

E2E는 일반 개발 환경과 별도 Compose 프로젝트·볼륨을 사용합니다. 같은 포트를 쓰는 개발 컨테이너가 실행 중이면 먼저 중지하세요. 기존 개발 볼륨을 삭제하지 않습니다.

아래 명령은 실제 검색을 지원하는 [로컬 Compose 설정](../../../CONTRIBUTING.md#로컬-mongodb-search)을 사용합니다.
이 절차를 실행하는 셸에서 다음 함수를 정의합니다.

```bash
darun_e2e() {
  docker compose -p darun-e2e -f docker-compose.yml -f docker-compose.e2e.yml -f docker-compose.search.yml "$@"
}
```

1. **전용 PostgreSQL·MongoDB Search·Firebase Auth Emulator 시작**:
   ```bash
   darun_e2e up -d --wait --wait-timeout 180 postgres mongo firebase-auth
   ```
2. **전용 PostgreSQL DB에 migration 적용** (재실행 가능):
   ```bash
   DATABASE_URL=postgresql://darun:darun@localhost:5432/darun_e2e pnpm --filter graphql-api migrate
   ```
   `local:bootstrap`은 개발용 `darun` DB를 대상으로 합니다. E2E에서는 `darun_e2e`에 migration을 적용합니다.
3. **고정 fixture 생성·복원**:
   ```bash
   DATABASE_URL=postgresql://darun:darun@localhost:5432/darun_e2e \
   MONGODB_URI='mongodb://darun:darun@127.0.0.1:27017/darun?authSource=admin&directConnection=true' \
   pnpm --filter graphql-api seed:e2e
   ```
   시드는 PostgreSQL의 `darun_e2e`와 로컬 MongoDB의 `darun`만 허용합니다. MongoDB는 API가 사용하는 DB 이름을 유지하며 별도 Compose 볼륨으로 격리합니다. 연결 URL은 자동으로 `.env`에서 읽지 않습니다.
4. **검색 인덱스 준비 및 API와 웹 시작**:
   ```bash
   darun_e2e exec -T mongo \
     mongosh 'mongodb://darun:darun@127.0.0.1:27017/darun?authSource=admin&directConnection=true' \
     --quiet --file /opt/darun/prepare-local-search.js &&
     darun_e2e up -d graphql-api service-web
   ```
5. **테스트 실행**:
   API가 준비되면 `searchProducts(query: "figma") { slug }`에서 `figma-e2e`가 조회되는지 확인합니다.
   새 시드는 인덱스에 반영되기까지 잠시 걸릴 수 있습니다. Playwright는 실행 중인 웹을 사용합니다.
   ```bash
   pnpm --filter service-web e2e
   ```
   테스트가 끝나면 `darun_e2e down`으로 종료합니다.

### 2. Standalone 모드
Docker Compose를 사용하지 않고 로컬 호스트 환경에서 직접 독립 실행하는 방법입니다.

1. **Firebase Auth Emulator 수동 실행**:
   E2E 테스트의 사용자 인증을 위해 Firebase Auth Emulator를 직접 시작해야 합니다.
   ```bash
   firebase emulators:start --only auth
   ```
2. **테스트 실행**:
   Playwright가 내부 설정(`webServer` config)에 따라 로컬에서 `service-web` 서버를 직접 구동하고 E2E 테스트를 수행합니다.
   ```bash
   pnpm --filter service-web e2e
   ```

## 전용 상품 픽스처 테스트

수동 대안과 상품 영역 재시도를 검증하는 `product-section-retry.spec.ts`는 touch 설정에서 실행합니다.

```bash
pnpm --filter service-web exec playwright test --config playwright.touch.config.ts
```

이 설정은 픽스처 GraphQL 서버(16470)와 서비스 웹(16471)을 직접 시작합니다. 두 포트를 비워 두면 별도로 Compose를 띄우거나 데이터를 시드할 필요 없이 실행할 수 있습니다.

---

## E2E 테스트용 시드 데이터 정보

전용 DB 환경변수를 지정한 `pnpm --filter graphql-api seed:e2e` 명령은 E2E 테스트에 필요한 다음 고정 픽스처 데이터를 생성합니다:

- `darun-product`: 대안이 없는 테스트 상품
- `figma-e2e`: 대안 3개 이상 보유 (sketch-e2e, adobe-xd-e2e, invision-e2e)
- `sketch-e2e`: 비교 가능한 메타데이터 보유
- `notion-e2e-01` ~ `notion-e2e-32`: rankedProducts용 32개 상품
- `intro-e2e`: 매거진 1건
- 테스트 계정·저장 관계: 시드에서 생성하지 않으며 `tests/helpers/auth-mock.ts`의 Firebase Auth emulator 헬퍼로 준비합니다.

시드는 고정 slug의 이름·본문·발행 상태와 투표(랭킹 fixture는 1~32), outgoing 대안 관계를 복원합니다. fixture 외 상품·투표·대안·검색 문서는 보존합니다. 기존 fixture ID는 유지하며, 같은 ID의 검색 문서를 직접 갱신합니다. SQL 쓰기는 한 transaction이고 MongoDB 갱신은 그 이후입니다. 중간 검색 저장 실패 시 명령이 실패하며 재실행으로 복구합니다. 운영 worker·번역·LLM은 실행하지 않습니다. 검색 인덱스는 만들지 않습니다.

시드 회귀는 **빈 전용 PostgreSQL/MongoDB**에서 실행합니다. 이미 `products` 테이블이나 검색 문서가 있으면 테스트가 중단됩니다.

```bash
E2E_SEED_TEST_DATABASE_URL=postgresql://darun:darun@localhost:5432/darun_e2e \
E2E_SEED_TEST_MONGODB_URI='mongodb://darun:darun@localhost:27017/darun?authSource=admin' \
pnpm --filter graphql-api exec vitest run __tests__/seedE2e.pg.test.ts
```

---

## 다양한 테스트 실행 명령어

### UI 모드로 실행

```bash
pnpm --filter service-web exec playwright test --ui
```

### 특정 테스트 파일 실행

```bash
pnpm --filter service-web exec playwright test tests/example.spec.ts
```

### 디버그 모드로 실행

```bash
pnpm --filter service-web exec playwright test --debug
```

---

## 테스트 구조

```
apps/service-web/tests/
├── helpers/
│   └── auth-mock.ts      # 인증 Mock 헬퍼
├── *.spec.ts             # 테스트 파일
└── .gitkeep
```

---

## Firebase Auth Emulator 연동

E2E 테스트 실행 시 Firebase Auth Emulator를 사용합니다. 
- **Compose 모드**에서는 `pnpm local:up` 수행 시 Docker 컨테이너 내에서 Firebase Auth Emulator가 포트 `9099`로 자동 구동됩니다.
- **Standalone 모드**에서는 로컬 머신에서 `firebase emulators:start --only auth` 명령어로 직접 실행해야 합니다.

`tests/helpers/auth-mock.ts`의 `loginAs()` 함수를 사용하여 테스트 중 인증 상태를 설정할 수 있습니다.

---

## 환경 변수

| 변수           | 설명                | 기본값                  |
| -------------- | ------------------- | ----------------------- |
| `BASE_URL`     | 테스트 대상 URL     | `http://localhost:3000` |
| `DATABASE_URL` | PostgreSQL 연결 URL | -                       |

---

## CI/CD

PR CI의 `smoke` job은 Node.js 22에서 운영 자격 증명 없이 별도 Compose 프로젝트를 준비합니다. PostgreSQL의 전용 `darun_e2e` DB와 MongoDB Search, Firebase Auth emulator가 healthy 상태가 된 뒤 migration과 고정 시드를 실행합니다. `prepare-smoke-search.ts`는 전용 로컬 주소만 허용하며 검색 인덱스가 queryable이고 Figma·Sketch fixture가 실제 검색될 때까지 기다립니다.

Playwright의 `ISOLATED_SMOKE=1` 설정은 API와 웹을 직접 시작하고 기존 서버를 재사용하지 않습니다. global setup은 실제 GraphQL 응답에서 오류가 없는지, 랭킹 첫 상품과 검색 fixture를 확인한 뒤 기존 `@smoke` 6개를 실행합니다. 브라우저 설치·준비·assertion 실패는 job을 실패시키며, 기존 재시도·timeout·assertion은 유지합니다. CI의 고정 Sentry 수집 호스트는 loopback으로 차단해 fixture telemetry를 운영 수집기로 보내지 않습니다.

같은 구성을 로컬에서 검증할 때는 `.github/workflows/PullRequest.yaml`의 `smoke.env` 값을 지정하고 다음 명령을 실행합니다. API·웹의 기본 포트 4000·3000과 emulator 9099가 비어 있어야 합니다. PostgreSQL 55438과 MongoDB 27038은 일반 개발 포트와 분리됩니다. 운영 환경 파일이나 운영 키는 사용하지 않습니다.

```bash
docker compose -p darun-smoke -f docker-compose.smoke.yml up -d --wait --wait-timeout 180
pnpm --filter graphql-api migrate
pnpm --filter graphql-api seed:e2e
pnpm --filter graphql-api exec tsx scripts/prepare-smoke-search.ts
mkdir -p smoke-artifacts
pnpm --filter service-web exec playwright install --with-deps chromium
pnpm --filter service-web exec playwright test --grep '@smoke'
docker compose -p darun-smoke -f docker-compose.smoke.yml down -v
```

CI는 결과와 관계없이 HTML report·test-results의 screenshot/video/첫 재시도 trace와 API·웹·전용 컨테이너 로그를 `service-smoke-<run_id>-<attempt>` artifact에 7일간 보관합니다. 준비 단계에서 실패하면 아직 생성되지 않은 브라우저 자료 대신 서비스 로그를 확인합니다. `down -v`는 이 전용 프로젝트의 데이터만 제거하며 일반 개발 볼륨은 사용하지 않습니다.
