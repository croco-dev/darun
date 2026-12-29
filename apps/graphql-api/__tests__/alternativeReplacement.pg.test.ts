import 'reflect-metadata';
import { ApolloServer } from '@apollo/server';
import { PostgresqlProductRepository, PostgresqlProductTagRepository } from '@darun/products-datasource';
import { GetProduct, GetPublishedProduct, Product } from '@darun/products-domain';
import { ProductMutationResolver, ProductQueryResolver } from '@darun/products-feature/server';
import { PostgresqlAlternativeProductRepository } from '@darun/recommendation-datasource';
import { AlternativeProduct, GetAlternativeProducts, UpdateAlternativeProduct } from '@darun/recommendation-domain';
import { PostgresqlTranslationRepository } from '@darun/translation-datasource';
import { TranslationService, computeSourceHash } from '@darun/translation-domain';
import { AuthRole, createAuthChecker } from '@darun/utils-apollo-server';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { buildSchemaSync } from 'type-graphql';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { AutoRecommender } from '../../../libs/recommendation/domain/src/services/AutoRecommender';
import { formatServerError } from '../../../libs/shared/utils-apollo-server/src/libs/createServer/formatError';

const url = process.env.ALTERNATIVE_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('대안 교체 PostgreSQL 무결성 (ALTERNATIVE_TEST_DATABASE_URL 필요)', () => {
  let client: Sql;
  let repository: PostgresqlAlternativeProductRepository;
  const update = (ids: string[], productId = 'source') =>
    new UpdateAlternativeProduct(repository).execute({
      productId,
      alternativeProductIds: ids,
    });
  const rows = () =>
    client`select id, alternative_product_id from alternative_products where product_id = 'source' order by alternative_product_id`;
  const koreanDescription = {
    reasonKo: '초대 없이 함께 편집할 수 있어요.',
    differenceKo: '오프라인 편집은 지원하지 않아요.',
    reasonEn: null,
    differenceEn: null,
  };

  beforeAll(async () => {
    const target = new URL(url!);
    if (!['localhost', '127.0.0.1'].includes(target.hostname) || target.pathname !== '/darun_alternative_integrity') {
      throw new Error('Requires isolated local darun_alternative_integrity database');
    }
    client = postgres(url!, { max: 12, connect_timeout: 5 });
    await migrate(drizzle(client), {
      migrationsFolder: resolve(__dirname, '../scripts/migrations'),
    });
    await client`create or replace function reject_alternative_write() returns trigger language plpgsql as $$
      begin
        if current_setting('darun.reject_all', true) = 'true' or
          (TG_OP = 'INSERT' and NEW.alternative_product_id = 'reject') then
          raise exception 'synthetic alternative write failure';
        end if;
        return null;
      end $$`;
    await client`create trigger reject_alternative_write after insert or update or delete on alternative_products for each row execute function reject_alternative_write()`;
    await client`create trigger reject_alternative_write after insert or delete on alternative_product_exclusions for each row execute function reject_alternative_write()`;
  }, 30000);

  beforeEach(async () => {
    await client`truncate alternative_products, alternative_product_exclusions`;
    await client`insert into alternative_products (id, product_id, alternative_product_id) values ('kept-id', 'source', 'keep'), ('old-id', 'source', 'old')`;
    repository = new PostgresqlAlternativeProductRepository(drizzle(client));
  });

  afterAll(async () => {
    if (client) {
      await client`drop trigger if exists reject_alternative_write on alternative_products`;
      await client`drop trigger if exists reject_alternative_write on alternative_product_exclusions`;
      await client`drop function if exists reject_alternative_write()`;
      await client.end({ timeout: 5 });
    }
  });

  it('대안 교체와 같은 잠금에서 설명을 저장하고, 롤백·오래된 편집·삭제 후 재연결을 구별한다', async () => {
    const descriptionConnection = postgres(url!, { max: 1, connect_timeout: 5 });
    const [{ pid }] = await descriptionConnection<{ pid: number }[]>`select pg_backend_pid() as pid`;
    const writer = new PostgresqlAlternativeProductRepository(drizzle(descriptionConnection));
    const reader = new PostgresqlAlternativeProductRepository(drizzle(client));
    const kept = () =>
      reader.findManyByProductId('source').then(items => items.find(item => item.alternativeProductId === 'keep'));
    expect((await kept())?.description).toEqual({
      reasonKo: null,
      differenceKo: null,
      reasonEn: null,
      differenceEn: null,
      migration: null,
      version: 0,
    });
    const blocked = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const listWriter = new PostgresqlAlternativeProductRepository(drizzle(client), async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('alternative-products:source', 0))`);
      blocked.resolve();
      await release.promise;
      return async () => {};
    });
    const replacement = listWriter.replaceByProductId('source', ['keep', 'added']);
    await blocked.promise;
    const edit = writer.updateDescription('source', 'kept-id', 0, koreanDescription);
    try {
      await expect
        .poll(async () => {
          const [activity] = await client<
            { wait_event: string | null }[]
          >`select wait_event from pg_stat_activity where pid = ${pid}`;
          return activity?.wait_event;
        })
        .toBe('advisory');
    } finally {
      release.resolve();
      try {
        await Promise.all([replacement, edit]);
      } finally {
        await descriptionConnection.end({ timeout: 5 });
      }
    }
    expect(await kept()).toMatchObject({ id: 'kept-id', description: { ...koreanDescription, version: 1 } });
    await expect(repository.updateDescription('source', 'kept-id', 0, koreanDescription)).rejects.toMatchObject({
      code: 'alternative-product/conflict',
    });
    await expect(repository.updateDescription('other', 'kept-id', 1, koreanDescription)).rejects.toMatchObject({
      code: 'alternative-product/conflict',
    });

    const badWrite = { ...koreanDescription, reasonKo: '이 변경은 롤백됩니다.' };
    await client`create function reject_alternative_description() returns trigger language plpgsql as $$ begin raise exception 'synthetic description failure'; end $$`;
    await client`create trigger reject_description_edit after update on alternative_products for each row when (new.reason_ko = '이 변경은 롤백됩니다.') execute function reject_alternative_description()`;
    try {
      await expect(repository.updateDescription('source', 'kept-id', 1, badWrite)).rejects.toThrow();
      expect((await kept())?.description).toEqual({ ...koreanDescription, migration: null, version: 1 });
    } finally {
      await client`drop trigger reject_description_edit on alternative_products`;
      await client`drop function reject_alternative_description()`;
    }

    await repository.replaceByProductId('source', []);
    await repository.replaceByProductId('source', ['keep']);
    await expect(repository.updateDescription('source', 'kept-id', 0, koreanDescription)).rejects.toMatchObject({
      code: 'alternative-product/conflict',
    });
    expect(await kept()).toMatchObject({ description: { reasonKo: null, version: 0 } });
    expect((await kept())?.id).not.toBe('kept-id');
  });

  describe('공개 대안 정원', () => {
    let productRepository: PostgresqlProductRepository;
    let resolver: ProductQueryResolver;
    let productQueries: string[];
    const manualIds = ['manual-3', 'manual-1', 'missing', 'manual-2', 'manual-4'];
    const autoIds = ['auto-1', 'auto-2', 'auto-3', 'auto-4', 'auto-5', 'auto-6'];
    const publicIds = async () =>
      (
        await resolver.alternatives({
          id: 'source',
          name: 'source',
          slug: 'source',
          summary: '',
          logoUrl: '',
        })
      ).map(product => product.id);

    beforeEach(async () => {
      await client`truncate alternative_products, products, product_tags cascade`;
      for (const id of ['source', ...manualIds.filter(id => id !== 'missing'), ...autoIds]) {
        const publishedAt = id.startsWith('manual')
          ? null
          : new Date(Date.UTC(2026, 0, 10 - Math.max(0, autoIds.indexOf(id)))).toISOString();
        const categoryIds = id.startsWith('manual') ? '[]' : '["shared"]';
        await client`insert into products (id, slug, name, summary, logo_url, published_at, category_ids)
          values (${id}, ${id}, ${id}, '', '', ${publishedAt}, ${categoryIds}::json)`;
      }
      for (const id of manualIds) {
        await client`insert into alternative_products (id, product_id, alternative_product_id) values (${`row-${id}`}, 'source', ${id})`;
      }
      productQueries = [];
      productRepository = new PostgresqlProductRepository(
        drizzle(client, {
          logger: {
            logQuery: query => {
              if (/^select .* from "products" /.test(query)) productQueries.push(query);
            },
          },
        })
      );
      const getAlternativeProductsUseCase = new GetAlternativeProducts(
        repository,
        productRepository,
        new AutoRecommender(productRepository, new PostgresqlProductTagRepository(drizzle(client)))
      );
      // Only the dependencies used by this field are supplied; Lambda verification covers full DI initialization.
      resolver = Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
        getAlternativeProductsUseCase,
        getProductUseCase: new GetProduct(productRepository),
        getPublishedProductUseCase: new GetPublishedProduct(productRepository),
        translationService: new TranslationService(new PostgresqlTranslationRepository(drizzle(client))),
      });
    });

    it('미발행·부재 수동 5개 대신 공개 자동 후보 5개를 반환하고 존재 여부도 일치한다', async () => {
      const before = await repository.findManyByProductId('source');
      expect(await publicIds()).toEqual(autoIds.slice(0, 5));
      expect(await productRepository.hasPublishedAlternatives('source')).toBe(true);
      expect(await repository.findManyByProductId('source')).toEqual(before);
    });

    it('공개 수동 항목을 먼저 두고 부족한 세 자리만 자동으로 보충한다', async () => {
      await client`update products set published_at = '2026-01-01' where id in ('manual-3', 'manual-1')`;
      expect(await publicIds()).toEqual(['manual-3', 'manual-1', ...autoIds.slice(0, 3)]);
    });

    it('최신 50개 밖의 카테고리 후보도 태그 점수를 반영하고 수동 대안 뒤에 둔다', async () => {
      await client`update products set published_at = '2029-01-01' where id = 'manual-3'`;
      await client`update products set published_at = '2028-01-01' where id = 'source'`;
      await client`update products set published_at = '2027-01-01' where id = 'auto-1'`;
      await client`update products set published_at = '2020-01-01' where id = 'auto-6'`;
      await client`insert into products (id, slug, name, summary, logo_url, published_at, category_ids)
        select 'noise-' || n, 'noise-' || n, 'noise-' || n, '', '', '2026-06-01'::timestamp, '[]'::json
        from generate_series(1, 50) n`;
      await client`insert into tags (id, name, type) values
        ('score-ai', 'score-ai', 'Featured'), ('score-crm', 'score-crm', 'Featured')
        on conflict (name) do nothing`;
      await client`insert into product_tags (id, product_id, tag_id)
        select product_id || '-' || tag_id, product_id, tag_id from (values
          ('source', 'score-ai'), ('source', 'score-crm'),
          ('auto-6', 'score-ai'), ('auto-6', 'score-crm'), ('auto-1', 'score-ai')
        ) fixture(product_id, tag_id)`;

      const recent = await productRepository.findTopNSortByPublishedAtDesc(50);
      expect(recent).toHaveLength(50);
      expect(recent.some(product => product.id === 'auto-6')).toBe(false);
      expect(recent.some(product => product.id === 'auto-1')).toBe(true);
      expect(await publicIds()).toEqual(['manual-3', 'auto-6', 'auto-1', 'auto-2', 'auto-3']);
    });

    it('공개 수동 5개가 있으면 원래 순서를 유지하며 자동 후보를 넣지 않는다', async () => {
      await client`insert into products (id, slug, name, summary, logo_url, published_at)
        values ('missing', 'missing', 'missing', '', '', '2026-01-01')`;
      await client`update products set published_at = '2026-01-01' where id like 'manual-%'`;
      expect(await publicIds()).toEqual(manualIds);
      // One selection/publication check plus one batch of selected product bodies, independent of five results.
      expect(productQueries).toHaveLength(2);
    });

    it('자기 관계가 정원을 차지하지 않으며 공개 수동 항목은 자동 후보와 중복되지 않는다', async () => {
      await client`truncate alternative_products`;
      for (const id of ['source', 'auto-2', 'manual-3', 'auto-1']) {
        await client`insert into alternative_products (id, product_id, alternative_product_id) values (${`row-${id}`}, 'source', ${id})`;
      }
      expect(await publicIds()).toEqual(['auto-2', 'auto-1', 'auto-3', 'auto-4', 'auto-5']);
    });

    it('공개 수동 항목이 5개를 넘어도 최대 5개를 반환한다', async () => {
      await client`truncate alternative_products`;
      for (const id of autoIds) {
        await client`insert into alternative_products (id, product_id, alternative_product_id) values (${`row-${id}`}, 'source', ${id})`;
      }
      expect(await publicIds()).toEqual(autoIds.slice(0, 5));
    });

    it('공개 후보가 없으면 빈 목록이며 자기 관계만으로 존재한다고 표시하지 않는다', async () => {
      await client`update products set published_at = null where id <> 'source'`;
      await client`insert into alternative_products (id, product_id, alternative_product_id) values ('row-self', 'source', 'source')`;
      expect(await publicIds()).toEqual([]);
      expect(await productRepository.hasPublishedAlternatives('source')).toBe(false);
    });

    function alternativeServer() {
      const mutationResolver = Object.assign(Object.create(ProductMutationResolver.prototype), {
        getProductUseCase: new GetProduct(productRepository),
        updateAlternativeProductUseCase: new UpdateAlternativeProduct(repository),
      });
      const server = new ApolloServer({
        schema: buildSchemaSync({
          resolvers: [ProductQueryResolver, ProductMutationResolver],
          authChecker: createAuthChecker(),
          container: { get: target => (target === ProductQueryResolver ? resolver : mutationResolver) },
        }),
        formatError: (formatted, error) => formatServerError(formatted, error, false),
      });
      const run = async (
        query: string,
        variables: Record<string, unknown> = {},
        roles: string[] = [AuthRole.Admin]
      ) => {
        const response = await server.executeOperation(
          { query, variables },
          { contextValue: { getRoles: () => roles } }
        );
        if (response.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
        return response.body.singleResult;
      };
      return { server, run };
    }

    it('관리자만 제외를 기록하며 공개 대안과 수동 저장이 같은 편집 판단을 반영한다', async () => {
      const { server, run } = alternativeServer();
      const management = `{ tempProductBySlug(slug: "source") {
        alternativeManagement { automatic { id } exclusions { alternativeProductId alternativeProductName note } }
      } }`;
      const publicQuery = `query($slug: String!) { productBySlug(slug: $slug) { alternatives { id } } }`;
      const write = `mutation($input: SetProductAlternativeExclusionInput!, $exclusionNote: String) {
        setProductAlternativeExclusion(input: $input, exclusionNote: $exclusionNote)
      }`;
      const selectManually = `mutation {
        updateAlternativeProduct(slug: "source", input: { alternativeProductIds: ["auto-1"] }) {
          product { manualAlternatives { id } }
        }
      }`;
      const input = { slug: 'source', alternativeProductId: 'auto-1', excluded: true };
      const expected = (ids: string[]) => ({ productBySlug: { alternatives: ids.map(id => ({ id })) } });
      const otherSource = expected(['source', 'auto-1', ...autoIds.slice(2, 5)]);

      try {
        await client`update products set published_at = '2026-01-10 01:00:00' where id = 'source'`;
        expect((await run(publicQuery, { slug: 'source' }, [])).data).toEqual(expected(autoIds.slice(0, 5)));
        expect((await run(publicQuery, { slug: 'auto-1' }, [])).data).toEqual(
          expected(['source', ...autoIds.slice(1, 5)])
        );
        expect((await run(publicQuery, { slug: 'auto-2' }, [])).data).toEqual(otherSource);
        for (const roles of [[], ['user']]) {
          const forbiddenRead = await run(
            '{ productBySlug(slug: "source") { alternativeManagement { exclusions { note } } } }',
            {},
            roles
          );
          expect(forbiddenRead.errors?.[0].path).toEqual(['productBySlug', 'alternativeManagement']);
          expect((await run(write, { input }, roles)).errors?.[0].path).toEqual(['setProductAlternativeExclusion']);
        }
        expect(await repository.findExclusionsByProductId('source')).toEqual([]);
        expect((await run(write, { input: { ...input, alternativeProductId: 'missing' } })).errors).toHaveLength(1);
        expect((await run(write, { input: { ...input, alternativeProductId: 'source' } })).errors).toHaveLength(1);
        expect((await run(write, { input, exclusionNote: 'x'.repeat(501) })).errors).toHaveLength(1);

        await client`update products set name = '제외한 후보' where id = 'auto-1'`;
        expect((await run(write, { input, exclusionNote: '첫 메모' })).data).toEqual({
          setProductAlternativeExclusion: true,
        });
        expect((await run(write, { input, exclusionNote: '첫 메모' })).data).toEqual({
          setProductAlternativeExclusion: true,
        });
        for (const exclusionNote of ['다른 메모', null]) {
          expect((await run(write, { input, exclusionNote })).errors?.[0]).toMatchObject({
            message: '이미 다른 사유로 제외한 서비스입니다. 저장된 사유: 첫 메모',
            extensions: { code: 'alternative-product/conflict' },
          });
        }
        expect((await run(management)).data).toEqual({
          tempProductBySlug: {
            alternativeManagement: {
              automatic: autoIds.slice(1).map(id => ({ id })),
              exclusions: [{ alternativeProductId: 'auto-1', alternativeProductName: '제외한 후보', note: '첫 메모' }],
            },
          },
        });
        expect((await run(publicQuery, { slug: 'source' }, [])).data).toEqual(expected(autoIds.slice(1)));
        expect((await run(publicQuery, { slug: 'auto-1' }, [])).data).toEqual(
          expected(['source', ...autoIds.slice(1, 5)])
        );
        expect((await run(publicQuery, { slug: 'auto-2' }, [])).data).toEqual(otherSource);
        await client`update products set published_at = '2026-01-01' where id in ('manual-3', 'manual-1')`;
        expect((await run(publicQuery, { slug: 'source' }, [])).data).toEqual(
          expected(['manual-3', 'manual-1', ...autoIds.slice(1, 4)])
        );
        expect((await run(management)).data?.tempProductBySlug).toMatchObject({
          alternativeManagement: { automatic: autoIds.slice(1, 4).map(id => ({ id })) },
        });

        const conflict = await run(selectManually);
        expect(conflict.errors?.[0]).toMatchObject({
          message: '제외된 서비스의 제외를 해제한 뒤 수동 대안으로 연결해 주세요.',
          extensions: { code: 'alternative-product/conflict' },
        });
        const manual = await repository.findManyByProductId('source');
        expect(manual.map(row => row.alternativeProductId).sort()).toEqual([...manualIds].sort());

        // The excluded candidate would still win by both category and tag after edits.
        await client`insert into tags (id, name, type) values ('exclude-tag', 'exclude-tag', 'Featured')
          on conflict (name) do nothing`;
        await client`insert into product_tags (id, product_id, tag_id) values
          ('exclude-source', 'source', 'exclude-tag'), ('exclude-auto', 'auto-1', 'exclude-tag')`;
        await client`update products set published_at = null where id not in ('source', 'auto-1')`;
        expect((await run(publicQuery, { slug: 'source' }, [])).data).toEqual(expected([]));
        expect(await productRepository.hasPublishedAlternatives('source')).toBe(false);
        expect(await productRepository.hasPublishedAlternatives('auto-1')).toBe(true);
        await client`insert into products (id, slug, name, summary, logo_url, published_at, category_ids)
          values ('new-candidate', 'new-candidate', '새 후보', '', '', '2026-02-01', '["shared"]'::json)`;
        expect((await run(publicQuery, { slug: 'source' }, [])).data).toEqual(expected(['new-candidate']));
        expect((await run(write, { input: { ...input, excluded: false } })).data).toEqual({
          setProductAlternativeExclusion: true,
        });
        expect((await run(publicQuery, { slug: 'source' }, [])).data).toEqual(expected(['auto-1', 'new-candidate']));
        expect((await run(selectManually)).data).toEqual({
          updateAlternativeProduct: { product: { manualAlternatives: [{ id: 'auto-1' }] } },
        });
        expect((await run(write, { input })).errors?.[0].extensions?.code).toBe('alternative-product/conflict');
        expect(await repository.findExclusionsByProductId('source')).toEqual([]);
      } finally {
        await server.stop();
      }
    });

    it.each([
      ['2026-02-28T14:59:59Z', '2026-02-28', '2026-03-01'],
      ['2026-02-28T15:00:00Z', '2026-03-01', '2026-03-02'],
    ])('한국 시간 자정 전후에 오늘까지만 확인일로 저장한다: %s', async (now, today, tomorrow) => {
      const { server, run } = alternativeServer();
      const save = (checkedOn: string) =>
        run(
          `mutation($input: UpdateManualAlternativeDescriptionInput!) {
        updateManualAlternativeDescription(slug: "source", input: $input)
      }`,
          {
            input: {
              relationId: 'row-manual-3',
              expectedVersion: 0,
              migration: {
                exportFormat: 'CSV',
                importFormat: 'CSV',
                omissions: '댓글',
                sourceUrl: 'https://example.org/docs',
                checkedOn,
              },
            },
          }
        );
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        vi.setSystemTime(new Date(now));
        expect((await save(tomorrow)).errors?.[0].extensions?.code).toBe('alternative-product/invalid-args');
        expect((await save(today)).data).toEqual({ updateManualAlternativeDescription: true });
        expect(
          (await client`select migration->>'checkedOn' as day from alternative_products where id='row-manual-3'`)[0].day
        ).toBe(today);
      } finally {
        vi.useRealTimers();
        await server.stop();
      }
    });

    it('이전 근거는 해당 방향에만 저장하고 중지·제외된 수동 대안은 제공하지 않는다', async () => {
      const { server, run } = alternativeServer();
      const migration = {
        exportFormat: '문서 ZIP',
        importFormat: 'Markdown',
        omissions: '댓글',
        sourceUrl: 'https://example.org/docs',
        checkedOn: '2026-02-28',
      };
      const input = { relationId: 'row-manual-3', expectedVersion: 0, reasonKo: '문서 편집' };
      const write = `mutation($input: UpdateManualAlternativeDescriptionInput!) {
        updateManualAlternativeDescription(slug: "source", input: $input)
      }`;
      const read = async (slug: string, locale = 'ko') =>
        (
          await run(
            `query($slug: String!, $locale:String!) {
        productBySlug(slug: $slug, locale:$locale) { migrationAlternatives { product { id } reason migration { exportFormat importFormat omissions sourceUrl checkedOn } } }
      }`,
            { slug, locale },
            []
          )
        ).data?.productBySlug;
      try {
        await client`update products set published_at = '2026-01-01' where id in ('manual-3','manual-1')`;
        await client`insert into alternative_products (id, product_id, alternative_product_id) values ('reverse', 'manual-3', 'source'), ('other', 'manual-1', 'manual-3')`;
        await client`insert into alternative_product_exclusions (product_id, alternative_product_id) values ('source','manual-1')`;
        for (const invalid of [
          { checkedOn: '2026-02-29' },
          { checkedOn: '9999-12-31' },
          { checkedOn: '0000-01-01' },
          { sourceUrl: 'javascript:alert(1)' },
          { sourceUrl: 'https://user@example.org' },
          { omissions: ' ' },
          { omissionsEn: 'Comments' },
        ]) {
          expect(
            (await run(write, { input: { ...input, migration: { ...migration, ...invalid } } })).errors?.[0].extensions
              ?.code
          ).toBe('alternative-product/invalid-args');
        }
        expect((await run(write, { input: { ...input, migration } }, [])).errors?.[0].path).toEqual([
          'updateManualAlternativeDescription',
        ]);
        expect((await run(write, { input: { ...input, migration } })).data).toEqual({
          updateManualAlternativeDescription: true,
        });
        expect((await run(write, { input: { ...input, expectedVersion: 1 } })).data).toEqual({
          updateManualAlternativeDescription: true,
        });
        expect(await read('source')).toEqual({
          migrationAlternatives: [{ product: { id: 'manual-3' }, reason: input.reasonKo, migration }],
        });
        for (const [slug, id] of [
          ['manual-3', 'source'],
          ['manual-1', 'manual-3'],
        ] as const) {
          expect(await read(slug)).toEqual({
            migrationAlternatives: [{ product: { id }, reason: null, migration: null }],
          });
        }
        expect(await read('source', 'en')).toMatchObject({ migrationAlternatives: [{ migration: null }] });
        const translated = {
          ...migration,
          exportFormatEn: 'Document ZIP',
          importFormatEn: 'Markdown files',
          omissionsEn: 'Comments',
        };
        expect((await run(write, { input: { ...input, expectedVersion: 2, migration: translated } })).data).toEqual({
          updateManualAlternativeDescription: true,
        });
        expect(await read('source', 'en')).toMatchObject({
          migrationAlternatives: [
            {
              migration: {
                ...migration,
                exportFormat: 'Document ZIP',
                importFormat: 'Markdown files',
                omissions: 'Comments',
              },
            },
          ],
        });
        expect((await run(write, { input: { ...input, expectedVersion: 3, migration: null } })).data).toEqual({
          updateManualAlternativeDescription: true,
        });
        expect(await read('source')).toMatchObject({ migrationAlternatives: [{ migration: null }] });
        await client`update products set visibility_paused = true where id = 'manual-3'`;
        expect(await read('source')).toEqual({ migrationAlternatives: [] });
      } finally {
        await server.stop();
      }
    });

    it('관리자 설명을 공개 가능한 방향의 수동 대안에만 해당 언어로 반환한다', async () => {
      const { server, run } = alternativeServer();
      const admin = `{
        tempProductBySlug(slug: "source") {
          manualAlternativeDescription(alternativeProductId: "manual-3") {
            id version reasonKo differenceKo reasonEn differenceEn
          }
          automatic: manualAlternativeDescription(alternativeProductId: "auto-1") { id }
        }
      }`;
      const write = `mutation($slug: String!, $input: UpdateManualAlternativeDescriptionInput!) {
        updateManualAlternativeDescription(slug: $slug, input: $input)
      }`;
      const read = `query($slug: String!, $locale: String!) {
        productBySlug(slug: $slug, locale: $locale) {
          alternatives { id }
          alternativeDetails { product { id summary } reason difference }
        }
      }`;
      const input = {
        relationId: 'row-manual-3',
        expectedVersion: 0,
        reasonKo: '<example> 팀 초대 가능\n공동 편집',
        differenceKo: '로컬 저장만 지원',
        differenceEn: 'Files stay on this device',
      };
      try {
        await client`update products set published_at = '2026-01-01' where id in ('manual-3', 'manual-1')`;
        await client`update products set summary = '기존 요약' where id = 'manual-3'`;
        await client`insert into alternative_products (id, product_id, alternative_product_id)
          values ('reverse-relation', 'manual-3', 'source')`;
        expect((await run(admin)).data).toMatchObject({
          tempProductBySlug: {
            manualAlternativeDescription: { id: input.relationId, version: 0, reasonKo: null, differenceEn: null },
            automatic: null,
          },
        });
        expect(
          (
            await run(
              `{ productBySlug(slug: "source") {
          manualAlternativeDescription(alternativeProductId: "manual-3") { id }
        } }`,
              {},
              []
            )
          ).errors?.[0].path
        ).toEqual(['productBySlug', 'manualAlternativeDescription']);
        expect((await run(write, { slug: 'source', input }, [])).errors?.[0].path).toEqual([
          'updateManualAlternativeDescription',
        ]);
        expect((await run(write, { slug: 'manual-3', input })).errors?.[0].extensions?.code).toBe(
          'alternative-product/conflict'
        );
        expect(
          (await run(write, { slug: 'source', input: { ...input, reasonKo: 'x'.repeat(501) } })).errors?.[0].extensions
            ?.code
        ).toBe('alternative-product/invalid-args');
        expect((await run(write, { slug: 'source', input })).data).toEqual({
          updateManualAlternativeDescription: true,
        });
        expect((await run(admin)).data).toMatchObject({
          tempProductBySlug: {
            manualAlternativeDescription: {
              id: input.relationId,
              reasonKo: input.reasonKo,
              differenceKo: input.differenceKo,
              reasonEn: null,
              differenceEn: input.differenceEn,
              version: 1,
            },
          },
        });

        const ko = (await run(read, { slug: 'source', locale: 'ko' }, [])).data?.productBySlug;
        expect(ko).toEqual({
          alternatives: ['manual-3', 'manual-1', ...autoIds.slice(0, 3)].map(id => ({ id })),
          alternativeDetails: [
            {
              product: { id: 'manual-3', summary: '기존 요약' },
              reason: input.reasonKo,
              difference: input.differenceKo,
            },
            ...['manual-1', ...autoIds.slice(0, 3)].map(id => ({
              product: { id, summary: '' },
              reason: null,
              difference: null,
            })),
          ],
        });
        expect((await run(read, { slug: 'source', locale: 'en' }, [])).data?.productBySlug).toMatchObject({
          alternativeDetails: expect.arrayContaining([
            { product: { id: 'manual-3', summary: '기존 요약' }, reason: null, difference: input.differenceEn },
          ]),
        });
        expect((await run(read, { slug: 'manual-3', locale: 'ko' }, [])).data?.productBySlug).toMatchObject({
          alternativeDetails: [{ product: { id: 'source', summary: '' }, reason: null, difference: null }],
        });
        await client`update products set visibility_paused = true where id = 'manual-3'`;
        const paused = (await run(read, { slug: 'source', locale: 'ko' }, [])).data?.productBySlug;
        expect(paused).toMatchObject({
          alternativeDetails: expect.not.arrayContaining([
            expect.objectContaining({ product: expect.objectContaining({ id: 'manual-3' }) }),
          ]),
        });
        expect((await run('{ tempProductBySlug(slug: "manual-3") { alternativeDetails { reason } } }')).data).toEqual({
          tempProductBySlug: { alternativeDetails: [] },
        });

        const fullLength = '🌐'.repeat(500);
        expect(
          (
            await run(write, {
              slug: 'source',
              input: { relationId: input.relationId, expectedVersion: 1, reasonEn: fullLength },
            })
          ).data
        ).toEqual({ updateManualAlternativeDescription: true });
        expect((await run(admin)).data).toMatchObject({
          tempProductBySlug: { manualAlternativeDescription: { version: 2, reasonEn: fullLength } },
        });
        expect(
          (await run(write, { slug: 'source', input: { relationId: input.relationId, expectedVersion: 2 } })).data
        ).toEqual({ updateManualAlternativeDescription: true });
        expect((await run(admin)).data).toMatchObject({
          tempProductBySlug: {
            manualAlternativeDescription: {
              id: input.relationId,
              version: 3,
              reasonKo: null,
              differenceKo: null,
              reasonEn: null,
              differenceEn: null,
            },
          },
        });
      } finally {
        await server.stop();
      }
    });

    it('동시 수동 저장과 제외 중 하나만 성공하고 실패한 제외는 남지 않는다', async () => {
      const otherWriter = new PostgresqlAlternativeProductRepository(drizzle(client));
      const exclusion = { productId: 'source', alternativeProductId: 'auto-1', note: null };
      const results = await Promise.allSettled([
        repository.exclude(exclusion),
        otherWriter.replaceByProductId('source', ['auto-1']),
      ]);
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
      expect(results.find(result => result.status === 'rejected')).toMatchObject({
        reason: { code: 'alternative-product/conflict' },
      });
      const excluded = await repository.findExclusionsByProductId('source');
      const manual = await repository.findManyByProductId('source');
      expect(
        Number(excluded.some(row => row.alternativeProductId === 'auto-1')) +
          Number(manual.some(row => row.alternativeProductId === 'auto-1'))
      ).toBe(1);
      await expect(repository.exclude({ ...exclusion, alternativeProductId: 'reject' })).rejects.toThrow();
      expect(await repository.findExclusionsByProductId('source')).toEqual(excluded);
    });

    it('발행 시각이 같아도 카테고리 상위 30개에서 공개 대안과 사이트맵이 같은 후보를 읽는다', async () => {
      await client`update products set published_at = null where id <> 'source'`;
      await client`insert into products (id, slug, name, summary, logo_url, published_at, category_ids)
        select id, id, id, '', '', '2026-02-01', '["shared"]'::json
        from (
          select 'category-' || lpad(n::text, 2, '0') as id
          from generate_series(31, 1, -1) n
        ) candidates`;
      await client`insert into alternative_product_exclusions (product_id, alternative_product_id)
        select 'source', 'category-' || lpad(n::text, 2, '0') from generate_series(1, 30) n`;

      expect(await publicIds()).toEqual([]);
      expect(await productRepository.hasPublishedAlternatives('source')).toBe(false);
      await repository.restore('source', 'category-30');
      expect(await publicIds()).toEqual(['category-30']);
      expect(await productRepository.hasPublishedAlternatives('source')).toBe(true);
    });

    it('분류가 없어도 같은 태그의 서비스를 공개 시점과 상관없이 대안과 사이트맵에 넣는다', async () => {
      await client`update products set category_ids = '[]'::json where id = 'source'`;
      await client`insert into products (id, slug, name, summary, logo_url, published_at)
        select 'newer-' || n, 'newer-' || n, 'newer-' || n, '', '', '2026-06-01' from generate_series(1, 60) n`;
      await client`insert into tags (id, name, type) values ('tag-music', 'tag-music', 'Featured')
        on conflict (name) do nothing`;
      await client`insert into product_tags (id, product_id, tag_id)
        select 'music-' || id, id, 'tag-music' from products where id in ('source', 'auto-6', 'manual-4')`;
      await client`update products set published_at = '2010-01-01' where id = 'auto-6'`;

      expect(await publicIds()).toEqual(['auto-6']);
      expect(await productRepository.hasPublishedAlternatives('source')).toBe(true);

      await repository.exclude({ productId: 'source', alternativeProductId: 'auto-6', note: null });
      expect(await publicIds()).toEqual([]);
      expect(await productRepository.hasPublishedAlternatives('source')).toBe(false);
      await client`insert into product_tags (id, product_id, tag_id) values ('music-auto-5', 'auto-5', 'tag-music')`;
      expect(await publicIds()).toEqual(['auto-5']);
      expect(await productRepository.hasPublishedAlternatives('source')).toBe(true);
    });

    it('발행 시각이 같아도 태그마다 상위 50개에서 공개 대안과 사이트맵이 같은 후보를 읽는다', async () => {
      await client`update products set published_at = null where id <> 'source'`;
      await client`insert into products (id, slug, name, summary, logo_url, published_at)
        select id, id, id, '', '', '2026-02-01'
        from (
          select 'tag-candidate-' || lpad(n::text, 2, '0') as id
          from generate_series(51, 1, -1) n
        ) candidates`;
      await client`insert into tags (id, name, type) values ('tag-boundary', 'tag-boundary', 'Featured')
        on conflict (name) do nothing`;
      await client`insert into product_tags (id, product_id, tag_id)
        select 'b-' || id, id, 'tag-boundary' from products where id = 'source' or id like 'tag-candidate-%'`;
      await client`insert into alternative_product_exclusions (product_id, alternative_product_id)
        select 'source', 'tag-candidate-' || lpad(n::text, 2, '0') from generate_series(1, 50) n`;
      expect(await publicIds()).toEqual([]);
      expect(await productRepository.hasPublishedAlternatives('source')).toBe(false);

      await repository.restore('source', 'tag-candidate-50');
      expect(await publicIds()).toEqual(['tag-candidate-50']);
      expect(await productRepository.hasPublishedAlternatives('source')).toBe(true);
    });
  });

  describe('선정된 공개 대안 본문 일괄 조회', () => {
    const selectedIds = Array.from({ length: 20 }, (_, index) => `batch-${String(20 - index).padStart(2, '0')}`);
    const root = {
      id: 'source',
      slug: 'source',
      name: '원본',
      summary: '',
      logoUrl: '',
    };
    let queries: string[];
    let productRepository: PostgresqlProductRepository;
    let translationService: TranslationService;
    const createResolver = (ids: string[], reader = productRepository) =>
      Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
        // Selection is a separate policy with a five-item cap. Exercise hydration at 1/5/20 independently.
        getAlternativeProductsUseCase: {
          execute: async () =>
            ids.map(
              alternativeProductId =>
                new AlternativeProduct({
                  productId: 'source',
                  alternativeProductId,
                })
            ),
        },
        getPublishedProductUseCase: new GetPublishedProduct(reader),
        translationService,
      });
    const selectsFrom = (table: string) =>
      queries.filter(query => /^select .*? from "([^"]+)" /.exec(query)?.[1] === table);
    const productSelects = () => selectsFrom('products');

    beforeEach(async () => {
      await client`truncate products, translations, translation_overrides cascade`;
      await client`insert into products (id, slug, name, summary, description, logo_url, published_at)
        select 'batch-' || lpad(n::text, 2, '0'), 'batch-' || n, '상품 ' || n,
          '요약 ' || n, '본문 ' || n, '', '2026-01-01'::timestamp from generate_series(1, 20) n`;
      await client`insert into products (id, slug, name, summary, logo_url)
        values ('unpublished', 'unpublished', '미발행', '', '')`;
      queries = [];
      const db = drizzle(client, {
        logger: { logQuery: query => queries.push(query) },
      });
      productRepository = new PostgresqlProductRepository(db);
      translationService = new TranslationService(new PostgresqlTranslationRepository(db));
    });

    it.each([1, 5, 20])('대안 %i개의 본문을 SELECT 한 번으로 읽고 입력 순서를 유지한다', async count => {
      const ids = selectedIds.slice(0, count);
      const result = await createResolver(ids).alternatives(root);
      expect(result.map(product => product.id)).toEqual(ids);
      expect(productSelects()).toHaveLength(1);
    });

    it('없는 상품과 미발행 상품만 제외하고 빈 선정 결과에서는 SQL을 실행하지 않는다', async () => {
      const result = await createResolver(['batch-09', 'missing', 'unpublished', 'batch-02']).alternatives(root);
      expect(result.map(product => product.id)).toEqual(['batch-09', 'batch-02']);
      expect(productSelects()).toHaveLength(1);
      queries.length = 0;
      expect(await createResolver([]).alternatives(root)).toEqual([]);
      expect(queries).toEqual([]);
    });

    it('한영 번역과 필드별 fallback을 유지하고 다음 조회에서 변경·삭제를 바로 읽는다', async () => {
      const translations = new PostgresqlTranslationRepository(drizzle(client));
      await translations.upsertMany([
        {
          entityType: 'Product',
          entityId: 'batch-09',
          locale: 'en',
          field: 'name',
          value: 'Product Nine',
          sourceHash: computeSourceHash('상품 9'),
          model: 'fixture',
          promptVersion: 'fixture',
        },
        {
          entityType: 'Product',
          entityId: 'batch-09',
          locale: 'en',
          field: 'description',
          value: 'Body Nine',
          sourceHash: computeSourceHash('본문 9', 'description'),
          model: 'fixture',
          promptVersion: 'fixture',
        },
        {
          entityType: 'Product',
          entityId: 'batch-02',
          locale: 'en',
          field: 'summary',
          value: 'Stale summary',
          sourceHash: computeSourceHash('이전 요약'),
          model: 'fixture',
          promptVersion: 'fixture',
        },
      ]);
      await client`insert into translation_overrides (entity_type, entity_id, locale, field, source_hash, source_revision, value, revision)
        values ('Product', 'batch-02', 'en', 'name', ${computeSourceHash('상품 2', 'name')}, 0, 'Reviewed Product Two', 1)`;
      const resolver = createResolver(['batch-09', 'batch-02']);
      const ko = await resolver.alternatives({ ...root, locale: 'ko' });
      expect(
        ko.map(({ name, summary, description, locale }) => ({
          name,
          summary,
          description,
          locale,
        }))
      ).toEqual([
        {
          name: '상품 9',
          summary: '요약 9',
          description: '본문 9',
          locale: 'ko',
        },
        {
          name: '상품 2',
          summary: '요약 2',
          description: '본문 2',
          locale: 'ko',
        },
      ]);
      queries.length = 0;
      const en = await resolver.alternatives({ ...root, locale: 'en' });
      expect(
        en.map(({ name, summary, description, locale }) => ({
          name,
          summary,
          description,
          locale,
        }))
      ).toEqual([
        {
          name: 'Product Nine',
          summary: '요약 9',
          description: 'Body Nine',
          locale: 'en',
        },
        {
          name: 'Reviewed Product Two',
          summary: '요약 2',
          description: '본문 2',
          locale: 'en',
        },
      ]);
      expect(productSelects()).toHaveLength(1);
      expect(selectsFrom('translations')).toHaveLength(1);
      expect(selectsFrom('translation_overrides')).toHaveLength(1);
      await client`update products set name = '바뀐 상품' where id = 'batch-09'`;
      await client`delete from products where id = 'batch-02'`;
      const fresh = await resolver.alternatives({ ...root, locale: 'en' });
      expect(fresh.map(({ id, name }) => ({ id, name }))).toEqual([{ id: 'batch-09', name: '바뀐 상품' }]);
    });

    it('실제 연결 종료 오류를 정상 빈 목록으로 반환하지 않는다', async () => {
      const closedClient = postgres(url!, { max: 1, connect_timeout: 5 });
      await closedClient`select 1`;
      await closedClient.end({ timeout: 5 });
      const resolver = createResolver(['batch-09'], new PostgresqlProductRepository(drizzle(closedClient)));
      await expect(resolver.alternatives(root)).rejects.toMatchObject({
        cause: { code: 'CONNECTION_ENDED' },
      });
    });
  });

  it('추가 실패 시 삭제를 롤백하고 기존 행 ID와 캐시를 보존한다', async () => {
    const before = await rows();
    const cached = await repository.findManyByProductId('source');
    await expect(update(['keep', 'reject'])).rejects.toMatchObject({
      cause: { message: 'synthetic alternative write failure' },
    });
    expect(await rows()).toEqual(before);
    expect(await repository.findManyByProductId('source')).toEqual(cached);
  });

  it('자기 상품을 포함한 교체는 SQL 쓰기 없이 기존 관계를 보존한다', async () => {
    const before = await rows();
    const queries: string[] = [];
    const loggedRepository = new PostgresqlAlternativeProductRepository(
      drizzle(client, {
        logger: { logQuery: query => queries.push(query) },
      })
    );

    await expect(
      new UpdateAlternativeProduct(loggedRepository).execute({
        productId: 'source',
        alternativeProductIds: ['keep', 'source', 'new'],
      })
    ).rejects.toMatchObject({ code: 'alternative-product/invalid-args' });
    expect(queries.filter(query => /\b(insert|update|delete)\b/i.test(query))).toEqual([]);
    expect(await rows()).toEqual(before);
  });

  it('이미 저장된 자기 관계는 삭제하지 않고 조회 결과에서만 제외한다', async () => {
    await client`insert into alternative_products (id, product_id, alternative_product_id) values ('legacy-self', 'source', 'source')`;
    const before = await rows();

    const result = await new GetAlternativeProducts(repository, {
      findPublishedByIds: async ids =>
        ids.map(
          id =>
            new Product({
              id,
              slug: id,
              name: id,
              summary: '',
              logoUrl: '',
              publishedAt: new Date(),
            })
        ),
    }).execute({
      productId: 'source',
    });

    expect(result.map(row => row.alternativeProductId)).toEqual(['keep', 'old']);
    expect(await rows()).toEqual(before);
  });

  it('유지된 행 ID를 보존하고 중복·빈값을 제거하며 commit 후 캐시를 갱신한다', async () => {
    await repository.findManyByProductId('source');
    await update(['keep', '', 'new', 'new']);
    const result = await rows();
    expect(result.map(row => row.alternative_product_id)).toEqual(['keep', 'new']);
    expect(result[0].id).toBe('kept-id');
    expect((await repository.findManyByProductId('source')).map(row => row.alternativeProductId).sort()).toEqual([
      'keep',
      'new',
    ]);
    await update([]);
    expect(await rows()).toEqual([]);
    expect(await repository.findManyByProductId('source')).toEqual([]);
  });

  it('변경 없는 교체는 행을 다시 쓰지 않는다', async () => {
    const before = await rows();
    // A real DB trigger rejects every write, including delete-and-reinsert implementations.
    const guardedClient = postgres(url!, {
      max: 1,
      connection: { 'darun.reject_all': 'true' },
    });
    try {
      const guardedRepository = new PostgresqlAlternativeProductRepository(drizzle(guardedClient));
      await new UpdateAlternativeProduct(guardedRepository).execute({
        productId: 'source',
        alternativeProductIds: ['old', 'keep', 'keep', ''],
      });
      expect(await rows()).toEqual(before);
    } finally {
      await guardedClient.end({ timeout: 5 });
    }
  });

  it('이전 조회 캐시 대신 잠금 후 최신 DB 목록을 교체한다', async () => {
    await repository.findManyByProductId('source');
    const otherWriter = new PostgresqlAlternativeProductRepository(drizzle(client));
    await new UpdateAlternativeProduct(otherWriter).execute({
      productId: 'source',
      alternativeProductIds: ['keep', 'concurrent'],
    });
    await update(['keep', 'next']);
    expect((await rows()).map(row => row.alternative_product_id)).toEqual(['keep', 'next']);
  });

  it.each([false, true])('같은 상품의 병렬 교체는 한 요청의 완전한 목록이 된다 (빈 목록 시작: %s)', async empty => {
    if (empty) await client`truncate alternative_products`;
    const requests = Array.from({ length: 12 }, (_, index) => ['shared', `choice-${index}`]);
    const results = await Promise.allSettled(
      requests.map(ids => {
        const writer = new PostgresqlAlternativeProductRepository(drizzle(client));
        return new UpdateAlternativeProduct(writer).execute({
          productId: 'source',
          alternativeProductIds: ids,
        });
      })
    );
    expect(results.map(result => result.status)).toEqual(Array(12).fill('fulfilled'));
    const final = (await rows()).map(row => String(row.alternative_product_id)).sort();
    expect(requests.map(ids => [...ids].sort())).toContainEqual(final);
  });
});
