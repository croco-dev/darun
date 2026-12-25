import { databaseReadFailed, Drizzle, DrizzleToken } from '@darun/provider-database';
import {
  type TranslationJobEntity,
  type TranslationJobRepository,
  TranslationJobRepositoryToken,
  type TranslationJobStatus,
  type TranslationEntityType,
  TRANSLATION_FIELDS,
  translationFields,
  translationJobListArgs,
} from '@darun/translation-domain';
import { JOB_DISPATCH_RESERVATION_MS, JOB_MAX_ATTEMPTS, jobDispatchStatus, jobRetryDelay } from '@darun/utils-llm';
import { and, asc, desc, eq, getTableColumns, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { translationJobs, type TranslationJobRow } from '../entities/TranslationJobSchema';

type TranslationJobStatusOptions = {
  message?: string | null;
  error?: string | null;
  sourceHash?: string | null;
  model?: string | null;
  promptVersion?: string | null;
};

type JobDbTx = Parameters<Parameters<Drizzle['transaction']>[0]>[0];

@Service(TranslationJobRepositoryToken)
export class PostgresqlTranslationJobRepository implements TranslationJobRepository {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  /** Lease scheduling compares against the database clock, not the worker clock. */
  private async dbNow(tx: JobDbTx): Promise<Date> {
    const rows = (await tx.execute(sql`select clock_timestamp() as "now"`)) as { now: Date | string }[];
    const raw = rows[0]?.now;
    return raw instanceof Date ? raw : new Date(raw!);
  }

  async createJob(job: {
    entityType: string;
    entityId: string;
    locale?: string;
    fields: string[];
    retryOfJobId?: string;
    idempotencyKey?: string;
    status?: 'pending';
    message?: string;
    sourceHash?: string | null;
    model?: string | null;
    promptVersion?: string | null;
  }): Promise<TranslationJobEntity> {
    if (
      !['Product', 'Magazine', 'ProductFeature'].includes(job.entityType) ||
      !Array.isArray(job.fields) ||
      (job.status && job.status !== 'pending')
    ) {
      throw new Error('New translation jobs require an explicit entity and fields in pending state');
    }
    const fields = translationFields({
      entityType: job.entityType as 'Product' | 'Magazine' | 'ProductFeature',
      entityId: job.entityId,
      fields: job.fields,
    });
    const rows = await this.db
      .insert(translationJobs)
      .values({
        entityType: job.entityType,
        entityId: job.entityId,
        locale: job.locale ?? 'en',
        fields,
        retryOfJobId: job.retryOfJobId,
        idempotencyKey: job.idempotencyKey,
        status: job.status ?? 'pending',
        message: job.message ?? '번역 작업이 대기 중입니다.',
        sourceHash: job.sourceHash ?? null,
        model: job.model ?? null,
        promptVersion: job.promptVersion ?? null,
      })
      .returning();

    const row = rows[0];
    if (!row) {
      throw new Error('TranslationJob creation failed');
    }

    return this.toEntity(row);
  }

  static async findOrCreateRetryJob(
    tx: JobDbTx,
    previousJobId: string,
    findLinkedRetryId?: (previous: Pick<TranslationJobRow, 'entityType' | 'entityId'>) => Promise<string | undefined>
  ): Promise<TranslationJobEntity> {
    // Both retry entry points lock the original job before looking for its successor.
    // When an intent is involved, the caller already holds the Product lock.
    const [previous] = await tx
      .select()
      .from(translationJobs)
      .where(eq(translationJobs.id, previousJobId))
      .for('update');
    if (!previous || (previous.status !== 'failed' && previous.status !== 'superseded')) {
      throw new Error('CONTENT_SYNC_RETRY_IDENTITY_INVALID');
    }

    const repository = new PostgresqlTranslationJobRepository(tx);
    const idempotencyKey = `translation-retry:${previous.id}`;
    const successors = await tx
      .select()
      .from(translationJobs)
      .where(
        and(
          eq(translationJobs.entityType, previous.entityType),
          eq(translationJobs.entityId, previous.entityId),
          eq(translationJobs.locale, previous.locale),
          eq(translationJobs.retryOfJobId, previous.id)
        )
      )
      .orderBy(asc(translationJobs.createdAt), asc(translationJobs.id));
    const canonical = successors.find(job => job.idempotencyKey === idempotencyKey);
    if (canonical) return repository.toEntity(canonical);
    const [first] = successors;
    if (first) {
      // A legacy duplicate can sort before the successor the Product intent actually used.
      const linkedId = successors.length > 1 ? await findLinkedRetryId?.(previous) : undefined;
      const existing = successors.find(job => job.id === linkedId) ?? first;
      // Keep legacy selection stable as the intent advances to later retries.
      const [adopted] = await tx
        .update(translationJobs)
        .set({ idempotencyKey })
        .where(eq(translationJobs.id, existing.id))
        .returning();
      if (!adopted) throw new Error('CONTENT_SYNC_RETRY_IDENTITY_INVALID');
      return repository.toEntity(adopted);
    }

    return repository.createJob({
      entityType: previous.entityType,
      entityId: previous.entityId,
      locale: previous.locale,
      fields: translationFields({
        entityType: previous.entityType as TranslationEntityType,
        entityId: previous.entityId,
        fields: previous.fields,
      }),
      retryOfJobId: previous.id,
      idempotencyKey,
    });
  }

  private toEntity(row: {
    id: string;
    entityType: string;
    entityId: string;
    locale: string;
    fields: string[] | null;
    status: string;
    message: string | null;
    error: string | null;
    sourceHash: string | null;
    model: string | null;
    promptVersion: string | null;
    leaseToken: string | null;
    leaseUntil: Date | null;
    attemptCount: number;
    runNotBefore: Date;
    nextDispatchAt: Date;
    retryOfJobId: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): TranslationJobEntity {
    return {
      id: row.id,
      entityType: row.entityType,
      entityId: row.entityId,
      locale: row.locale,
      fields: row.fields,
      status: row.status as TranslationJobStatus,
      message: row.message,
      error: row.error,
      sourceHash: row.sourceHash,
      model: row.model,
      promptVersion: row.promptVersion,
      leaseToken: row.leaseToken,
      leaseUntil: row.leaseUntil,
      attemptCount: row.attemptCount,
      runNotBefore: row.runNotBefore,
      nextDispatchAt: row.nextDispatchAt,
      retryOfJobId: row.retryOfJobId,
      dispatchStatus: jobDispatchStatus(row),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async findJobById(id: string): Promise<TranslationJobEntity | null> {
    try {
      const rows = await this.db.select().from(translationJobs).where(eq(translationJobs.id, id)).limit(1);
      const row = rows[0];
      if (!row) {
        return null;
      }

      return this.toEntity(row);
    } catch (error) {
      throw databaseReadFailed(error);
    }
  }

  async claimJobLease(input: {
    jobId: string;
    leaseToken: string;
    leaseUntil: Date;
  }): Promise<TranslationJobEntity | null> {
    return this.db.transaction(async tx => {
      const [row] = await tx.select().from(translationJobs).where(eq(translationJobs.id, input.jobId)).for('update');
      const now = await this.dbNow(tx);
      if (
        !row ||
        (row.status !== 'pending' && row.status !== 'in_progress') ||
        (row.status === 'pending' && row.runNotBefore > now) ||
        (row.status === 'in_progress' && row.leaseUntil && row.leaseUntil > now)
      )
        return null;
      if (row.attemptCount >= JOB_MAX_ATTEMPTS) {
        await tx
          .update(translationJobs)
          .set({
            status: 'failed',
            error: 'RETRY_EXHAUSTED',
            message: '번역에 실패했습니다.',
            leaseToken: null,
            leaseUntil: null,
            updatedAt: now,
          })
          .where(eq(translationJobs.id, row.id));
        return null;
      }
      const [claimed] = await tx
        .update(translationJobs)
        .set({
          status: 'in_progress',
          message: 'LLM으로 영문 번역을 생성하고 있습니다...',
          leaseToken: input.leaseToken,
          leaseUntil: input.leaseUntil,
          attemptCount: row.attemptCount + 1,
          updatedAt: now,
        })
        .where(eq(translationJobs.id, row.id))
        .returning();
      return claimed ? this.toEntity(claimed) : null;
    });
  }

  async completeJobLease(
    jobId: string,
    leaseToken: string,
    nextStatus: 'failed',
    options?: TranslationJobStatusOptions
  ): Promise<TranslationJobEntity | null> {
    if (nextStatus !== 'failed') throw new Error('Translation completion requires the atomic source store');
    const updateValues: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: new Date(),
    };
    if (options?.message !== undefined) {
      updateValues.message = options.message;
    }
    if (options?.error !== undefined) {
      updateValues.error = options.error;
    }
    if (options?.sourceHash !== undefined) {
      updateValues.sourceHash = options.sourceHash;
    }
    if (options?.model !== undefined) {
      updateValues.model = options.model;
    }
    if (options?.promptVersion !== undefined) {
      updateValues.promptVersion = options.promptVersion;
    }
    // 상태 가드 완성: lease 소유권과 함께 in_progress에서만 확정한다.
    // 이미 superseded/completed/failed로 끝난 행은 늦은 completed로 덮어쓰지 않는다.
    const rows = await this.db
      .update(translationJobs)
      .set(updateValues)
      .where(
        and(
          eq(translationJobs.id, jobId),
          eq(translationJobs.leaseToken, leaseToken),
          eq(translationJobs.status, 'in_progress'),
          gt(translationJobs.leaseUntil, new Date())
        )
      )
      .returning();
    const row = rows[0];
    return row ? this.toEntity(row) : null;
  }

  async findOrCreateActiveJob(input: {
    entityType: TranslationEntityType;
    entityId: string;
    locale?: string;
    fields: string[];
  }): Promise<TranslationJobEntity> {
    const fields = translationFields(input);
    const locale = input.locale ?? 'en';
    const lockKey = JSON.stringify([
      'manual-translation',
      input.entityType,
      input.entityId,
      locale,
      [...fields].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    ]);
    const fieldSet = sql`ARRAY[${sql.join(
      fields.map(field => sql`${field}`),
      sql`, `
    )}]::text[]`;
    return await this.db.transaction(async tx => {
      // Lock an absent scope too. This transaction never acquires a Product source lock.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
      const [active] = await tx
        .select()
        .from(translationJobs)
        .where(
          and(
            eq(translationJobs.entityType, input.entityType),
            eq(translationJobs.entityId, input.entityId),
            eq(translationJobs.locale, locale),
            inArray(translationJobs.status, ['pending', 'in_progress']),
            or(
              and(sql`${translationJobs.fields} @> ${fieldSet}`, sql`${translationJobs.fields} <@ ${fieldSet}`),
              input.entityType === 'Product' && fields.length === TRANSLATION_FIELDS.Product.length
                ? isNull(translationJobs.fields)
                : undefined
            )
          )
        )
        .orderBy(desc(translationJobs.createdAt), desc(translationJobs.id))
        .limit(1)
        .for('update');
      if (active) return this.toEntity(active);
      return new PostgresqlTranslationJobRepository(tx).createJob({
        ...input,
        locale,
        fields,
        message: '번역 작업이 대기열에 등록되었습니다.',
      });
    });
  }

  async retryJobLease(jobId: string, leaseToken: string, error: string): Promise<TranslationJobEntity | null> {
    return this.db.transaction(async tx => {
      const [row] = await tx
        .select()
        .from(translationJobs)
        .where(
          and(
            eq(translationJobs.id, jobId),
            eq(translationJobs.leaseToken, leaseToken),
            eq(translationJobs.status, 'in_progress')
          )
        )
        .for('update');
      const now = await this.dbNow(tx);
      if (!row || !row.leaseUntil || row.leaseUntil <= now) return null;
      const exhausted = row.attemptCount >= JOB_MAX_ATTEMPTS;
      const retryAt = new Date(now.getTime() + jobRetryDelay(row.attemptCount));
      const [updated] = await tx
        .update(translationJobs)
        .set({
          status: exhausted ? 'failed' : 'pending',
          error,
          message: exhausted ? '번역에 실패했습니다.' : '번역 작업을 재시도합니다.',
          leaseToken: null,
          leaseUntil: null,
          runNotBefore: retryAt,
          nextDispatchAt: retryAt,
          updatedAt: now,
        })
        .where(eq(translationJobs.id, row.id))
        .returning();
      return updated ? this.toEntity(updated) : null;
    });
  }

  async findRecoverableJobs(input: { now: Date; limit?: number }): Promise<TranslationJobEntity[]> {
    return this.db.transaction(async tx => {
      const now = await this.dbNow(tx);
      const rows = await tx
        .select()
        .from(translationJobs)
        .where(
          and(
            lte(translationJobs.nextDispatchAt, now),
            or(
              and(eq(translationJobs.status, 'pending'), lte(translationJobs.runNotBefore, now)),
              and(
                eq(translationJobs.status, 'in_progress'),
                or(isNull(translationJobs.leaseUntil), lte(translationJobs.leaseUntil, now))
              )
            )
          )
        )
        .orderBy(asc(translationJobs.updatedAt), asc(translationJobs.id))
        .limit(Math.min(Math.max(input.limit ?? 25, 1), 25))
        .for('update', { skipLocked: true });
      const reserved: TranslationJobEntity[] = [];
      for (const row of rows) {
        if (row.attemptCount >= JOB_MAX_ATTEMPTS) {
          await tx
            .update(translationJobs)
            .set({
              status: 'failed',
              error: 'RETRY_EXHAUSTED',
              message: '번역에 실패했습니다.',
              leaseToken: null,
              leaseUntil: null,
              updatedAt: now,
            })
            .where(eq(translationJobs.id, row.id));
          continue;
        }
        const [next] = await tx
          .update(translationJobs)
          .set({ nextDispatchAt: new Date(now.getTime() + JOB_DISPATCH_RESERVATION_MS) })
          .where(eq(translationJobs.id, row.id))
          .returning();
        if (next) reserved.push(this.toEntity(next));
      }
      return reserved;
    });
  }

  async findJobs(options?: {
    status?: TranslationJobStatus;
    limit?: number;
    offset?: number;
  }): Promise<TranslationJobEntity[]> {
    const { status, limit, offset } = translationJobListArgs(options);
    try {
      let query = this.db.select().from(translationJobs);
      if (status) {
        query = query.where(eq(translationJobs.status, status)) as typeof query;
      }

      const rows = await query
        .orderBy(desc(translationJobs.createdAt), desc(translationJobs.id))
        .limit(limit)
        .offset(offset);

      return rows.map(row => this.toEntity(row));
    } catch (error) {
      throw databaseReadFailed(error);
    }
  }

  async findJobPage({ status, limit, after }: Parameters<TranslationJobRepository['findJobPage']>[0]) {
    try {
      const rows = await this.db
        .select({
          ...getTableColumns(translationJobs),
          cursorCreatedAt: sql<string>`to_char(${translationJobs.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`,
        })
        .from(translationJobs)
        .where(
          and(
            status ? eq(translationJobs.status, status) : undefined,
            after
              ? sql`(${translationJobs.createdAt}, ${translationJobs.id}) < (${after.createdAt}::timestamp, ${after.id})`
              : undefined
          )
        )
        .orderBy(desc(translationJobs.createdAt), desc(translationJobs.id))
        .limit(limit + 1);
      const last = rows.length > limit ? rows[limit - 1] : undefined;
      return {
        jobs: rows.slice(0, limit).map(row => this.toEntity(row)),
        next: last && { createdAt: last.cursorCreatedAt, id: last.id },
      };
    } catch (error) {
      throw databaseReadFailed(error);
    }
  }
}
