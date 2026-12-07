import 'reflect-metadata';
import {
  PostgresqlProductDescriptionEvidenceAssembler,
  PostgresqlProductFeatureResearch,
  PostgresqlProductFeatureRepository,
  PostgresqlProductResearchJobRepository,
  PostgresqlProductResearchMaterializationRepository,
} from '@darun/products-datasource';
import { ProductResearchMutationResolver, ProductResearchQueryResolver } from '@darun/products-feature/server';
import {
  ProductResearchReviewService,
  ProductResearchService,
  type ProductResearchQueueService,
} from '@darun/products-service';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { Container } from 'typedi';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ProductContentSyncRegistrarToken } from '../../../libs/products/datasource/src/repositories/productContentSync';
import { registerProductContentSync } from '../src/adapters/PostgresqlProductContentSync';
import { AdminProductFeatureResearchResolver } from '../src/app/graphql/AdminProductFeatureResearch.resolver';
import { createGraphQLDiagnostics } from '../src/app/graphqlDiagnostics';

const url = process.env['FEATURE_RESEARCH_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const startMutation = `mutation($input: RequestProductFeatureResearchInput!) {
  requestProductFeatureResearch(input: $input) { id status officialUrl }
}`;
const applyMutation = `mutation($input: ApplyProductFeatureResearchInput!) {
  applyProductFeatureResearch(input: $input) {
    jobId revision changes { featureId before { name summary } after { name summary } anchors { sourceId excerpt } }
    sources { url snippet }
  }
}`;
const workspaceQuery = `query($slug: String!, $jobId: ID) {
  adminProductFeatureResearch(slug: $slug, jobId: $jobId) {
    canApply revision job { id status }
    features { id name summary }
    latestApplied { jobId changes { after { name } } sources { url snippet } }
  }
}`;
const add = { proposal: 1, featureId: null };
const update = { proposal: 0, featureId: 'feature-a' };
const excerpts = ['Search supports pinned filters.', 'Exports are available as CSV.', 'Supports schedule reminders.'];
const officialUrl = 'https://fixture.example/';

suite('feature research through Apollo and PostgreSQL', () => {
  let sql: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;
  let jobs: PostgresqlProductResearchJobRepository;
  let featureRepository: PostgresqlProductFeatureRepository;
  let assembler: PostgresqlProductDescriptionEvidenceAssembler;
  const research = new ProductResearchService();
  const sendJob = vi.fn<ProductResearchQueueService['sendJob']>().mockResolvedValue(true);

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_feature_research' || target.search) {
      throw new Error('Requires isolated local darun_feature_research database');
    }
    sql = postgres(url!, { connect_timeout: 5, onnotice: () => undefined, connection: { TimeZone: 'UTC' } });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    jobs = new PostgresqlProductResearchJobRepository(db);
    featureRepository = new PostgresqlProductFeatureRepository(db);
    const featureResearch = new AdminProductFeatureResearchResolver(new PostgresqlProductFeatureResearch(db));
    const materialization = new PostgresqlProductResearchMaterializationRepository(db);
    assembler = new PostgresqlProductDescriptionEvidenceAssembler(db);
    const unused = undefined as never;
    const requests = new ProductResearchMutationResolver(
      jobs,
      unused,
      materialization,
      research,
      new ProductResearchReviewService(jobs, materialization),
      { sendJob } as unknown as ProductResearchQueueService,
      unused,
      unused
    );
    const history = new ProductResearchQueryResolver(jobs);
    server = createServer({
      options: {
        resolvers: [AdminProductFeatureResearchResolver, ProductResearchMutationResolver, ProductResearchQueryResolver],
        container: {
          get: target =>
            target === AdminProductFeatureResearchResolver
              ? featureResearch
              : target === ProductResearchMutationResolver
                ? requests
                : history,
        },
        authChecker: createAuthChecker(),
      },
      config: { playground: false, plugins: [createGraphQLDiagnostics()] },
    });
    await server.start();
  }, 30_000);

  afterAll(async () => {
    await server?.stop();
    Container.remove(ProductContentSyncRegistrarToken);
    await sql?.end({ timeout: 5 });
  });

  beforeEach(async () => {
    sendJob.mockClear();
    Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });
    await sql.begin(async tx => {
      await tx`truncate products, product_features, product_research_jobs, product_feature_screenshot_refs,
        product_screenshots, translation_jobs cascade`;
      await tx`insert into products (id, slug, name, summary, description, logo_url, published_at, content_revision)
        values ('product-a', 'product-a', 'Existing', 'Published summary', 'Published body', '', now(), 9),
        ('product-b', 'product-b', 'Other', '', null, '', null, 2)`;
      await tx`insert into product_features (id, product_id, name, emoji, summary, revision)
        values ('feature-a', 'product-a', 'Search', '🔎', 'Old search', 3),
        ('feature-keep', 'product-a', 'Reminders', '📅', 'Keep unchanged', 1),
        ('feature-other', 'product-b', 'Other feature', 'O', 'Other summary', 0)`;
      await tx`insert into product_screenshots (id, product_id, image_url, image_alt)
        values ('screen-a', 'product-a', 'https://fixture.example/search.png', 'Search screen')`;
      await tx`insert into product_feature_screenshot_refs (feature_id, product_screenshot_id, position)
        values ('feature-a', 'screen-a', 0)`;
    });
  });

  async function run(query: string, variables: Record<string, unknown>, admin = true) {
    const response = await server.executeOperation(
      { query, variables },
      {
        contextValue: { getRoles: async () => (admin ? [AuthRole.Admin] : []) },
      }
    );
    if (response.body.kind !== 'single') throw new Error('Expected single GraphQL response');
    return response.body.singleResult;
  }

  const start = (requestId = randomUUID(), productId = 'product-a', admin = true) =>
    run(startMutation, { input: { requestId, productId, officialUrl } }, admin);

  const apply = (
    jobId: string,
    selections = [update, add],
    { productId = 'product-a', expectedRevision = '9', admin = true } = {}
  ) => run(applyMutation, { input: { productId, jobId, expectedRevision, selections } }, admin);

  async function complete(
    jobId: string,
    sourcePath = 'manual',
    featureExcerpts = excerpts,
    earlierExcerpts: string[] = [],
    documentation?: { excerpt: string; summary: string }
  ) {
    const identity = 'Existing is an issue tracker.';
    const featureSourceId = (index: number) => `s${earlierExcerpts.length + index + 2}`;
    const extraExcerpts = documentation ? [documentation.excerpt] : [];
    const sources = [
      { title: 'Existing', url: officialUrl, description: identity },
      ...[...earlierExcerpts, ...featureExcerpts, ...extraExcerpts].map((description, index) => ({
        title: `Manual ${index + 1}`,
        url: `${officialUrl}${sourcePath}-${index + 1}`,
        description,
      })),
    ];
    const generated = {
      name: 'Existing',
      nameAnchors: [{ sourceId: 's1', excerpt: identity }],
      summary: null,
      summaryAnchors: [],
      categoryCandidates: [],
      tags: [],
      companyCandidate: null,
      alternativeCandidates: [],
      suggestedSlug: 'fixture',
      warnings: [],
      features: ['Pinned filters', 'CSV export', 'Reminder changes'].map((name, index) => ({
        name,
        summary: index === 0 && documentation ? documentation.summary : featureExcerpts[index],
        emoji: 'Unreviewed model marker',
        anchors: [
          {
            sourceId: featureSourceId(index),
            excerpt: featureExcerpts[index],
            productNames: ['Existing'],
            availabilityHold: featureExcerpts[index]?.includes('private beta') ? 'LIMITED_BETA' : null,
          },
          ...(index === 0 && documentation
            ? [
                {
                  sourceId: featureSourceId(featureExcerpts.length),
                  excerpt: documentation.excerpt,
                  productNames: ['Existing'],
                  availabilityHold: null,
                },
              ]
            : []),
        ],
        scopeAnchors: [],
      })),
    };
    const searchPages = [sources.filter((_, index) => index % 2 === 0), sources.filter((_, index) => index % 2 === 1)];
    let searchIndex = 0;
    const completed = await research.executeResearch(jobId, {
      jobRepository: jobs,
      searchClient: { search: async () => ({ ok: true, results: searchPages[searchIndex++ % searchPages.length]! }) },
      llm: { getModel: async () => 'test-only', complete: async () => JSON.stringify(generated) },
    });
    expect({ status: completed.status, errorMessage: completed.errorMessage }).toEqual({
      status: 'completed',
      errorMessage: null,
    });
  }

  async function newJob() {
    const result = await start();
    const job = result.data?.['requestProductFeatureResearch'] as { id: string } | undefined;
    expect(result.errors).toBeUndefined();
    if (!job) throw new Error('Expected a started research job');
    expect(sendJob).toHaveBeenLastCalledWith({ jobId: job.id });
    return job.id;
  }

  async function newCompletedJob(sourcePath?: string) {
    const jobId = await newJob();
    await complete(jobId, sourcePath);
    return jobId;
  }

  it('reuses a failed registration job’s saved evidence once, and starts fresh for a new search', async () => {
    const startRegistration = (requestId: string) =>
      run('mutation($input: RequestProductResearchInput!) { requestProductResearch(input: $input) { id } }', {
        input: { officialUrl, requestId },
      });
    const retryMutation = `mutation($jobId: String!, $input: RetryProductResearchInput!) {
      retryProductResearch(jobId: $jobId, input: $input) { id status }
    }`;
    const jobQuery = `query($id: String!) {
      productResearchJob(id: $id) { canReuseSearch status result { sourceSnapshotHash warnings } }
    }`;
    const original = await startRegistration(randomUUID());
    expect(original.errors).toBeUndefined();
    const { id } = original.data?.['requestProductResearch'] as { id: string };
    const description = 'Existing is an issue tracker with pinned filters.';
    const anchor = { sourceId: 's1', excerpt: description };
    const search = vi.fn(async () => ({
      ok: true as const,
      results: [{ title: 'Existing', url: officialUrl, description }],
    }));
    const synthesize = vi.fn(async () =>
      JSON.stringify({
        name: 'Existing',
        nameAnchors: [anchor],
        summary: 'Issue tracker',
        summaryAnchors: [anchor],
        categoryCandidates: [],
        features: [],
        tags: [],
        companyCandidate: null,
        alternativeCandidates: [],
        suggestedSlug: 'existing',
        warnings: [],
      })
    );
    search.mockRejectedValueOnce(new Error('fixture search failure'));
    synthesize.mockResolvedValueOnce('{invalid');
    const deps = {
      jobRepository: jobs,
      searchClient: { search },
      llm: { getModel: async () => 'fixture-model', complete: synthesize },
    };
    expect(await research.executeResearch(id, deps)).toMatchObject({
      status: 'failed',
      errorCode: 'INVALID_GENERATION',
    });
    const originalJob = await jobs.findById(id);
    const snapshot = originalJob?.searchSnapshot;
    expect(snapshot).toMatchObject({
      sources: [{ id: 's1', url: officialUrl, snippet: description }],
      hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      partialSearchFailure: true,
    });
    expect((await run(jobQuery, { id })).data?.['productResearchJob']).toMatchObject({ canReuseSearch: true });
    expect((await run(jobQuery, { id }, false)).errors).toBeDefined();

    const requestId = randomUUID();
    const variables = { jobId: id, input: { requestId } };
    const previouslyQueued = await jobs.createPendingJob({
      requestKey: `request:${requestId}`,
      officialUrl,
      retryOfJobId: id,
    });
    const [first, replay] = await Promise.all([run(retryMutation, variables), run(retryMutation, variables)]);
    expect(first.errors).toBeUndefined();
    expect(replay.errors).toBeUndefined();
    expect(replay.data).toEqual(first.data);
    const { id: retryId } = first.data?.['retryProductResearch'] as { id: string };
    expect(retryId).toBe(previouslyQueued.id);
    expect((await jobs.findById(retryId))?.searchSnapshot).toBeUndefined();
    const requestConflict = await startRegistration(requestId);
    expect(requestConflict.errors?.[0]?.extensions?.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    await Promise.all([research.executeResearch(retryId, deps), research.executeResearch(retryId, deps)]);
    expect(search).toHaveBeenCalledTimes(5);
    expect(synthesize).toHaveBeenCalledTimes(2);
    expect((await jobs.findById(retryId))?.result).toMatchObject({
      sources: snapshot?.sources,
      sourceSnapshotHash: snapshot?.hash,
      warnings: expect.arrayContaining(['PARTIAL_SEARCH_FAILURE']),
    });
    expect((await jobs.findById(retryId))?.attemptCount).toBe(1);

    const fresh = await startRegistration(randomUUID());
    expect(fresh.errors).toBeUndefined();
    const { id: freshId } = fresh.data?.['requestProductResearch'] as { id: string };
    expect(freshId).not.toBe(retryId);
    expect((await jobs.findById(freshId))?.searchSnapshot).toBeUndefined();
    const failedSearch = vi.fn(async () => ({ ok: false as const, code: 'NOT_CONFIGURED' as const }));
    expect(await research.executeResearch(freshId, { ...deps, searchClient: { search: failedSearch } })).toMatchObject({
      status: 'failed',
      errorCode: 'SEARCH_NOT_CONFIGURED',
    });
    expect(failedSearch).toHaveBeenCalledTimes(1);
    expect((await run(jobQuery, { id: freshId })).data?.['productResearchJob']).toMatchObject({
      canReuseSearch: false,
    });
    const conflict = await run(retryMutation, { ...variables, jobId: freshId });
    expect(conflict.errors?.[0]?.extensions?.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    const fallbackVariables = { jobId: freshId, input: { requestId: randomUUID() } };
    const [fallback, repeatedFallback] = await Promise.all([
      run(retryMutation, fallbackVariables),
      run(retryMutation, fallbackVariables),
    ]);
    expect(fallback.errors).toBeUndefined();
    expect(repeatedFallback.errors).toBeUndefined();
    expect(repeatedFallback.data).toEqual(fallback.data);
    const { id: fallbackId } = fallback.data?.['retryProductResearch'] as { id: string };
    expect(await research.executeResearch(fallbackId, deps)).toMatchObject({ status: 'completed' });
    expect(search).toHaveBeenCalledTimes(10);
  });

  it('lets only the current lease save evidence and preserves it when a worker reclaims the job', async () => {
    const { id } = await jobs.createPendingJob({ requestKey: `request:${randomUUID()}`, officialUrl });
    const leaseUntil = new Date(Date.now() + 60_000);
    const expired = await jobs.claimJob({ jobId: id, leaseToken: 'expired', leaseUntil });
    expect(expired.claimed).toBe(true);
    await sql`update product_research_jobs set lease_until = clock_timestamp() - interval '1 second' where id = ${id}`;
    const snapshot = {
      sources: [
        {
          id: 's1',
          url: officialUrl,
          hostname: 'fixture.example',
          title: 'Existing',
          snippet: 'Pinned filters',
          extraSnippets: [],
          relationToInput: 'INPUT_HOST_MATCH' as const,
        },
      ],
      hash: 'fixture-snapshot',
      partialSearchFailure: false,
    };
    const save = (leaseToken: string) => jobs.saveSearchSnapshot({ jobId: id, leaseToken, snapshot });
    await expect(save('expired')).resolves.toBe(false);
    expect((await jobs.claimJob({ jobId: id, leaseToken: 'new', leaseUntil })).claimed).toBe(true);
    await expect(save('expired')).resolves.toBe(false);
    await expect(save('new')).resolves.toBe(true);
    await expect(save('new')).resolves.toBe(false);
    await sql`update product_research_jobs set lease_until = clock_timestamp() - interval '1 second' where id = ${id}`;
    const recovery = await jobs.claimJob({ jobId: id, leaseToken: 'recovery', leaseUntil });
    expect(recovery).toMatchObject({ claimed: true, job: { id, stage: 'synthesizing', searchSnapshot: snapshot } });
  });

  it('keeps the held proposal visible after adoption and gives legacy callers only eligible proposals', async () => {
    const jobId = await newJob();
    const limited = 'CSV export is available in private beta to invited workspace admins.';
    const released = 'On April 2, 2020, Existing released Pinned filters to all customers.';
    const earlier = [
      'On January 15, 2020, Existing Pinned filters entered private beta for invited administrators.',
      'On February 1, 2020, Existing Pinned filters entered private beta for invited owners.',
      'On February 15, 2020, Existing Pinned filters entered private beta for invited workspace administrators.',
    ];
    const documentation = {
      excerpt: 'Existing Pinned filters lets you keep a filter at the top of a shared issue view.',
      summary: 'Keep a filter at the top of a shared issue view.',
    };
    await complete(jobId, 'manual', [released, limited, excerpts[2]!], earlier, documentation);
    const persisted = (await jobs.findById(jobId))?.result?.features[0];
    expect(persisted?.anchors.map(anchor => anchor.excerpt)).toEqual([released, documentation.excerpt]);
    expect(persisted?.availability?.historicalAnchors?.map(anchor => anchor.excerpt)).toEqual(
      expect.arrayContaining(earlier)
    );
    const legacyQuery = `query($jobId: ID) {
      adminProductFeatureResearch(slug: "product-a", jobId: $jobId) {
        job { result { features { name } } }
      }
    }`;
    const currentQuery = `query($jobId: ID) {
      adminProductFeatureResearch(slug: "product-a", jobId: $jobId) {
        job {
          result {
            features { name anchors { excerpt } availability { stage historicalAnchors { excerpt } } }
            heldFeatures { name availability { stage anchor { excerpt } } }
          }
        }
        latestApplied { changes { after { name summary } } sources { snippet } }
      }
    }`;
    const legacy = await run(legacyQuery, { jobId });
    expect(legacy.errors).toBeUndefined();
    expect(legacy.data).toEqual({
      adminProductFeatureResearch: {
        job: { result: { features: [{ name: 'Pinned filters' }, { name: 'Reminder changes' }] } },
      },
    });
    expect((await apply(jobId, [{ ...add, proposal: 2 }])).errors?.[0]?.extensions?.code).toBe('product/invalid-args');
    expect((await apply(jobId, [update, add])).errors).toBeUndefined();
    const current = await run(currentQuery, { jobId });
    expect(current.errors).toBeUndefined();
    expect(current.data).toEqual({
      adminProductFeatureResearch: {
        job: {
          result: {
            features: [
              {
                name: 'Pinned filters',
                anchors: [released, documentation.excerpt].map(excerpt => ({ excerpt })),
                availability: {
                  stage: 'RELEASED',
                  historicalAnchors: expect.arrayContaining(earlier.map(excerpt => ({ excerpt }))),
                },
              },
              {
                name: 'Reminder changes',
                anchors: [{ excerpt: excerpts[2]! }],
                availability: null,
              },
            ],
            heldFeatures: [
              {
                name: 'CSV export',
                availability: { stage: 'LIMITED_BETA', anchor: { excerpt: limited } },
              },
            ],
          },
        },
        latestApplied: {
          changes: [
            { after: { name: 'Pinned filters', summary: documentation.summary } },
            { after: { name: 'Reminder changes', summary: excerpts[2]! } },
          ],
          sources: [{ snippet: released }, { snippet: excerpts[2]! }, { snippet: documentation.excerpt }],
        },
      },
    });
    const evidence = await assembler.assemble('product-a');
    expect(evidence.evidence.items.flatMap(item => (item.kind === 'research' ? [item.snippet] : []))).toEqual([
      released,
      excerpts[2]!,
      documentation.excerpt,
    ]);
  });

  it('keeps research read-only, then changes exactly the selected features and carries adopted excerpts to evidence', async () => {
    const jobId = await newCompletedJob();
    const draft = (await jobs.findById(jobId))!.result!;
    const legacyDraft = { ...draft, promptVersion: 'research-v4' };
    expect(legacyDraft).not.toHaveProperty('heldFeatures');
    expect(legacyDraft.features[0]).not.toHaveProperty('availability');
    await sql`update product_research_jobs set prompt_version = 'research-v4',
      result_json = ${JSON.stringify(legacyDraft)} where id = ${jobId}`;
    const historical = await run(
      `query($jobId: ID) {
      adminProductFeatureResearch(slug: "product-a", jobId: $jobId) {
        job { result { features { availability { stage } } heldFeatures { name } } }
      }
    }`,
      { jobId }
    );
    expect(historical.errors).toBeUndefined();
    expect(historical.data).toEqual({
      adminProductFeatureResearch: {
        job: { result: { features: Array.from({ length: 3 }, () => ({ availability: null })), heldFeatures: null } },
      },
    });
    const originalExcerpt = 'Original onboarding instructions.';
    draft.sources[0] = { ...draft.sources[0]!, url: `${officialUrl}onboarding`, snippet: originalExcerpt };
    await sql`insert into product_research_jobs (id, request_key, official_url, status, materialized_product_id, result_json)
      values ('original', 'original', ${officialUrl}, 'completed', 'product-a', ${JSON.stringify(draft)})`;

    expect(
      await sql`select id, name, summary, revision from product_features where product_id = 'product-a' order by id`
    ).toEqual([
      { id: 'feature-a', name: 'Search', summary: 'Old search', revision: 3 },
      { id: 'feature-keep', name: 'Reminders', summary: 'Keep unchanged', revision: 1 },
    ]);
    expect(await sql`select id, name, summary, description, content_revision::text from products order by id`).toEqual([
      {
        id: 'product-a',
        name: 'Existing',
        summary: 'Published summary',
        description: 'Published body',
        content_revision: '9',
      },
      { id: 'product-b', name: 'Other', summary: '', description: null, content_revision: '2' },
    ]);
    expect(await sql`select kind from product_content_sync_intents`).toEqual([]);

    const [left, right] = await Promise.all([apply(jobId), apply(jobId, [add, update])]);
    expect(left.errors).toBeUndefined();
    expect(right.data).toEqual(left.data);
    expect(left.data).toMatchObject({
      applyProductFeatureResearch: {
        revision: '10',
        changes: [
          {
            featureId: 'feature-a',
            before: { name: 'Search', summary: 'Old search' },
            after: { name: 'Pinned filters', summary: excerpts[0] },
          },
          { before: null, after: { name: 'CSV export', summary: excerpts[1] } },
        ],
      },
    });
    expect(
      await sql`select name, summary, description, content_revision::text from products where id = 'product-a'`
    ).toEqual([
      {
        name: 'Existing',
        summary: 'Published summary',
        description: 'Published body',
        content_revision: '10',
      },
    ]);
    expect(await sql`select id, emoji, revision from product_features where id = 'feature-a'`).toEqual([
      { id: 'feature-a', emoji: '🔎', revision: 4 },
    ]);
    expect(
      await sql`select product_screenshot_id from product_feature_screenshot_refs where feature_id = 'feature-a'`
    ).toEqual([{ product_screenshot_id: 'screen-a' }]);
    expect(
      await sql`select name, summary, emoji, revision from product_features where product_id = 'product-a' order by name`
    ).toEqual([
      { name: 'CSV export', summary: excerpts[1], emoji: '✨', revision: 0 },
      { name: 'Pinned filters', summary: excerpts[0], emoji: '🔎', revision: 4 },
      { name: 'Reminders', summary: 'Keep unchanged', emoji: '📅', revision: 1 },
    ]);
    expect(await sql`select kind from product_content_sync_intents order by kind`).toEqual([
      { kind: 'search' },
      { kind: 'translation' },
    ]);
    expect((await run(workspaceQuery, { slug: 'product-a' })).data).toMatchObject({
      adminProductFeatureResearch: {
        canApply: false,
        latestApplied: {
          jobId,
          sources: [
            { url: `${officialUrl}manual-1`, snippet: excerpts[0] },
            { url: `${officialUrl}manual-2`, snippet: excerpts[1] },
          ],
        },
      },
    });
    const evidence = await assembler.assemble('product-a');
    expect(evidence.evidence.items.flatMap(item => (item.kind === 'research' ? [item.snippet] : []))).toEqual(
      excerpts.slice(0, 2)
    );
    expect((await apply(jobId, [add])).errors?.[0]?.extensions?.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    const second = await newCompletedJob('second');
    expect(
      (await apply(second, [{ proposal: 2, featureId: 'feature-keep' }], { expectedRevision: '10' })).errors
    ).toBeUndefined();
    await newCompletedJob('unapplied');
    const prepared = await assembler.prepare('product-a');
    const options = prepared.find(group => group.kind === 'research')!.options;
    expect(options).toMatchObject([
      { evidence: { url: `${officialUrl}second-3`, snippet: excerpts[2] }, includedByDefault: true },
    ]);
    const selected = await assembler.assemble('product-a', { version: 1, ids: [options[0]!.id] });
    expect(selected.evidence.items.filter(item => item.kind === 'research')).toMatchObject([
      { url: `${officialUrl}second-3`, snippet: excerpts[2] },
    ]);
    expect(
      (await run('query { productResearchJob(id: "original") { result { sources { url snippet } } } }', {})).data
    ).toMatchObject({
      productResearchJob: {
        result: {
          sources: [
            { url: `${officialUrl}onboarding`, snippet: originalExcerpt },
            { url: `${officialUrl}manual-1`, snippet: excerpts[0] },
            { url: `${officialUrl}manual-2` },
            { url: `${officialUrl}manual-3` },
          ],
        },
      },
    });
  });

  it('reads the newest adopted excerpts for the selected active feature of the selected product', async () => {
    const first = await newCompletedJob('first');
    expect((await apply(first)).errors).toBeUndefined();
    const second = await newCompletedJob('second');
    expect((await apply(second, [update], { expectedRevision: '10' })).errors).toBeUndefined();
    const otherFeature = await newCompletedJob('other-feature');
    expect(
      (await apply(otherFeature, [{ proposal: 2, featureId: 'feature-keep' }], { expectedRevision: '11' })).errors
    ).toBeUndefined();
    const jobId = await newCompletedJob('not-adopted');

    const query = `query($slug: String!, $jobId: ID!, $featureId: ID!) {
      adminProductFeatureAdoptedEvidence(slug: $slug, jobId: $jobId, featureId: $featureId) {
        anchors { excerpt }
        sources { url snippet }
      }
    }`;
    const variables = { slug: 'product-a', jobId, featureId: 'feature-a' };
    const selected = await run(query, variables);
    expect(selected.errors).toBeUndefined();
    expect(selected.data).toEqual({
      adminProductFeatureAdoptedEvidence: {
        anchors: [{ excerpt: excerpts[0] }],
        sources: [{ url: `${officialUrl}second-1`, snippet: excerpts[0] }],
      },
    });
    expect((await run(query, { ...variables, jobId: second })).data).toEqual({
      adminProductFeatureAdoptedEvidence: {
        anchors: [{ excerpt: excerpts[0] }],
        sources: [{ url: `${officialUrl}first-1`, snippet: excerpts[0] }],
      },
    });
    const otherProduct = await run(query, { ...variables, slug: 'product-b' });
    expect(otherProduct.errors).toBeUndefined();
    expect(otherProduct.data).toEqual({ adminProductFeatureAdoptedEvidence: null });
    await sql`update products set content_revision = 20 where id = 'product-b'`;
    const foreignResearch = await start(randomUUID(), 'product-b');
    expect(foreignResearch.errors).toBeUndefined();
    const foreignJob = foreignResearch.data?.['requestProductFeatureResearch'] as { id: string };
    const mismatchedJob = await run(query, { ...variables, jobId: foreignJob.id });
    expect(mismatchedJob.errors).toBeUndefined();
    expect(mismatchedJob.data).toEqual({ adminProductFeatureAdoptedEvidence: null });
    const unadopted = await run(query, { ...variables, jobId: first });
    expect(unadopted.errors).toBeUndefined();
    expect(unadopted.data).toEqual({ adminProductFeatureAdoptedEvidence: null });
    expect((await run(query, variables, false)).errors).toHaveLength(1);
  });

  it('scopes job requests, reads and writes to the chosen service and administrator role', async () => {
    const requestId = randomUUID();
    expect((await start(requestId, 'product-a', false)).errors).toHaveLength(1);
    expect(sendJob).not.toHaveBeenCalled();
    const [first, replay] = await Promise.all([start(requestId), start(requestId)]);
    expect(first.errors).toBeUndefined();
    expect(replay.data).toEqual(first.data);
    const { id } = first.data!['requestProductFeatureResearch'] as { id: string };
    expect((await start(requestId, 'product-b')).errors?.[0]?.extensions?.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
    expect((await apply(id)).errors?.[0]?.extensions?.code).toBe('product/invalid-args');
    await complete(id);
    expect((await run(workspaceQuery, { slug: 'product-a' }, false)).errors).toHaveLength(1);
    expect((await run(workspaceQuery, { slug: 'product-b', jobId: id })).data).toMatchObject({
      adminProductFeatureResearch: { job: null, canApply: false },
    });
    expect((await apply(id, [update], { admin: false })).errors).toHaveLength(1);
    expect((await apply(id, [update], { productId: 'product-b' })).errors?.[0]?.extensions?.code).toBe(
      'product/invalid-args'
    );
    expect((await apply(id, [add, { proposal: 0, featureId: 'feature-other' }])).errors?.[0]?.extensions?.code).toBe(
      'product/invalid-args'
    );
    await expect(
      sql`update product_research_jobs set materialized_product_id = 'product-b' where id = ${id}`
    ).rejects.toMatchObject({ code: '23514' });
    await expect(sql`insert into product_research_jobs (id, request_key, official_url, retry_of_job_id)
      values ('legacy-retry', 'request:legacy', ${officialUrl}, ${id})`).rejects.toMatchObject({
      code: '23514',
      constraint_name: 'product_research_refresh_retry_parent_check',
    });
    expect(await sql`select name from product_features order by id`).toEqual([
      { name: 'Search' },
      { name: 'Reminders' },
      { name: 'Other feature' },
    ]);
  });

  it('rejects stale original revisions and rolls back features, evidence and intents if registration fails', async () => {
    const oldJob = await newJob();
    await featureRepository.updateById('feature-keep', feature => {
      feature.update({ summary: 'Someone edited the feature while the worker was waiting.' });
      return feature;
    });
    await complete(oldJob);
    expect((await apply(oldJob)).errors?.[0]?.extensions?.code).toBe('product/feature-research-changed');
    expect((await apply(oldJob, [update, add], { expectedRevision: '10' })).errors?.[0]?.extensions?.code).toBe(
      'product/feature-research-changed'
    );

    const freshJobId = await newCompletedJob();
    const existingIntents = await sql`select id, status from product_content_sync_intents order by id`;
    const existingJobs = await sql`select id, status from translation_jobs order by id`;
    let registered = false;
    Container.set(ProductContentSyncRegistrarToken, {
      register: async (...args: Parameters<typeof registerProductContentSync>) => {
        await registerProductContentSync(...args);
        registered = true;
        throw new Error('rollback fixture');
      },
    });
    expect((await apply(freshJobId, [update, add], { expectedRevision: '10' })).errors?.[0]?.extensions?.code).toBe(
      'INTERNAL_SERVER_ERROR'
    );
    expect(registered).toBe(true);
    expect(await sql`select name from product_features where product_id = 'product-a' order by id`).toEqual([
      { name: 'Search' },
      { name: 'Reminders' },
    ]);
    expect(await sql`select id from product_research_jobs where refresh_changes is not null`).toEqual([]);
    expect(await sql`select id, status from product_content_sync_intents order by id`).toEqual(existingIntents);
    expect(await sql`select id, status from translation_jobs order by id`).toEqual(existingJobs);
    expect(await sql`select content_revision::text from products where id = 'product-a'`).toEqual([
      { content_revision: '10' },
    ]);
    Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });
    expect((await apply(freshJobId, [update, add], { expectedRevision: '10' })).data).toMatchObject({
      applyProductFeatureResearch: { revision: '11' },
    });
  });
});
