import {
  computeSourceHash,
  magazineTranslationIds,
  productTranslationFields,
  type TranslationSourceSnapshot,
  translationJobListArgs,
  TranslationRepositoryToken,
  TranslationSourceStoreToken,
  type TranslationRepository,
  type TranslationSourceStore,
  type TranslationEntityType,
  type TranslationJobEntity,
} from '@darun/translation-domain';
import { TranslationJobService } from '@darun/translation-service';
import { AuthRole, decodeTimestampCursor, encodeTimestampCursor } from '@darun/utils-apollo-server';
import { Arg, Authorized, Int, Query, Resolver } from 'type-graphql';
import { Inject, Service } from 'typedi';
import { TranslationFreshness } from './graphs/TranslationFreshness';
import { TranslationJob } from './graphs/TranslationJob';
import { TranslationJobPage } from './graphs/TranslationJobPage';

const translationKey = (source: { entityType: string; entityId: string; field: string }) =>
  JSON.stringify([source.entityType, source.entityId, source.field]);

function toGraphJob(job: TranslationJobEntity): TranslationJob {
  return {
    id: job.id,
    entityType: job.entityType,
    entityId: job.entityId,
    fields: job.fields ?? (job.entityType === 'Product' ? ['name', 'summary', 'description', 'features'] : []),
    locale: job.locale,
    status: job.status,
    dispatchStatus: job.dispatchStatus,
    runNotBefore: job.runNotBefore,
    nextDispatchAt: job.nextDispatchAt,
    retryOfJobId: job.retryOfJobId ?? undefined,
    model: job.model ?? undefined,
    message: job.message ?? undefined,
    error: job.error ?? undefined,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

@Resolver()
@Service()
export class TranslationQueryResolver {
  constructor(
    private readonly translationJobService: TranslationJobService,
    @Inject(TranslationRepositoryToken)
    private readonly translations: TranslationRepository,
    @Inject(TranslationSourceStoreToken)
    private readonly sources: TranslationSourceStore
  ) {}

  @Authorized([AuthRole.Admin])
  @Query(() => [TranslationFreshness], {
    description:
      '관리자만 조회할 수 있다. 요청한 Product/Magazine/ProductFeature 필드의 현재 서버 원문과 저장된 영어 provenance를 비교하며 번역 작업을 생성하지 않는다.',
  })
  async translationFreshness(
    @Arg('entityType') entityType: string,
    @Arg('entityId') entityId: string,
    @Arg('fields', () => [String]) fields: string[]
  ): Promise<TranslationFreshness[]> {
    if (entityType !== 'Product' && entityType !== 'ProductFeature' && entityType !== 'Magazine')
      throw new Error('지원하지 않는 번역 entityType입니다.');
    const snapshot = await this.sources.read({
      entityType: entityType as TranslationEntityType,
      entityId,
      fields,
    });
    return this.compareFreshness(snapshot.values);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => [TranslationFreshness], {
    name: 'magazineTranslationFreshness',
    description: '관리자 목록에 표시되는 최대 50개 매거진의 필드별 번역 상태. 삭제된 매거진의 행은 반환하지 않는다.',
  })
  async magazineTranslationFreshness(
    @Arg('entityIds', () => [String]) entityIds: string[]
  ): Promise<TranslationFreshness[]> {
    const ids = magazineTranslationIds(entityIds);
    if (!ids.length) return [];
    return this.compareFreshness(await this.sources.readMagazineSources(ids));
  }

  private async compareFreshness(values: TranslationSourceSnapshot['values']): Promise<TranslationFreshness[]> {
    const groups = new Map<string, Array<{ entityId: string; field: string }>>();
    for (const source of values) {
      if (!source.value.trim() && source.field !== 'name' && source.field !== 'title') continue;
      const entities = groups.get(source.entityType) ?? [];
      entities.push({ entityId: source.entityId, field: source.field });
      groups.set(source.entityType, entities);
    }
    const batches = await Promise.all(
      [...groups].map(([entityType, entities]) => this.translations.findMany({ entityType, locale: 'en', entities }))
    );
    const byKey = new Map(batches.flat().map(row => [translationKey(row), row]));
    const rows = values.map(source => {
      if (!source.value.trim() && source.field !== 'name' && source.field !== 'title')
        return {
          entityType: source.entityType,
          entityId: source.entityId,
          field: source.field,
          status: 'current',
        };
      const row = byKey.get(translationKey(source));
      return {
        entityType: source.entityType,
        entityId: source.entityId,
        field: source.field,
        status: !row
          ? 'missing'
          : row.sourceHash === computeSourceHash(source.value, source.field)
            ? 'current'
            : 'stale',
      };
    });
    const corrected = await this.findCorrected(values.filter((_, index) => rows[index]?.status !== 'current'));
    return rows.map(row => (corrected.has(translationKey(row)) ? { ...row, status: 'current' } : row));
  }

  /** Product fields with an editor's correction written for the current source, whether or not the product is public. */
  private async findCorrected(sources: TranslationSourceSnapshot['values']): Promise<Set<string>> {
    const correctable = sources.filter(
      source => source.entityType === 'Product' && productTranslationFields.some(field => field === source.field)
    );
    if (!correctable.length) return new Set();
    const corrections = await this.translations.findProductOverrides(
      correctable.map(({ entityId, field }) => ({ entityId, field })),
      { includeHidden: true }
    );
    const hashes = new Map(corrections.map(row => [translationKey({ ...row, entityType: 'Product' }), row.sourceHash]));
    return new Set(
      correctable
        .filter(source => hashes.get(translationKey(source)) === computeSourceHash(source.value, source.field))
        .map(translationKey)
    );
  }

  @Authorized([AuthRole.Admin])
  @Query(() => TranslationJob, { nullable: true })
  async translationJob(@Arg('id') id: string): Promise<TranslationJob | null> {
    const job = await this.translationJobService.getJob(id);
    return job ? toGraphJob(job) : null;
  }

  @Authorized([AuthRole.Admin])
  @Query(() => [TranslationJob])
  async translationJobs(
    @Arg('status', () => String, { nullable: true }) status?: string,
    @Arg('limit', () => Int, { nullable: true }) limit?: number,
    @Arg('offset', () => Int, { nullable: true }) offset?: number
  ): Promise<TranslationJob[]> {
    const jobs = await this.translationJobService.getJobs(translationJobListArgs({ status, limit, offset }));

    return jobs.map(toGraphJob);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => TranslationJobPage, { name: 'translationJobPage' })
  async translationJobPage(
    @Arg('status', () => String, { nullable: true }) status?: string,
    @Arg('first', () => Int, { nullable: true }) first?: number,
    @Arg('after', () => String, { nullable: true }) after?: string
  ): Promise<TranslationJobPage> {
    const { status: filter, limit } = translationJobListArgs({
      status,
      limit: first,
    });
    const scope = 'translationJobPage:' + (filter ?? 'all');
    const position = after == null ? undefined : decodeTimestampCursor(scope, after);
    const { jobs, next } = await this.translationJobService.getJobPage({
      status: filter,
      limit,
      after: position,
    });
    return {
      jobs: jobs.map(toGraphJob),
      nextCursor: next && encodeTimestampCursor(scope, next),
    };
  }
}
