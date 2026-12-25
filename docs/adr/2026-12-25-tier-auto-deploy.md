# 다른티어는 trunk merge 뒤 GitHub Actions가 SQL을 먼저 적용하고 웹을 배포한다

## 맥락

- 다른티어 웹은 `TierWeb.yaml`을 `deploy=true`로 수동 실행해야만 배포됐다. 그 deploy job은 성공한 적이 없고, 운영 웹은
  모노레포로 옮기기 전 저장소(`croco-dev/darun-tier`)를 Cloudflare Workers Builds가 배포한 것이다(2026-12-25에 Actions 실행 목록과
  옛 저장소 `03f7094`의 Workers Builds check로 확인).
- 다른티어 DB는 GraphQL API와 다른 독립 Supabase DB다. SQL을 SQL Editor에서 손으로 적용해 와서 `drizzle.__drizzle_migrations` 이력이
  없다. 이력 없이 migration을 실행하면 이미 있는 테이블을 다시 만들려다 실패한다.
- `0002_atomic_tiers.sql`은 같은 앱의 이전 티어 행을 지우고, PostgREST의 `tiers` 응답을 배열에서 객체로 바꾼다. 지운 행은 되돌릴 수
  없고, 모노레포 이전의 웹은 객체 응답을 읽지 못한다.

## 결정

- trunk push가 다른티어에 영향을 주는 경로를 바꾸면 GitHub Actions가 검사, SQL 적용, Cloudflare 배포를 이어서 한다.
- GraphQL API의 migration 도구(`apps/graphql-api/scripts/migrate.ts`)를 다른티어도 쓴다. SQL 폴더만 다르게 지정한다.
- 이력이 없는 DB에서는 자동으로 이력을 만들지 않고 멈춘다. 실제 schema와 맞는 마지막 SQL 이름을 알려 주고, 사람이 백업한 뒤 그 이름을
  지정해 한 번 등록한다. 지정한 이름이 실제 schema와 다르거나 뒤 SQL이 일부만 적용돼 있으면
  아무것도 기록하지 않는다. 틀린 이력을 남기면 다음 SQL이 실패하고 이력 테이블을 손으로 고쳐야 하기 때문이다.
- 운영 배포는 한 번에 하나씩 실행하고, 실행 중인 배포를 취소하지 않는다. trunk가 아닌 branch에서는 배포하지 않는다.
- 실행한 commit 뒤로 trunk에서 다른티어에 영향을 주는 경로가 바뀌었으면 운영을 바꾸기 전에 실패한다. 지난 실행을 다시 실행하거나
  실행 순서가 뒤바뀌어도 옛 웹이 새 웹을 덮지 않는다. 대기하던 새 실행이 취소됐을 수 있으므로 성공으로 건너뛰지 않는다.

검토한 대안:

- Cloudflare Workers Builds가 이 저장소를 배포한다: 운영 DB의 SQL과 웹의 순서를 한 곳에서 정할 수 없고, 배포 전 검사도 GitHub Actions와
  갈라진다.
- SQL이 빠졌으면 배포를 멈추고 사람이 적용한다: 운영 DB 접속 정보를 GitHub에 두지 않아도 되지만, SQL이 있는 변경마다 자동 배포가 멈춘다.
- 이력이 없으면 감지한 단계를 자동으로 기록한다: 수동 단계가 없어지지만, `0002`가 빠진 DB에서 백업할 틈 없이 이전 티어 행이 지워진다.
- GraphQL 배포처럼 trunk의 최신 commit이 아니면 건너뛴다: 다른티어와 무관한 commit이 뒤따르면 새 실행이 생기지 않아 변경이 배포되지 않는다.

## 실행 순서와 되돌리기

- 순서는 검사 → 새 변경 확인 → Worker 빌드 → Cloudflare 접근 확인 → SQL 적용 → 웹 배포다. 빌드와 token 확인을 앞에 두어, SQL만
  적용되고 옛 웹이 남는 시간을 줄인다. R2 cache 업로드는 웹 배포 안에서 실행되므로 SQL 적용 뒤에 실패할 수 있다.
- SQL은 웹보다 먼저 적용된다. 새 SQL은 지금 운영 중인 웹이 그대로 동작하는 변경이어야 한다.
- 웹 배포가 실패해도 적용된 SQL은 되돌리지 않는다. 원인을 고쳐 다시 실행하면 남은 SQL부터 이어 가고, 잘못된 SQL은 후속 SQL로 고친다.
- 처음 한 번의 백업, 사전 조회, 이력 등록, 확인 절차는 [tier-web README](../../apps/tier-web/README.md#처음-한-번-수동-적용-이력-등록)에 있다.

## 결과

- 다른티어 변경은 merge만 하면 운영에 반영된다. 다른티어 SQL도 PR 검토가 끝나면 운영 DB에 적용된다.
- `TIER_DATABASE_URL`을 trunk 전용 GitHub environment `tier-web-prod`에 둔다. 이 저장소의 trunk에 merge할 수 있는 사람은 다른티어 운영
  DB를 바꿀 수 있다.
- 저장소 변수, environment, secret을 등록하고 이력을 한 번 등록하기 전까지 자동 배포는 실패로 끝나며 운영은 바뀌지 않는다.
- 옛 저장소의 Workers Builds 연결이 남아 있으면 그쪽 push가 새 웹을 옛 웹으로 덮는다. 첫 배포 전에 연결을 끊는다.
- `0002`부터 적용하는 첫 배포에서는 SQL 적용부터 웹 배포가 끝날 때까지 티어가 「티어 없음」으로 보일 수 있다.
