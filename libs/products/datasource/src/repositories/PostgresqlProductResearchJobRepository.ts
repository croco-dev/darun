import {
  type ClaimProductResearchJobResult,
  type ProductResearchDraftV1,
  type ProductResearchFailureCode,
  type ProductResearchJobCursor,
  type ProductResearchJobEntity,
  type ProductResearchJobRepository,
  type ProductResearchJobSummary,
  type ProductResearchSearchSnapshot,
  type ProductResearchSupplement,
  type ProductResearchSupplementResult,
  ProductResearchJobRepositoryToken,
  productIdempotencyKeyConflict,
  productInvalidArgs,
} from '@darun/products-domain';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import {
  JOB_COMMIT_MARGIN_MS,
  JOB_DISPATCH_RESERVATION_MS,
  JOB_MAX_ATTEMPTS,
  jobDispatchStatus,
  jobRetryDelay,
} from '@darun/utils-llm';
import { and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { type ProductResearchJobRow, productResearchJobs } from '../entities/ProductResearchJobSchema';
import { lockProductSource } from './productSourceMutex';

export function parseProductResearchResult(raw: string | null): ProductResearchDraftV1 | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as ProductResearchDraftV1;
    return parsed.version === 1 ? parsed : null;
  } catch {
    return null;
  }
}

