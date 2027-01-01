import {
  normalizeProductDescriptionEvidenceSelection,
  productIdempotencyKeyConflict,
  productInvalidArgs,
  projectProductDescriptionEvidence,
  type ProductDescriptionJobEntity,
  type ProductDescriptionJobSummary,
  type ProductDescriptionJobRepository,
  ProductDescriptionJobRepositoryToken,
  type ProductDescriptionJobStatus,
  type UpdateProductDescriptionJobOptions,
} from '@darun/products-domain';
import { databaseReadFailed, Drizzle, DrizzleToken } from '@darun/provider-database';
import {
  JOB_COMMIT_MARGIN_MS,
  JOB_DISPATCH_RESERVATION_MS,
  JOB_MAX_ATTEMPTS,
  jobDispatchStatus,
  jobRetryDelay,
} from '@darun/utils-llm';
import DataLoader from 'dataloader';
import { and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { type ProductDescriptionJobRow, productDescriptionJobs } from '../entities/ProductDescriptionJobSchema';
import { readProductDescriptionEvidenceSources } from './PostgresqlProductDescriptionEvidenceAssembler';
import { lockProductSource } from './productSourceMutex';

const descriptionJobSummaryColumns = {
  id: productDescriptionJobs.id,
  productId: productDescriptionJobs.productId,
  status: productDescriptionJobs.status,
  message: productDescriptionJobs.message,
  error: productDescriptionJobs.error,
  evidenceHash: productDescriptionJobs.evidenceHash,
  evidenceHashVersion: productDescriptionJobs.evidenceHashVersion,
  baseDescriptionHash: productDescriptionJobs.baseDescriptionHash,
  writerModel: productDescriptionJobs.writerModel,
  reviewerModel: productDescriptionJobs.reviewerModel,
  writerPromptVersion: productDescriptionJobs.writerPromptVersion,
  reviewerPromptVersion: productDescriptionJobs.reviewerPromptVersion,
  rendererVersion: productDescriptionJobs.rendererVersion,
  leaseToken: productDescriptionJobs.leaseToken,
  leaseUntil: productDescriptionJobs.leaseUntil,
  attemptCount: productDescriptionJobs.attemptCount,
  runNotBefore: productDescriptionJobs.runNotBefore,
  nextDispatchAt: productDescriptionJobs.nextDispatchAt,
  retryOfJobId: productDescriptionJobs.retryOfJobId,
  appliedAt: productDescriptionJobs.appliedAt,
  createdAt: productDescriptionJobs.createdAt,
  updatedAt: productDescriptionJobs.updatedAt,
};

type JobDbTx = Parameters<Parameters<Drizzle['transaction']>[0]>[0];

// Keep explicit jobs out of the states that old workers claim or old APIs can retry.
const selectionJobStatus = {
  pending: 'evidence_pending',
  in_progress: 'evidence_in_progress',
  failed: 'evidence_failed',
} as const;

function readJobStatus(status: string): ProductDescriptionJobStatus {
  if (status === selectionJobStatus.pending) return 'pending';
  if (status === selectionJobStatus.in_progress) return 'in_progress';
  if (status === selectionJobStatus.failed) return 'failed';
  return status as ProductDescriptionJobStatus;
}

function selectedJobStatus(status: ProductDescriptionJobStatus): string | undefined {
  if (status === 'pending' || status === 'in_progress' || status === 'failed') return selectionJobStatus[status];
  return undefined;
}

function writeJobStatus(status: ProductDescriptionJobStatus, hasSelection: boolean): string {
  return (hasSelection ? selectedJobStatus(status) : undefined) ?? status;
}

function filterJobStatus(status: ProductDescriptionJobStatus) {
  const selected = selectedJobStatus(status);
  return selected
    ? inArray(productDescriptionJobs.status, [status, selected])
    : eq(productDescriptionJobs.status, status);
}

@Service(ProductDescriptionJobRepositoryToken)
export class PostgresqlProductDescriptionJobRepository implements ProductDescriptionJobRepository {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  private readonly candidateHtmlLoader = new DataLoader<string, string | null>(
    async ids => {
      try {
        const rows = await this.db
          .select({ id: productDescriptionJobs.id, candidateHtml: productDescriptionJobs.candidateHtml })
          .from(productDescriptionJobs)
          .where(inArray(productDescriptionJobs.id, [...ids]));
        const byId = new Map(rows.map(row => [row.id, row.candidateHtml]));
        return ids.map(id => byId.get(id) ?? null);
      } catch (error) {
        throw databaseReadFailed(error);
      }
    },
    { cache: false, maxBatchSize: 100 }
  );

  findCandidateHtmlByJobId(id: string): Promise<string | null> {
    return this.candidateHtmlLoader.load(id);
  }

  private toEntity(row: ProductDescriptionJobRow): ProductDescriptionJobEntity {
    return {
      ...this.toSummary(row),
      evidenceSelection: row.evidenceSelection,
      candidateDocument: row.candidateDocument,
      candidateHtml: row.candidateHtml,
      reviewSnapshot: row.reviewSnapshot,
      usageConditions: row.usageConditions,
    };
  }

  private toSummary(
    row: Omit<
      ProductDescriptionJobRow,
      'candidateDocument' | 'candidateHtml' | 'reviewSnapshot' | 'requestKey' | 'usageConditions' | 'evidenceSelection'
    >
  ): ProductDescriptionJobSummary {
    const status = readJobStatus(row.status);
    return {
      id: row.id,
      productId: row.productId,
      status,
      message: row.message,
      error: row.error,
      evidenceHash: row.evidenceHash,
      evidenceHashVersion: row.evidenceHashVersion,
      baseDescriptionHash: row.baseDescriptionHash,
      writerModel: row.writerModel,
      reviewerModel: row.reviewerModel,
      writerPromptVersion: row.writerPromptVersion,
      reviewerPromptVersion: row.reviewerPromptVersion,
      rendererVersion: row.rendererVersion,
      leaseToken: row.leaseToken,
      leaseUntil: row.leaseUntil,
      attemptCount: row.attemptCount,
      runNotBefore: row.runNotBefore,
      nextDispatchAt: row.nextDispatchAt,
      retryOfJobId: row.retryOfJobId,
      dispatchStatus: jobDispatchStatus({ ...row, status }),
      appliedAt: row.appliedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async createJob(
    job: Parameters<ProductDescriptionJobRepository['createJob']>[0]
  ): Promise<ProductDescriptionJobEntity> {
    if (job.evidenceSelection == null) return (await this.insertOrReplay(this.db, job)).entity;

    const selection = normalizeProductDescriptionEvidenceSelection(job.evidenceSelection);
    return this.db.transaction(async tx => {
      await lockProductSource(tx, job.productId);
      const { entity, inserted } = await this.insertOrReplay(tx, { ...job, evidenceSelection: selection });
      if (inserted) {
        const sources = await readProductDescriptionEvidenceSources(tx, job.productId);
        projectProductDescriptionEvidence(sources, selection);
      }
      return entity;
    });
  }

  private async insertOrReplay(
    db: Pick<JobDbTx, 'select' | 'insert'>,
    job: Parameters<ProductDescriptionJobRepository['createJob']>[0]
  ) {
    const rows = await db
      .insert(productDescriptionJobs)
      .values({
        productId: job.productId,
        requestKey: job.requestKey,
        retryOfJobId: job.retryOfJobId,
        ...(job.evidenceSelection ? { evidenceSelection: job.evidenceSelection } : {}),
        status: writeJobStatus(job.status ?? 'pending', job.evidenceSelection != null),
        message: job.message ?? '소개 생성 작업이 대기 중입니다.',
        evidenceHash: job.evidenceHash,
        baseDescriptionHash: job.baseDescriptionHash,
      })
      .onConflictDoNothing({ target: productDescriptionJobs.requestKey })
      .returning();

    if (!rows[0] && job.requestKey) {
      const [existing] = await db
        .select()
        .from(productDescriptionJobs)
        .where(eq(productDescriptionJobs.requestKey, job.requestKey))
        .limit(1);
      if (existing) {
        if (existing.productId !== job.productId || existing.retryOfJobId !== (job.retryOfJobId ?? null)) {
          throw productIdempotencyKeyConflict('요청 ID에 이미 다른 상품 또는 재시도 작업이 연결되어 있습니다.');
        }
        const existingSelection =
          existing.evidenceSelection == null
            ? null
            : normalizeProductDescriptionEvidenceSelection(existing.evidenceSelection);
        if (JSON.stringify(existingSelection) !== JSON.stringify(job.evidenceSelection ?? null)) {
          throw productIdempotencyKeyConflict('요청 ID에 이미 다른 소개 근거 선택이 연결되어 있습니다.');
        }
        return { entity: this.toEntity(existing), inserted: false };
      }
    }

    const row = rows[0];
    if (!row) {
      throw new Error('ProductDescriptionJob creation failed');
    }

    return { entity: this.toEntity(row), inserted: true };
  }

  /** Lease scheduling compares against the database clock, not the worker clock. */
  private async dbNow(tx: JobDbTx): Promise<Date> {
    const rows = (await tx.execute(sql`select clock_timestamp() as "now"`)) as {
      now: Date | string;
    }[];
    const raw = rows[0]?.now;
    return raw instanceof Date ? raw : new Date(raw!);
  }

  async findJobById(id: string): Promise<ProductDescriptionJobEntity | null> {
    try {
      const rows = await this.db
        .select()
        .from(productDescriptionJobs)
        .where(eq(productDescriptionJobs.id, id))
        .limit(1);
      const row = rows[0];
      if (!row) return null;
      if (row.evidenceSelection == null && readJobStatus(row.status) !== row.status) {
        throw productInvalidArgs('저장된 소개 근거 선택을 읽을 수 없습니다.');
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
  }): Promise<ProductDescriptionJobEntity | null> {
    return this.db.transaction(async tx => {
      const [row] = await tx
        .select()
        .from(productDescriptionJobs)
        .where(eq(productDescriptionJobs.id, input.jobId))
        .for('update');
      // Compare against the database clock: the worker clock can drift from
      // the clock that writes run_not_before/lease_until defaults, and a
      // freshly created job must stay claimable in the same instant.
      if (!row) return null;
      const status = readJobStatus(row.status);
      const now = await this.dbNow(tx);
      if (
        (status !== 'pending' && status !== 'in_progress') ||
        (status !== row.status && row.evidenceSelection == null) ||
        (status === 'pending' && row.runNotBefore > now) ||
        (status === 'in_progress' && row.leaseUntil && row.leaseUntil > now)
      )
        return null;
      if (row.attemptCount >= JOB_MAX_ATTEMPTS) {
        await tx
          .update(productDescriptionJobs)
          .set({
            status: writeJobStatus('failed', row.evidenceSelection != null),
            message: 'AI 소개 생성에 실패했습니다.',
            error: 'RETRY_EXHAUSTED',
            leaseToken: null,
            leaseUntil: null,
            updatedAt: now,
          })
          .where(eq(productDescriptionJobs.id, row.id));
        return null;
      }
      const [claimed] = await tx
        .update(productDescriptionJobs)
        .set({
          status: writeJobStatus('in_progress', row.evidenceSelection != null),
          message: 'LLM으로 AI 소개를 생성하고 있습니다...',
          leaseToken: input.leaseToken,
          leaseUntil: input.leaseUntil,
          attemptCount: row.attemptCount + 1,
          updatedAt: now,
        })
        .where(eq(productDescriptionJobs.id, row.id))
        .returning();
      return claimed ? this.toEntity(claimed) : null;
    });
  }

  async completeJobLease(
    jobId: string,
    leaseToken: string,
    nextStatus: Extract<ProductDescriptionJobStatus, 'completed' | 'failed' | 'superseded'>,
    options?: UpdateProductDescriptionJobOptions
  ): Promise<ProductDescriptionJobEntity | null> {
    const { commitBefore, ...payload } = options ?? {};
    const status =
      nextStatus === 'failed'
        ? sql`case when ${productDescriptionJobs.evidenceSelection} is not null
          or ${productDescriptionJobs.status} = ${selectionJobStatus.in_progress} then ${writeJobStatus('failed', true)} else ${nextStatus} end`
        : nextStatus;
    const [row] = await this.db
      .update(productDescriptionJobs)
      .set({ ...payload, status, updatedAt: new Date() })
      .where(
        and(
          eq(productDescriptionJobs.id, jobId),
          eq(productDescriptionJobs.leaseToken, leaseToken),
          filterJobStatus('in_progress'),
          gt(
            productDescriptionJobs.leaseUntil,
            sql`clock_timestamp() at time zone 'UTC' + ${nextStatus === 'completed' ? JOB_COMMIT_MARGIN_MS : 0} * interval '1 millisecond'`
          ),
          commitBefore ? sql`clock_timestamp() < ${commitBefore.toISOString()}::timestamptz` : undefined
        )
      )
      .returning();
    return row ? this.toEntity(row) : null;
  }

  async retryJobLease(jobId: string, leaseToken: string, error: string): Promise<ProductDescriptionJobEntity | null> {
    return this.db.transaction(async tx => {
      const [row] = await tx
        .select()
        .from(productDescriptionJobs)
        .where(
          and(
            eq(productDescriptionJobs.id, jobId),
            eq(productDescriptionJobs.leaseToken, leaseToken),
            filterJobStatus('in_progress')
          )
        )
        .for('update');
      const now = await this.dbNow(tx);
      if (!row || !row.leaseUntil || row.leaseUntil <= now) return null;
      const exhausted = row.attemptCount >= JOB_MAX_ATTEMPTS;
      const retryAt = new Date(now.getTime() + jobRetryDelay(row.attemptCount));
      const [updated] = await tx
        .update(productDescriptionJobs)
        .set({
          status: writeJobStatus(
            exhausted ? 'failed' : 'pending',
            row.evidenceSelection != null || row.status === selectionJobStatus.in_progress
          ),
          error,
          message: exhausted ? 'AI 소개 생성에 실패했습니다.' : 'AI 소개 생성 작업을 재시도합니다.',
          leaseToken: null,
          leaseUntil: null,
          runNotBefore: retryAt,
          nextDispatchAt: retryAt,
          updatedAt: now,
        })
        .where(eq(productDescriptionJobs.id, jobId))
        .returning();
      return updated ? this.toEntity(updated) : null;
    });
  }

  async findRecoverableJobs(input: { now: Date; limit?: number }): Promise<ProductDescriptionJobEntity[]> {
    return this.db.transaction(async tx => {
      const now = await this.dbNow(tx);
      const rows = await tx
        .select()
        .from(productDescriptionJobs)
        .where(
          and(
            lte(productDescriptionJobs.nextDispatchAt, now),
            or(
              and(filterJobStatus('pending'), lte(productDescriptionJobs.runNotBefore, now)),
              and(
                filterJobStatus('in_progress'),
                or(isNull(productDescriptionJobs.leaseUntil), lte(productDescriptionJobs.leaseUntil, now))
              )
            )
          )
        )
        .orderBy(asc(productDescriptionJobs.updatedAt), asc(productDescriptionJobs.id))
        .limit(Math.min(Math.max(input.limit ?? 25, 1), 25))
        .for('update', { skipLocked: true });
      const reserved: ProductDescriptionJobEntity[] = [];
      for (const row of rows) {
        const selected = row.evidenceSelection != null;
        const missingSelection = !selected && readJobStatus(row.status) !== row.status;
        if (missingSelection || row.attemptCount >= JOB_MAX_ATTEMPTS) {
          await tx
            .update(productDescriptionJobs)
            .set({
              status: writeJobStatus('failed', selected || missingSelection),
              message: 'AI 소개 생성에 실패했습니다.',
              error: missingSelection ? '저장된 소개 근거 선택을 읽을 수 없습니다.' : 'RETRY_EXHAUSTED',
              leaseToken: null,
              leaseUntil: null,
              updatedAt: now,
            })
            .where(eq(productDescriptionJobs.id, row.id));
          continue;
        }
        const [next] = await tx
          .update(productDescriptionJobs)
          .set({ nextDispatchAt: new Date(now.getTime() + JOB_DISPATCH_RESERVATION_MS) })
          .where(eq(productDescriptionJobs.id, row.id))
          .returning();
        if (next) reserved.push(this.toEntity(next));
      }
      return reserved;
    });
  }

  async findJobs(options?: {
    status?: ProductDescriptionJobStatus;
    limit?: number;
    offset?: number;
  }): Promise<ProductDescriptionJobSummary[]> {
    try {
      const limit = Math.min(options?.limit ?? 50, 100);
      const offset = Math.max(options?.offset ?? 0, 0);

      const baseQuery = this.db.select(descriptionJobSummaryColumns).from(productDescriptionJobs);

      const rows = options?.status
        ? await baseQuery
            .where(filterJobStatus(options.status))
            .orderBy(desc(productDescriptionJobs.createdAt), desc(productDescriptionJobs.id))
            .limit(limit)
            .offset(offset)
        : await baseQuery
            .orderBy(desc(productDescriptionJobs.createdAt), desc(productDescriptionJobs.id))
            .limit(limit)
            .offset(offset);

      return rows.map(row => this.toSummary(row));
    } catch (error) {
      throw databaseReadFailed(error);
    }
  }

  async findJobPage({ status, limit, after }: Parameters<ProductDescriptionJobRepository['findJobPage']>[0]) {
    try {
      const rows = await this.db
        .select({
          ...descriptionJobSummaryColumns,
          cursorCreatedAt: sql<string>`to_char(${productDescriptionJobs.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`,
        })
        .from(productDescriptionJobs)
        .where(
          and(
            status ? filterJobStatus(status) : undefined,
            after
              ? sql`(${productDescriptionJobs.createdAt}, ${productDescriptionJobs.id}) < (${after.createdAt}::timestamp, ${after.id})`
              : undefined
          )
        )
        .orderBy(desc(productDescriptionJobs.createdAt), desc(productDescriptionJobs.id))
        .limit(limit + 1);
      const last = rows.length > limit ? rows[limit - 1] : undefined;
      return {
        jobs: rows.slice(0, limit).map(row => this.toSummary(row)),
        next: last && { createdAt: last.cursorCreatedAt, id: last.id },
      };
    } catch (error) {
      throw databaseReadFailed(error);
    }
  }
}
