import 'reflect-metadata';
import { PostgresqlProductRepository } from '@darun/products-datasource';
import { CreateProduct } from '@darun/products-domain';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PostgresqlExistingProductCandidates } from '../src/adapters/PostgresqlExistingProductCandidates';
import { ExistingProductCandidatesResolver } from '../src/app/graphql/ExistingProductCandidates.resolver';

const url = process.env['PRODUCT_CANDIDATES_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;

const candidateQuery = `
  query($name: String, $officialUrl: String) {
    existingProductCandidates(name: $name, officialUrl: $officialUrl) {
      items { name slug published companyName matchesName matchesUrl links { title url } }
      hasMore
    }
  }
`;

suite('existing product candidates with Apollo and PostgreSQL', () => {
  let db: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;
  let createProduct: CreateProduct;

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_product_candidates') {
      throw new Error('Requires isolated local darun_product_candidates database');
    }
    db = postgres(url!, { connect_timeout: 5 });
    const drizzleDb = drizzle(db);
    await migrate(drizzleDb, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    createProduct = new CreateProduct(new PostgresqlProductRepository(drizzleDb));
    const resolver = new ExistingProductCandidatesResolver(new PostgresqlExistingProductCandidates(drizzleDb));
    server = createServer({
      options: {
        resolvers: [ExistingProductCandidatesResolver],
        container: { get: () => resolver },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  afterAll(async () => {
    await server?.stop();
    await db?.end({ timeout: 5 });
  });

  async function query(variables: { name?: string; officialUrl?: string }, isAdmin = true) {
    const response = await server.executeOperation(
      { query: candidateQuery, variables },
      { contextValue: { getRoles: async () => (isAdmin ? [AuthRole.Admin] : []) } }
    );
    if (response.body.kind !== 'single') throw new Error('Expected a single GraphQL result');
    return response.body.singleResult;
  }

  async function operation(document: string, admin = false, clientIp = '192.0.2.10') {
    const response = await server.executeOperation(
      { query: document },
      {
        contextValue: { clientIp, getRoles: async () => (admin ? [AuthRole.Admin] : []) },
      }
    );
    if (response.body.kind !== 'single') throw new Error('Expected one result');
    return response.body.singleResult;
  }

  const fields = '{ matches { name slug exact } canSuggest }';
  const lookup = (url: string) => `{ productsByOfficialUrl(url: ${JSON.stringify(url)}) ${fields} }`;
  const suggest = (url: string) => `mutation { suggestOfficialUrl(url: ${JSON.stringify(url)}) ${fields} }`;
  const inbox = '{ adminOfficialUrlSuggestions { id url } }';

  it('공식 주소 조회 한도를 별칭과 HTTP 배치에서 공유하되 다음 요청에는 적용하지 않는다', async () => {
    const requestScope = {};
    const one = lookup('https://limit.example');
    const field = one.slice(1, -1);
    const batch = await server.executeOperation(
      { query: `{ a:${field} b:${field} c:${field} d:${field} }` },
      { contextValue: { requestScope } }
    );
    if (batch.body.kind !== 'single') throw new Error('Expected one result');
    expect(batch.body.singleResult.errors).toBeUndefined();
    const over = await server.executeOperation({ query: one }, { contextValue: { requestScope } });
    if (over.body.kind !== 'single') throw new Error('Expected one result');
    expect(over.body.singleResult.errors?.[0]?.message).toContain('4개');
    expect((await operation(one)).errors).toBeUndefined();
    expect((await operation(lookup('http://127.0.0.1'))).errors).toHaveLength(1);
    expect((await operation(lookup('http://intranet'))).errors).toHaveLength(1);
  });

  it('공개 공식 주소만 일치와 같은 호스트로 구분하고 제출 시 다시 대조한다', async () => {
    vi.stubEnv('VOTE_IP_SALT', 'fixture-salt');
    try {
      const address = 'https://catalog.example/Desk';
      expect((await operation(lookup(address))).data?.productsByOfficialUrl).toEqual({ matches: [], canSuggest: true });
      await db`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused)
        select id, id, id, '', '', case when id <> 'draft' then now() end, id = 'paused'
        from unnest(array['desk','maps','draft','paused','docs']) as p(id)`;
      await db`insert into product_links (id, product_id, title, icon_url, link, display_link, role)
        select id, id, '링크', '', case when id = 'maps' then 'https://catalog.example/maps' else ${address} end,
        '', (case when id = 'docs' then 'documentation' else 'official' end)::product_link_role
        from products where id in ('desk','maps','draft','paused','docs')`;
      const expected = {
        matches: [
          { name: 'desk', slug: 'desk', exact: true },
          { name: 'maps', slug: 'maps', exact: false },
        ],
        canSuggest: false,
      };
      expect((await operation(lookup('https://CATALOG.example:443/Desk#team'))).data?.productsByOfficialUrl).toEqual(
        expected
      );
      expect((await operation(suggest(address))).data?.suggestOfficialUrl).toEqual(expected);
      expect((await operation(lookup(`${address}?plan=pro`))).data?.productsByOfficialUrl).toEqual({
        matches: expected.matches.map(item => ({ ...item, exact: false })),
        canSuggest: false,
      });
      expect((await operation(lookup(`${address}/`))).data?.productsByOfficialUrl).toMatchObject({
        matches: [
          { slug: 'desk', exact: false },
          { slug: 'maps', exact: false },
        ],
        canSuggest: false,
      });
      for (const input of [
        'https://u:p@catalog.example',
        'https://localhost/',
        'http://intranet',
        'https://not..valid/',
        'https://host.internal/',
        'http://[::1]/',
        `${address}/`,
        `${address}?token=private`,
      ]) {
        expect((await operation(suggest(input))).errors).toHaveLength(1);
      }
      expect(await db`select url from official_url_suggestions`).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('www가 있든 없든 같은 사이트의 공식 주소로 찾는다', async () => {
    await db`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused)
      values ('notes', 'notes', 'Notes', '', '', now(), false), ('bare', 'bare', 'Bare', '', '', now(), false)`;
    await db`insert into product_links (id, product_id, title, icon_url, link, display_link, role) values
      ('notes-home', 'notes', '공식 홈페이지', '', 'https://www.notes.example/', '', 'official'),
      ('bare-home', 'bare', '공식 홈페이지', '', 'https://bare.example', '', 'official')`;
    const notes = { matches: [{ name: 'Notes', slug: 'notes', exact: true }], canSuggest: false };
    expect((await operation(lookup('https://notes.example'))).data?.productsByOfficialUrl).toEqual(notes);
    expect((await operation(lookup('https://www.notes.example'))).data?.productsByOfficialUrl).toEqual(notes);
    expect((await operation(lookup('https://www.bare.example/'))).data?.productsByOfficialUrl).toEqual({
      matches: [{ name: 'Bare', slug: 'bare', exact: true }],
      canSuggest: false,
    });
    expect((await operation(lookup('https://notes.example/pricing'))).data?.productsByOfficialUrl).toMatchObject({
      matches: [{ slug: 'notes', exact: false }],
    });
  });

  it('역할이 빈 「공식 홈페이지」 링크는 서비스에 하나뿐이고 공식 링크가 없을 때만 공식으로 채운다', async () => {
    await db`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused) values
      ('bf-plain', 'bf-plain', 'Plain', '', '', now(), false),
      ('bf-official', 'bf-official', 'Official', '', '', now(), false),
      ('bf-two', 'bf-two', 'Two', '', '', now(), false),
      ('bf-other', 'bf-other', 'Other', '', '', now(), false)`;
    await db`insert into product_links (id, product_id, title, icon_url, link, display_link, role) values
      ('bf-plain-home', 'bf-plain', '공식 홈페이지', '', 'https://plain.example', '', null),
      ('bf-official-site', 'bf-official', '사이트', '', 'https://official.example', '', 'official'),
      ('bf-official-home', 'bf-official', '공식 홈페이지', '', 'https://official.example/home', '', null),
      ('bf-two-a', 'bf-two', '공식 홈페이지', '', 'https://two.example/a', '', null),
      ('bf-two-b', 'bf-two', '공식 홈페이지', '', 'https://two.example/b', '', null),
      ('bf-other-home', 'bf-other', '멜론 홈페이지', '', 'https://other.example', '', null)`;
    const backfill = readFileSync(
      resolve(__dirname, '../scripts/migrations/0082_official_link_role_backfill.sql'),
      'utf8'
    );
    await db.unsafe(backfill);
    const rows = await db<{ id: string; role: string | null }[]>`
      select id, role from product_links where id like 'bf-%' order by id`;
    expect(Object.fromEntries(rows.map(row => [row.id, row.role]))).toEqual({
      'bf-official-home': null,
      'bf-official-site': 'official',
      'bf-other-home': null,
      'bf-plain-home': 'official',
      'bf-two-a': null,
      'bf-two-b': null,
    });
  });

  it('제보 저장 실패 시 정규화된 주소나 SQL 매개변수를 노출하지 않는다', async () => {
    vi.stubEnv('VOTE_IP_SALT', 'fixture-salt');
    try {
      await db`alter table official_url_suggestions add constraint reject_suggestion check (false)`;
      const failed = await operation(suggest('https://EXAMPLE.test:443/private-code'));
      expect(failed.errors?.[0]?.extensions?.code).toBe('database/read-failed');
      expect(JSON.stringify(failed)).not.toContain('private-code');
    } finally {
      vi.unstubAllEnvs();
      await db`alter table official_url_suggestions drop constraint if exists reject_suggestion`;
    }
  });

  it('동시 제보를 한 건으로 합치고 관리자만 조사 없이 검토를 마칠 수 있다', async () => {
    vi.stubEnv('VOTE_IP_SALT', 'fixture-salt');
    try {
      const url = 'https://new.example/Plan';
      const pending: Promise<{ data?: Record<string, unknown> | null }>[] = [];
      try {
        await db.begin(async tx => {
          await tx`lock table official_url_suggestions in share mode`;
          pending.push(
            operation(suggest(url)),
            operation(suggest('https://NEW.example:443/Plan#here'), false, '192.0.2.11')
          );
          await vi.waitFor(
            async () => {
              const [row] = await db`select count(distinct pid)::int as waiting from pg_locks
              where relation = 'official_url_suggestions'::regclass and mode = 'RowExclusiveLock' and not granted`;
              expect(row.waiting).toBe(2);
            },
            { timeout: 3000 }
          );
        });
      } finally {
        await Promise.allSettled(pending);
      }
      const results = await Promise.all(pending);
      for (const result of results) expect(result.data?.suggestOfficialUrl).toEqual({ matches: [], canSuggest: true });
      expect(await db`select url from official_url_suggestions`).toEqual([{ url }]);
      expect(await db`select id from product_research_jobs`).toEqual([]);
      expect((await operation(inbox)).errors).toHaveLength(1);
      const [{ id }] = await db`select id from official_url_suggestions`;
      const finish = `mutation { finishOfficialUrlSuggestion(id: "${id}") }`;
      expect((await operation(finish)).errors).toHaveLength(1);
      expect((await operation(inbox, true)).data?.adminOfficialUrlSuggestions).toEqual([{ id, url }]);
      expect((await operation(finish, true)).data?.finishOfficialUrlSuggestion).toBe(true);
      expect((await operation(inbox, true)).data?.adminOfficialUrlSuggestions).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('keeps exact name and URL reasons independent, including a draft and a legacy link', async () => {
    await db`insert into companies (id, name, address, type)
      values ('fixture-co', 'North Labs', 'Fixture Address', 'company')`;
    await db`insert into products (id, slug, name, summary, logo_url, owned_company_id, published_at)
      values ('candidate-a', 'north-legacy', 'North Desk', '', '', 'fixture-co', now()),
        ('candidate-b', 'north-new', 'North Desk', '', '', null, null),
        ('candidate-c', 'north-routes', 'North Routes', '', '', null, null),
        ('candidate-d', 'north-other', 'North Other', '', '', null, null)`;
    await db`insert into product_links (id, product_id, title, icon_url, link, display_link)
      values ('url-a', 'candidate-a', 'Official', '', 'HTTPS://North.example:443/Desk?plan=team#intro', 'north.example'),
        ('url-b', 'candidate-b', 'Other', '', 'https://north.example/Desk?plan=solo', 'north.example'),
        ('url-c', 'candidate-c', 'Other product', '', 'https://north.example/Routes?plan=team', 'north.example'),
        ('url-d', 'candidate-d', 'Case difference', '', 'https://north.example/desk?plan=team', 'north.example')`;
    const result = await query({ name: '  north desk ', officialUrl: 'https://north.example/Desk?plan=team#team' });
    expect(result.errors).toBeUndefined();
    expect(result.data?.existingProductCandidates).toEqual({
      items: [
        {
          name: 'North Desk',
          slug: 'north-legacy',
          published: true,
          companyName: 'North Labs',
          matchesName: true,
          matchesUrl: true,
          links: [{ title: 'Official', url: 'HTTPS://North.example:443/Desk?plan=team#intro' }],
        },
        {
          name: 'North Desk',
          slug: 'north-new',
          published: false,
          companyName: null,
          matchesName: true,
          matchesUrl: false,
          links: [{ title: 'Other', url: 'https://north.example/Desk?plan=solo' }],
        },
      ],
      hasMore: false,
    });

    const urlOnly = await query({ officialUrl: 'https://north.example/Desk?plan=team' });
    expect(urlOnly.data?.existingProductCandidates).toMatchObject({
      items: [{ slug: 'north-legacy', matchesName: false, matchesUrl: true }],
    });
  });

  it('finds a registered service by either part of its name and with or without www', async () => {
    await db`insert into products (id, slug, name, summary, logo_url)
      values ('paired-name', 'paired-name', 'Harbor (하버)', '', '')`;
    await db`insert into product_links (id, product_id, title, icon_url, link, display_link)
      values ('url-paired', 'paired-name', 'Official', '', 'https://www.harbor.example/', 'harbor.example')`;
    const found = [{ slug: 'paired-name' }];
    for (const name of ['harbor', '하버', 'Harbor (하버)']) {
      expect((await query({ name })).data?.existingProductCandidates).toMatchObject({ items: found });
    }
    expect((await query({ name: 'Harbo' })).data?.existingProductCandidates).toMatchObject({ items: [] });
    for (const officialUrl of ['https://harbor.example/', 'https://www.harbor.example/']) {
      expect((await query({ officialUrl })).data?.existingProductCandidates).toMatchObject({
        items: [{ slug: 'paired-name', matchesUrl: true }],
      });
    }
    expect((await query({ officialUrl: 'https://harbor.example/pricing' })).data?.existingProductCandidates).toEqual({
      items: [],
      hasMore: false,
    });
  });

  it('띄어쓰기나 괄호 표기가 달라도 등록된 서비스를 후보로 알리고 이름 일부만 같은 서비스는 알리지 않는다', async () => {
    await db`insert into products (id, slug, name, summary, logo_url) values
      ('sea-map', 'sea-map', '바다 지도 (Sea Map)', '', ''),
      ('river', 'river', 'River', '', ''),
      ('no-alias', 'no-alias', '(별칭만)', '', '')`;
    await db`insert into product_links (id, product_id, title, icon_url, link, display_link)
      values ('sea-map-home', 'sea-map', '공식', '', 'https://sea-map.example/', '')`;
    const slugs = async (variables: Parameters<typeof query>[0]) => {
      const result = await query(variables);
      expect(result.errors).toBeUndefined();
      const found = result.data?.existingProductCandidates as { items: { slug: string }[] };
      return found.items.map(item => item.slug);
    };

    for (const name of [
      '바다지도',
      '바다 지도(Sea Map)',
      '바다지도 (다른 표기)',
      'SeaMap',
      '새 이름 (sea map)',
      '바다지도'.normalize('NFD'),
      '바다\u00a0지도',
    ]) {
      expect(await slugs({ name }), name).toEqual(['sea-map']);
    }
    expect(await slugs({ name: 'River (리버)' })).toEqual(['river']);
    for (const name of ['바다', '지도', '바다 (Sea)', '()', '없는 이름 ()']) {
      expect(await slugs({ name }), name).toEqual([]);
    }

    const both = await query({ name: '바다지도 (Sea Map)', officialUrl: 'https://sea-map.example' });
    expect(both.data?.existingProductCandidates).toMatchObject({
      items: [{ slug: 'sea-map', matchesName: true, matchesUrl: true }],
    });
  });

  it('returns the same bounded result in stable order, and rejects unauthorized lookups', async () => {
    await db`insert into products (id, slug, name, summary, logo_url)
      select 'echo-' || i, 'echo-' || i, 'Echo', '', '' from generate_series(10, 21) i`;
    const result = await query({ name: 'Echo' });
    expect(result.errors).toBeUndefined();
    expect(result.data?.existingProductCandidates).toMatchObject({
      items: Array.from({ length: 10 }, (_, index) => ({ slug: `echo-${21 - index}` })),
      hasMore: true,
    });
    const denied = await query({ name: 'Echo' }, false);
    expect(denied.errors).toHaveLength(1);
    expect(denied.data).toBeNull();
  });

  it('matches the same internationalized URL across manual and research storage forms', async () => {
    const manualUrl = 'https://예시.example/제품/%ea%b0%80?plan=팀';
    const researchUrl = new URL('https://예시.example/제품/가?plan=팀').href;
    await createProduct.execute({
      name: 'Manual entry',
      slug: 'manual-entry',
      summary: 'Fixture',
      logoUrl: 'https://assets.example/manual.png',
      officialUrl: manualUrl,
    });
    await db`insert into products (id, slug, name, summary, logo_url)
      values ('encoded-legacy', 'encoded-legacy', 'Prior research', '', '')`;
    await db`insert into product_links (id, product_id, title, icon_url, link, display_link)
      values ('url-encoded', 'encoded-legacy', 'Registered site', '', ${researchUrl}, '예시.example')`;

    for (const officialUrl of [manualUrl, researchUrl]) {
      const result = await query({ name: 'Unrelated title', officialUrl });
      expect(result.errors).toBeUndefined();
      expect(result.data?.existingProductCandidates).toMatchObject({
        items: [
          { slug: 'encoded-legacy', matchesName: false, matchesUrl: true },
          { slug: 'manual-entry', matchesName: false, matchesUrl: true },
        ],
        hasMore: false,
      });
    }
    for (const officialUrl of ['https://예시.example/제품%2F가?plan=팀', 'https://예시.example/제품/가?plan=개인']) {
      const result = await query({ officialUrl });
      expect(result.errors).toBeUndefined();
      expect(result.data?.existingProductCandidates).toEqual({ items: [], hasMore: false });
    }
  });

  it('passes earlier nonmatching links to find a browser-equivalent address after ignoring a long fragment', async () => {
    const officialUrl =
      "https://known.example/products/{app}?author=O'Reilly&title=프로젝트자동화업무흐름관리및팀협업서비스설정가이드";
    await createProduct.execute({
      name: 'Stored URL',
      slug: 'stored-url',
      summary: 'Fixture',
      logoUrl: 'https://assets.example/catalog.png',
      officialUrl,
    });
    await db`insert into products (id, slug, name, summary, logo_url)
      values ('same-host-first', 'same-host-first', 'Entered name', '', '')`;
    await db`insert into product_links (id, product_id, title, icon_url, link, display_link)
      select 'other-' || i, 'same-host-first', 'Other URL', '', 'https://known.example/other-' || i, 'known.example'
      from generate_series(1000, 1140) i`;

    const lookupUrl = `${new URL(officialUrl).href}#:~:text=${'selection'.repeat(40)}`;
    const result = await query({ name: 'Entered name', officialUrl: lookupUrl });
    expect(result.errors).toBeUndefined();
    expect(result.data?.existingProductCandidates).toMatchObject({
      items: [
        { slug: 'stored-url', matchesUrl: true, matchesName: false },
        { slug: 'same-host-first', matchesUrl: false, matchesName: true },
      ],
      hasMore: false,
    });
  });

  it('reports a lookup that exceeds its budget as a failure and allows the next lookup', async () => {
    const input = { officialUrl: 'https://deadline.example/service' };
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => {
      now += 9_000;
      return now;
    });
    try {
      const result = await query(input);
      expect(result.errors).toHaveLength(1);
      expect(result.data).toBeNull();
    } finally {
      clock.mockRestore();
    }
    const retried = await query(input);
    expect(retried.errors).toBeUndefined();
    expect(retried.data?.existingProductCandidates).toEqual({ items: [], hasMore: false });
  });

  it('matches a newly saved official site and rolls the product back when saving its link fails', async () => {
    await createProduct.execute({
      name: 'Delta Desk',
      slug: 'delta-desk',
      summary: 'A distinct catalog service',
      logoUrl: 'https://assets.example/delta.png',
      officialUrl: 'https://delta.example',
    });
    const result = await query({ officialUrl: 'https://DELTA.example:443/#overview' });
    expect(result.errors).toBeUndefined();
    expect(result.data?.existingProductCandidates).toMatchObject({
      items: [{ slug: 'delta-desk', matchesUrl: true, links: [{ url: 'https://delta.example' }] }],
    });
    expect(await db`select role from product_links where link = 'https://delta.example'`).toEqual([
      { role: 'official' },
    ]);

    try {
      await db`alter table product_links add constraint fixture_reject_link
        check (link <> 'https://rollback.example')`;
      await expect(
        createProduct.execute({
          name: 'Rolled back',
          slug: 'rolled-back',
          summary: 'Fixture',
          logoUrl: 'https://assets.example/rollback.png',
          officialUrl: 'https://rollback.example',
        })
      ).rejects.toMatchObject({ cause: { code: '23514' } });
      expect(await db`select slug from products where slug = 'rolled-back'`).toEqual([]);
    } finally {
      await db`alter table product_links drop constraint if exists fixture_reject_link`;
    }
  });
});