export function toProductResearchJobEntity(row: ProductResearchJobRow): ProductResearchJobEntity {
  const status = readStatus(row);
  return {
    id: row.id,
    requestKey: row.requestKey,
    officialUrl: row.officialUrl,
    status,
    stage: (row.stage ?? null) as ProductResearchJobEntity['stage'],
    errorCode: (row.errorCode ?? null) as ProductResearchJobEntity['errorCode'],
    errorMessage: row.errorMessage,
    result: parseProductResearchResult(row.resultJson),
    ...(row.searchSnapshotJson
      ? { searchSnapshot: JSON.parse(row.searchSnapshotJson) as ProductResearchSearchSnapshot }
      : {}),
    ...(row.refreshProductId
      ? { refreshProductId: row.refreshProductId, refreshContentRevision: row.refreshContentRevision }
      : {}),
    ...(row.parentJobId && row.parentSourceSnapshotHash && row.supplementQuestion
      ? {
          supplement: {
            parentJobId: row.parentJobId,
            parentSourceSnapshotHash: row.parentSourceSnapshotHash,
            question: row.supplementQuestion,
            accepted: row.supplementAccepted,
            result: row.supplementResult,
            searches: row.supplementSearches ?? [],
          },
        }
      : {}),
    sourceSnapshotHash: row.sourceSnapshotHash,
    promptVersion: row.promptVersion,
    model: row.model,
    leaseToken: row.leaseToken,
    leaseUntil: row.leaseUntil,
    attemptCount: row.attemptCount,
    runNotBefore: row.runNotBefore,
    nextDispatchAt: row.nextDispatchAt,
    retryOfJobId: row.retryOfJobId,
    dispatchStatus: jobDispatchStatus({ ...row, status }),
    materializedProductId: row.materializedProductId,
    appliedAt: row.appliedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

type JobDbTx = Parameters<Parameters<Drizzle['transaction']>[0]>[0];
type JobStatus = ProductResearchJobEntity['status'];

// Older workers only claim the original statuses during a rolling deployment.
function storedStatus(status: JobStatus, supplement: string | null): string {
  return supplement ? `supplement_${status}` : status;
}

function readStatus(row: ProductResearchJobRow): JobStatus {
  return (row.parentJobId ? row.status.slice('supplement_'.length) : row.status) as JobStatus;
}

@Service(ProductResearchJobRepositoryToken)
export class PostgresqlProductResearchJobRepository implements ProductResearchJobRepository {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  /** Lease scheduling compares against the database clock, not the worker clock. */
  private async dbNow(tx: JobDbTx): Promise<Date> {
    const rows = (await tx.execute(sql`select clock_timestamp() as "now"`)) as { now: Date | string }[];
    const raw = rows[0]?.now;
    return raw instanceof Date ? raw : new Date(raw!);
  }

  async findById(id: string): Promise<ProductResearchJobEntity | null> {
    const rows = await this.db.select().from(productResearchJobs).where(eq(productResearchJobs.id, id)).limit(1);
    const row = rows[0];
    return row ? toProductResearchJobEntity(row) : null;
  }

  async listSummaries({
    limit,
    after,
  }: {
    limit: number;
    after?: ProductResearchJobCursor;
  }): Promise<ProductResearchJobSummary[]> {
    const { createdAt, id, officialUrl, status } = productResearchJobs;
    const rows = await this.db
      .select({
        id,
        officialUrl,
        status,
        createdAt,
        cursorTime: sql<string>`to_char(${createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`,
      })
      .from(productResearchJobs)
      .where(
        and(
          isNull(productResearchJobs.refreshProductId),
          isNull(productResearchJobs.parentJobId),
          after
            ? sql`(${createdAt}, ${id}) < (${after.researchCreatedAt}::timestamp, ${after.researchJobId})`
            : undefined
        )
      )
      .orderBy(desc(createdAt), desc(id))
      .limit(limit);
    return rows.map(({ cursorTime, ...row }) => ({
      ...row,
      status: row.status as ProductResearchJobSummary['status'],
      cursor: { researchCreatedAt: cursorTime, researchJobId: row.id },
    }));
  }

  async findByRequestKey(requestKey: string): Promise<ProductResearchJobEntity | null> {
    const rows = await this.db
      .select()
      .from(productResearchJobs)
      .where(eq(productResearchJobs.requestKey, requestKey))
      .limit(1);
    const row = rows[0];
    return row ? toProductResearchJobEntity(row) : null;
  }

  async findByProductId(productId: string): Promise<ProductResearchJobEntity | null> {
    const rows = await this.db
      .select()
      .from(productResearchJobs)
      .where(eq(productResearchJobs.materializedProductId, productId))
      .limit(1);
    const row = rows[0];
    return row ? toProductResearchJobEntity(row) : null;
  }

  async createPendingJob(input: {
    requestKey: string;
    officialUrl: string;
    retryOfJobId?: string;
    refreshProductId?: string;
  }): Promise<ProductResearchJobEntity> {
    const productId = input.refreshProductId;
    if (productId === undefined) return this.insertPendingJob(this.db, input);
    return this.db.transaction(async tx => {
      const product = await lockProductSource(tx, productId);
      return this.insertPendingJob(tx, { ...input, refreshContentRevision: product.contentRevision });
    });
  }

  private async insertPendingJob(
    db: Pick<Drizzle, 'insert'>,
    input: Pick<
      typeof productResearchJobs.$inferInsert,
      'requestKey' | 'officialUrl' | 'retryOfJobId' | 'refreshProductId' | 'refreshContentRevision'
    >
  ): Promise<ProductResearchJobEntity> {
    const [row] = await db.insert(productResearchJobs).values(input).returning();
    if (!row) throw new Error('ProductResearchJob creation failed');
    return toProductResearchJobEntity(row);
  }

  async listSupplements(parentJobId: string): Promise<ProductResearchJobEntity[]> {
    const rows = await this.db
      .select()
      .from(productResearchJobs)
      .where(eq(productResearchJobs.parentJobId, parentJobId))
      .orderBy(asc(productResearchJobs.createdAt), asc(productResearchJobs.id));
    return rows.map(row => toProductResearchJobEntity(row));
  }

  async createSupplement(input: {
    parentJobId: string;
    requestKey: string;
    question: string;
  }): Promise<ProductResearchJobEntity> {
    return this.db.transaction(async tx => {
      const [parent] = await tx
        .select()
        .from(productResearchJobs)
        .where(eq(productResearchJobs.id, input.parentJobId))
        .for('update');
      const existing = () =>
        tx.select().from(productResearchJobs).where(eq(productResearchJobs.requestKey, input.requestKey)).limit(1);
      const matchRequest = (row: ProductResearchJobRow) => {
        if (row.parentJobId !== input.parentJobId || row.supplementQuestion !== input.question) {
          throw productIdempotencyKeyConflict('요청 ID에 이미 다른 보충 질문이 연결되어 있습니다.');
        }
        return toProductResearchJobEntity(row);
      };
      const [previous] = await existing();
      if (previous) return matchRequest(previous);
      if (
        !parent ||
        parent.status !== 'completed' ||
        parent.refreshProductId ||
        !parent.sourceSnapshotHash ||
        !parent.resultJson ||
        parent.materializedProductId
      ) {
        throw productInvalidArgs('등록 전 완료된 조사에서만 보충 질문을 실행할 수 있습니다.');
      }
      const [inserted] = await tx
        .insert(productResearchJobs)
        .values({
          requestKey: input.requestKey,
          officialUrl: parent.officialUrl,
          status: storedStatus('pending', parent.id),
          parentJobId: parent.id,
          parentSourceSnapshotHash: parent.sourceSnapshotHash,
          supplementQuestion: input.question,
        })
        .onConflictDoNothing({ target: productResearchJobs.requestKey })
        .returning();
      if (inserted) return toProductResearchJobEntity(inserted);
      const [raced] = await existing();
      if (raced) return matchRequest(raced);
      throw new Error('Product research supplement creation failed');
    });
  }

  async setSupplementAcceptance(input: {
    parentJobId: string;
    id: string;
    accepted: boolean;
  }): Promise<ProductResearchJobEntity> {
    return this.db.transaction(async tx => {
      const [parent] = await tx
        .select()
        .from(productResearchJobs)
        .where(eq(productResearchJobs.id, input.parentJobId))
        .for('update');
      const [row] = await tx
        .select()
        .from(productResearchJobs)
        .where(and(eq(productResearchJobs.id, input.id), eq(productResearchJobs.parentJobId, input.parentJobId)))
        .for('update');
      if (
        !parent ||
        parent.status !== 'completed' ||
        parent.refreshProductId ||
        parent.materializedProductId ||
        !row ||
        row.parentSourceSnapshotHash !== parent.sourceSnapshotHash ||
        readStatus(row) !== 'completed' ||
        !row.supplementResult?.answer
      ) {
        throw productInvalidArgs('현재 조사에서 근거가 확인된 보충 답변만 선택할 수 있습니다.');
      }
      const [updated] = await tx
        .update(productResearchJobs)
        .set({ supplementAccepted: input.accepted, updatedAt: new Date() })
        .where(eq(productResearchJobs.id, row.id))
        .returning();
      return toProductResearchJobEntity(updated!);
    });
  }

  async claimJob(input: {
    jobId: string;
    leaseToken: string;
    leaseUntil: Date;
  }): Promise<ClaimProductResearchJobResult> {
    return this.db.transaction(async tx => {
      const [row] = await tx
        .select()
        .from(productResearchJobs)
        .where(eq(productResearchJobs.id, input.jobId))
        .for('update');
      // Compare against the database clock so a freshly created job stays
      // claimable even when the worker clock trails the database clock.
      const now = await this.dbNow(tx);
      if (!row) return { claimed: false, job: null };
      const status = readStatus(row);
      if (
        (status !== 'pending' && status !== 'in_progress') ||
        (status === 'pending' && row.runNotBefore > now) ||
        (status === 'in_progress' && row.leaseUntil && row.leaseUntil > now)
      )
        return { claimed: false, job: toProductResearchJobEntity(row) };
      if (row.attemptCount >= JOB_MAX_ATTEMPTS) {
        const [failed] = await tx
          .update(productResearchJobs)
          .set({
            status: storedStatus('failed', row.parentJobId),
            stage: null,
            errorCode: 'RETRY_EXHAUSTED',
            errorMessage: '재시도 횟수를 초과했습니다.',
            leaseToken: null,
            leaseUntil: null,
            updatedAt: now,
          })
          .where(eq(productResearchJobs.id, row.id))
          .returning();
        return { claimed: false, job: failed ? toProductResearchJobEntity(failed) : null };
      }
      const [claimed] = await tx
        .update(productResearchJobs)
        .set({
          status: storedStatus('in_progress', row.parentJobId),
          stage: row.searchSnapshotJson ? 'synthesizing' : 'searching',
          leaseToken: input.leaseToken,
          leaseUntil: input.leaseUntil,
          attemptCount: row.attemptCount + 1,
          updatedAt: now,
        })
        .where(eq(productResearchJobs.id, row.id))
        .returning();
      return claimed ? { claimed: true, job: toProductResearchJobEntity(claimed) } : { claimed: false, job: null };
    });
  }

  async completeJob(input: {
    jobId: string;
    leaseToken: string;
    result: ProductResearchDraftV1 | ProductResearchSupplementResult;
    sourceSnapshotHash: string;
    promptVersion: string;
    model: string;
    commitBefore?: Date;
  }): Promise<ProductResearchJobEntity | null> {
    const result = input.result;
    const supplement = 'answer' in result;
    const rows = await this.db
      .update(productResearchJobs)
      .set({
        status: supplement ? 'supplement_completed' : 'completed',
        stage: null,
        ...(supplement
          ? { supplementResult: result, supplementSearches: null }
          : { resultJson: JSON.stringify(result), searchSnapshotJson: null }),
        sourceSnapshotHash: input.sourceSnapshotHash,
        promptVersion: input.promptVersion,
        model: input.model,
        errorCode: null,
        errorMessage: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(productResearchJobs.id, input.jobId),
          eq(productResearchJobs.leaseToken, input.leaseToken),
          eq(productResearchJobs.status, supplement ? 'supplement_in_progress' : 'in_progress'),
          gt(
            productResearchJobs.leaseUntil,
            sql`clock_timestamp() at time zone 'UTC' + ${JOB_COMMIT_MARGIN_MS} * interval '1 millisecond'`
          ),
          input.commitBefore ? sql`clock_timestamp() < ${input.commitBefore.toISOString()}::timestamptz` : undefined
        )
      )
      .returning();
    const row = rows[0];
    return row ? toProductResearchJobEntity(row) : null;
  }

  async saveSearchSnapshot(input: {
    jobId: string;
    leaseToken: string;
    snapshot: ProductResearchSearchSnapshot;
    commitBefore?: Date;
  }): Promise<boolean> {
    const rows = await this.db
      .update(productResearchJobs)
      .set({ searchSnapshotJson: JSON.stringify(input.snapshot), stage: 'synthesizing', updatedAt: new Date() })
      .where(
        and(
          eq(productResearchJobs.id, input.jobId),
          eq(productResearchJobs.leaseToken, input.leaseToken),
          eq(productResearchJobs.status, 'in_progress'),
          isNull(productResearchJobs.parentJobId),
          isNull(productResearchJobs.refreshProductId),
          isNull(productResearchJobs.searchSnapshotJson),
          gt(
            productResearchJobs.leaseUntil,
            sql`clock_timestamp() at time zone 'UTC' + ${JOB_COMMIT_MARGIN_MS} * interval '1 millisecond'`
          ),
          input.commitBefore ? sql`clock_timestamp() < ${input.commitBefore.toISOString()}::timestamptz` : undefined
        )
      )
      .returning({ id: productResearchJobs.id });
    return rows.length === 1;
  }

  async saveSupplementSearches(input: {
    jobId: string;
    leaseToken: string;
    searches: ProductResearchSupplement['searches'];
    commitBefore?: Date;
  }): Promise<boolean> {
    const rows = await this.db
      .update(productResearchJobs)
      .set({ supplementSearches: input.searches })
      .where(
        and(
          eq(productResearchJobs.id, input.jobId),
          eq(productResearchJobs.leaseToken, input.leaseToken),
          eq(productResearchJobs.status, 'supplement_in_progress'),
          gt(
            productResearchJobs.leaseUntil,
            sql`clock_timestamp() at time zone 'UTC' + ${JOB_COMMIT_MARGIN_MS} * interval '1 millisecond'`
          ),
          input.commitBefore ? sql`clock_timestamp() < ${input.commitBefore.toISOString()}::timestamptz` : undefined
        )
      )
      .returning({ id: productResearchJobs.id });
    return rows.length === 1;
  }

  async failJob(input: {
    jobId: string;
    leaseToken: string;
    errorCode: ProductResearchFailureCode;
    errorMessage: string;
  }): Promise<ProductResearchJobEntity | null> {
    return this.db.transaction(async tx => {
      const row = await this.lockRunningJob(tx, input.jobId, input.leaseToken);
      if (!row) return null;
      const [updated] = await tx
        .update(productResearchJobs)
        .set({
          status: storedStatus('failed', row.parentJobId),
          stage: null,
          errorCode: input.errorCode,
          errorMessage: input.errorMessage,
          updatedAt: sql`clock_timestamp() at time zone 'UTC'`,
        })
        .where(
          and(
            eq(productResearchJobs.id, row.id),
            gt(productResearchJobs.leaseUntil, sql`clock_timestamp() at time zone 'UTC'`)
          )
        )
        .returning();
      return updated ? toProductResearchJobEntity(updated) : null;
    });
  }

  private async lockRunningJob(tx: JobDbTx, jobId: string, leaseToken: string) {
    const [row] = await tx
      .select({
        id: productResearchJobs.id,
        parentJobId: productResearchJobs.parentJobId,
        attemptCount: productResearchJobs.attemptCount,
        leaseUntil: productResearchJobs.leaseUntil,
      })
      .from(productResearchJobs)
      .where(
        and(
          eq(productResearchJobs.id, jobId),
          eq(productResearchJobs.leaseToken, leaseToken),
          inArray(productResearchJobs.status, ['in_progress', 'supplement_in_progress'])
        )
      )
      .for('update');
    return row;
  }

  async retryJobLease(input: {
    jobId: string;
    leaseToken: string;
    errorCode: ProductResearchFailureCode;
    errorMessage: string;
  }): Promise<ProductResearchJobEntity | null> {
    return this.db.transaction(async tx => {
      const row = await this.lockRunningJob(tx, input.jobId, input.leaseToken);
      const now = await this.dbNow(tx);
      if (!row || !row.leaseUntil || row.leaseUntil <= now) return null;
      const retryAt = new Date(now.getTime() + jobRetryDelay(row.attemptCount));
      const [updated] = await tx
        .update(productResearchJobs)
        .set({
          status: storedStatus(row.attemptCount >= JOB_MAX_ATTEMPTS ? 'failed' : 'pending', row.parentJobId),
          stage: null,
          errorCode: input.errorCode,
          errorMessage: input.errorMessage,
          leaseToken: null,
          leaseUntil: null,
          runNotBefore: retryAt,
          nextDispatchAt: retryAt,
          updatedAt: now,
        })
        .where(eq(productResearchJobs.id, row.id))
        .returning();
      return updated ? toProductResearchJobEntity(updated) : null;
    });
  }

  async findRecoverableJobs(input: { now: Date; limit?: number }): Promise<ProductResearchJobEntity[]> {
    return this.db.transaction(async tx => {
      const now = await this.dbNow(tx);
      const rows = await tx
        .select()
        .from(productResearchJobs)
        .where(
          and(
            lte(productResearchJobs.nextDispatchAt, now),
            or(
              and(
                inArray(productResearchJobs.status, ['pending', 'supplement_pending']),
                lte(productResearchJobs.runNotBefore, now)
              ),
              and(
                inArray(productResearchJobs.status, ['in_progress', 'supplement_in_progress']),
                or(isNull(productResearchJobs.leaseUntil), lte(productResearchJobs.leaseUntil, now))
              )
            )
          )
        )
        .orderBy(asc(productResearchJobs.updatedAt), asc(productResearchJobs.id))
        .limit(Math.min(Math.max(input.limit ?? 25, 1), 25))
        .for('update', { skipLocked: true });
      const reserved: ProductResearchJobEntity[] = [];
      for (const row of rows) {
        if (row.attemptCount >= JOB_MAX_ATTEMPTS) {
          await tx
            .update(productResearchJobs)
            .set({
              status: storedStatus('failed', row.parentJobId),
              stage: null,
              errorCode: 'RETRY_EXHAUSTED',
              errorMessage: '재시도 횟수를 초과했습니다.',
              leaseToken: null,
              leaseUntil: null,
              updatedAt: now,
            })
            .where(eq(productResearchJobs.id, row.id));
          continue;
        }
        const [next] = await tx
          .update(productResearchJobs)
          .set({ nextDispatchAt: new Date(now.getTime() + JOB_DISPATCH_RESERVATION_MS) })
          .where(eq(productResearchJobs.id, row.id))
          .returning();
        if (next) reserved.push(toProductResearchJobEntity(next));
      }
      return reserved;
    });
  }
}
