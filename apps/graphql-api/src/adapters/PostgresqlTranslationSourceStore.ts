import { productContentFieldRevision } from '@darun/products-datasource';
import { Drizzle, DrizzleToken, isTransientDatabaseError } from '@darun/provider-database';
import {
  assertProductTranslationDocument,
  PostgresqlTranslationJobRepository,
  translationOverrides,
} from '@darun/translation-datasource';
import {
  computeSourceHash,
  productTranslationFields,
  selectTranslation,
  validateTranslationText,
  type ProductTranslationField,
  translationFields,
  TranslationSourceStoreToken,
  type TranslationJobEntity,
  type TranslationSourceRequest,
  type TranslationSourceSnapshot,
  type TranslationSourceStore,
  type TranslationCommit,
  type TranslationCommitResult,
} from '@darun/translation-domain';
import { JOB_COMMIT_MARGIN_MS } from '@darun/utils-llm';
import { and, asc, desc, DrizzleQueryError, eq, gt, inArray, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { magazines } from '../../../../libs/magazines/datasource/src/entities/MagazineSchema';
import { productContentSyncIntents } from '../../../../libs/products/datasource/src/entities/ProductContentSyncIntentSchema';
import {
  activeProductFeature,
  productFeatures,
} from '../../../../libs/products/datasource/src/entities/ProductFeaturesSchema';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';
import { lockProductSource } from '../../../../libs/products/datasource/src/repositories/productSourceMutex';
import { publicProduct } from '../../../../libs/products/datasource/src/repositories/publicProduct';
import { translationJobs } from '../../../../libs/translation/datasource/src/entities/TranslationJobSchema';
import { translations } from '../../../../libs/translation/datasource/src/entities/TranslationSchema';

type Tx = Parameters<Parameters<Drizzle['transaction']>[0]>[0];

/** Jobs save this message for editors, so it carries no SQL, and `retryable` tells the worker to try again. */
function rethrowJobStorageError(error: unknown): never {
  const retryable = isTransientDatabaseError(error);
  if (!retryable && !(error instanceof DrizzleQueryError)) throw error;
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  throw Object.assign(new Error('번역 저장소를 읽거나 쓰지 못했습니다.'), { retryable, cause });
}

function isProductBundle(request: TranslationSourceRequest): boolean {
  if (request.entityType !== 'Product') return false;
  const fields = translationFields(request);
  return translationFields({ ...request, fields: null }).every(field => fields.includes(field));
}

/** App-owned composition: source mutex, fresh source, attempt authority and payload share one commit. */
@Service(TranslationSourceStoreToken)
export class PostgresqlTranslationSourceStore implements TranslationSourceStore {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  read(request: TranslationSourceRequest): Promise<TranslationSourceSnapshot> {
    return this.db.transaction(tx => this.readLocked(tx, request)).catch(rethrowJobStorageError);
  }

  async readMagazineSources(ids: string[]): Promise<TranslationSourceSnapshot['values']> {
    const rows = await this.db
      .select({ id: magazines.id, content: magazines.content, summary: magazines.summary, title: magazines.title })
      .from(magazines)
      .where(inArray(magazines.id, ids));
    return rows.flatMap(({ id, ...fields }) =>
      Object.entries(fields).map(([field, value]) => ({
        entityType: 'Magazine',
        entityId: id,
        field,
        value: value ?? '',
      }))
    );
  }

  readProductTranslationReview(productId: string) {
    return this.db.transaction(async tx => {
      const product = await lockProductSource(tx, productId);
      const [state] = await tx
        .select({
          visible: sql<boolean>`${publicProduct}`,
          name: productContentFieldRevision(products.id, 'name').mapWith(String),
          summary: productContentFieldRevision(products.id, 'summary').mapWith(String),
          description: productContentFieldRevision(products.id, 'description').mapWith(String),
        })
        .from(products)
        .where(eq(products.id, productId));
      if (!state) throw new Error('Product translation review state missing');
      const machine = await tx
        .select()
        .from(translations)
        .where(
          and(
            eq(translations.entityType, 'Product'),
            eq(translations.entityId, productId),
            eq(translations.locale, 'en'),
            inArray(translations.field, [...productTranslationFields])
          )
        );
      const overrides = await tx
        .select()
        .from(translationOverrides)
        .where(
          and(
            eq(translationOverrides.entityType, 'Product'),
            eq(translationOverrides.entityId, productId),
            eq(translationOverrides.locale, 'en')
          )
        );
      return productTranslationFields.map(field => {
        const source = product[field] ?? '';
        const sourceHash = computeSourceHash(source, field);
        const sourceRevision = state[field];
        const machineRow = machine.find(row => row.field === field);
        const override = overrides.find(row => row.field === field);
        const currentOverride = override?.sourceRevision.toString() === sourceRevision ? override : undefined;
        const selected = selectTranslation(source, field, machineRow, currentOverride);
        return {
          field,
          source,
          sourceHash,
          sourceRevision,
          machineValue: machineRow?.value ?? null,
          machineStatus: !machineRow ? 'missing' : machineRow.sourceHash === sourceHash ? 'current' : 'stale',
          manualValue: override?.value ?? null,
          manualStatus: !override?.value ? 'missing' : selected.origin === 'manual' ? 'current' : 'stale',
          revision: override?.revision ?? null,
          publishedValue: state.visible ? selected.value : null,
          publishedOrigin: state.visible ? selected.origin : null,
          fallbackReason: state.visible ? (selected.fallbackReason ?? null) : null,
        };
      });
    });
  }

  updateProductTranslationOverride(input: {
    productId: string;
    field: ProductTranslationField;
    sourceHash: string;
    sourceRevision: string;
    expectedRevision: number | null;
    value: string | null;
  }) {
    return this.db.transaction(async tx => {
      const product = await lockProductSource(tx, input.productId);
      const source = product[input.field] ?? '';
      if (computeSourceHash(source, input.field) !== input.sourceHash) return 'conflict';
      const [state] = await tx
        .select({ sourceRevision: productContentFieldRevision(products.id, input.field).mapWith(String) })
        .from(products)
        .where(eq(products.id, input.productId));
      if (state?.sourceRevision !== input.sourceRevision) return 'conflict';

      const key = { entityType: 'Product', entityId: input.productId, locale: 'en', field: input.field };
      const [current] = await tx
        .select()
        .from(translationOverrides)
        .where(
          and(
            eq(translationOverrides.entityType, key.entityType),
            eq(translationOverrides.entityId, key.entityId),
            eq(translationOverrides.locale, key.locale),
            eq(translationOverrides.field, key.field)
          )
        );
      if ((current?.revision ?? null) !== input.expectedRevision) return 'conflict';
      if (input.value === null && !current?.value) return 'saved';

      let value = input.value;
      if (value !== null) {
        try {
          if (!source.trim() || !value.trim()) return 'invalid';
          if (input.field === 'description') {
            assertProductTranslationDocument(source, value);
          } else {
            value = validateTranslationText(source, value, input.field);
          }
        } catch {
          return 'invalid';
        }
      }
      // A cleared row retains its revision so an editor that saw an absent row cannot recreate it.
      const update = {
        sourceHash: input.sourceHash,
        sourceRevision: BigInt(state.sourceRevision),
        value,
        revision: (current?.revision ?? 0) + 1,
        updatedAt: new Date(),
      };
      await tx
        .insert(translationOverrides)
        .values({ ...key, ...update })
        .onConflictDoUpdate({
          target: [
            translationOverrides.entityType,
            translationOverrides.entityId,
            translationOverrides.locale,
            translationOverrides.field,
          ],
          set: update,
        });
      return 'saved';
    });
  }

  /**
   * 실패한 job의 retry 조회·등록과 최신 translation intent 포인터 갱신을
   * Product-first 잠금 안 같은 commit에 저장한다. 최신 intent가 previousJob을
   * 가리키지 않으면 포인터는 옮기지 않고 retry만 등록한다.
   */
  async createRetryJob(previousJobId: string): Promise<TranslationJobEntity> {
    return this.db.transaction(async tx => {
      const [owner] = await tx
        .select({ productId: productContentSyncIntents.productId })
        .from(productContentSyncIntents)
        .where(eq(productContentSyncIntents.translationJobId, previousJobId));
      let latest: typeof productContentSyncIntents.$inferSelect | undefined;
      if (owner) {
        await lockProductSource(tx, owner.productId);
        [latest] = await tx
          .select()
          .from(productContentSyncIntents)
          .where(
            and(
              eq(productContentSyncIntents.productId, owner.productId),
              eq(productContentSyncIntents.kind, 'translation')
            )
          )
          .orderBy(desc(productContentSyncIntents.sourceRevision))
          .limit(1)
          .for('update');
      }
      const retry = await PostgresqlTranslationJobRepository.findOrCreateRetryJob(
        tx,
        previousJobId,
        ({ entityType, entityId }) =>
          entityType === 'Product'
            ? this.findIntentLinkedRetryId(tx, entityId, previousJobId)
            : Promise.resolve(undefined)
      );
      if (!latest || latest.translationJobId !== previousJobId || latest.status === 'superseded') return retry;
      if (retry.entityType !== 'Product' || retry.entityId !== latest.productId)
        throw new Error('CONTENT_SYNC_RETRY_IDENTITY_INVALID');
      await tx
        .update(productContentSyncIntents)
        .set({ translationJobId: retry.id, status: 'pending', error: null, updatedAt: new Date() })
        .where(eq(productContentSyncIntents.id, latest.id));
      return retry;
    });
  }

  private async findIntentLinkedRetryId(tx: Tx, productId: string, previousJobId: string): Promise<string | undefined> {
    // The intent may already point to a later descendant of the original successor.
    const [retry] = await tx.execute<{ id: string }>(sql`
      with recursive retry_chain(id, first_retry_id) as (
        select job.id, job.id
        from ${translationJobs} as job
        where job.entity_type = 'Product' and job.entity_id = ${productId}
          and job.retry_of_job_id = ${previousJobId}
        union
        select job.id, retry_chain.first_retry_id
        from retry_chain
        join ${translationJobs} as job on job.retry_of_job_id = retry_chain.id
        where job.entity_type = 'Product' and job.entity_id = ${productId}
      )
      select retry_chain.first_retry_id as id
      from retry_chain
      join ${productContentSyncIntents} as intent on intent.translation_job_id = retry_chain.id
      where intent.product_id = ${productId} and intent.kind = 'translation'
      order by intent.source_revision desc
      limit 1
    `);
    return retry?.id;
  }

  private async readLocked(tx: Tx, request: TranslationSourceRequest): Promise<TranslationSourceSnapshot> {
    const fields = translationFields(request);
    const values: TranslationSourceSnapshot['values'] = [];
    const featureArchiveRevisions: Array<[string, number]> = [];
    let productContext: TranslationSourceSnapshot['product'];
    const append = (
      entityType: TranslationSourceRequest['entityType'],
      entityId: string,
      field: string,
      value: string | null
    ) => {
      values.push({ entityType, entityId, field, value: value ?? '' });
    };
    if (request.entityType === 'Product') {
      const product = await lockProductSource(tx, request.entityId);
      if (fields.includes('features'))
        productContext = { name: product.name, summary: product.summary, description: product.description ?? '' };
      for (const field of fields) {
        if (field === 'features') {
          const features = await tx
            .select()
            .from(productFeatures)
            .where(and(eq(productFeatures.productId, product.id), activeProductFeature))
            .orderBy(asc(productFeatures.id));
          for (const feature of features) {
            if (feature.lastArchiveRevision !== null)
              featureArchiveRevisions.push([feature.id, feature.lastArchiveRevision]);
            append('ProductFeature', feature.id, 'name', feature.name);
            append('ProductFeature', feature.id, 'summary', feature.summary);
          }
        } else {
          if (field !== 'name' && field !== 'summary' && field !== 'description')
            throw new Error('Invalid Product field');
          append('Product', product.id, field, product[field]);
        }
      }
    } else if (request.entityType === 'ProductFeature') {
      // Discover the owner without locking the child: every child writer uses Product-first order.
      const [owner] = await tx
        .select({ productId: productFeatures.productId })
        .from(productFeatures)
        .where(eq(productFeatures.id, request.entityId));
      if (!owner) throw new Error('ProductFeature source not found');
      await lockProductSource(tx, owner.productId);
      const [feature] = await tx.select().from(productFeatures).where(eq(productFeatures.id, request.entityId));
      if (!feature || feature.productId !== owner.productId) throw new Error('ProductFeature source changed owner');
      if (feature.archivedAt) {
        return { ...request, archived: true, values: [], sourceHash: computeSourceHash('archived') };
      }
      if (feature.lastArchiveRevision !== null) featureArchiveRevisions.push([feature.id, feature.lastArchiveRevision]);
      for (const field of fields) {
        if (field !== 'name' && field !== 'summary') throw new Error('Invalid ProductFeature field');
        append('ProductFeature', feature.id, field, feature[field]);
      }
    } else {
      const [magazine] = await tx.select().from(magazines).where(eq(magazines.id, request.entityId)).for('update');
      if (!magazine) throw new Error('Magazine source not found');
      for (const field of fields) {
        if (field !== 'title' && field !== 'summary' && field !== 'content') throw new Error('Invalid Magazine field');
        append('Magazine', magazine.id, field, magazine[field]);
      }
    }
    values.sort((a, b) =>
      JSON.stringify([a.entityType, a.entityId, a.field]).localeCompare(
        JSON.stringify([b.entityType, b.entityId, b.field])
      )
    );
    return {
      ...request,
      ...(productContext ? { product: productContext } : {}),
      sourceHash: computeSourceHash(
        JSON.stringify({
          values,
          product: productContext,
          ...(featureArchiveRevisions.length ? { featureArchiveRevisions } : {}),
        })
      ),
      values,
    };
  }

  commit(input: TranslationCommit): Promise<TranslationCommitResult> {
    const committed = this.db.transaction(async (tx): Promise<TranslationCommitResult> => {
      await tx.execute(sql`set local statement_timeout = '15s'`);
      // Lock source before job, matching Apply and all Product source writers.
      const current = await this.readLocked(tx, input.snapshot);
      const [job] = await tx.select().from(translationJobs).where(eq(translationJobs.id, input.jobId)).for('update');
      if (
        !job ||
        job.status !== 'in_progress' ||
        job.leaseToken !== input.leaseToken ||
        !job.leaseUntil ||
        job.leaseUntil <= new Date(Date.now() + JOB_COMMIT_MARGIN_MS) ||
        input.signal?.aborted ||
        (input.deadline && input.deadline.getTime() - Date.now() < JOB_COMMIT_MARGIN_MS)
      )
        return 'lease_lost';
      if (
        job.entityType !== current.entityType ||
        job.entityId !== current.entityId ||
        job.locale !== 'en' ||
        JSON.stringify(translationFields({ ...current, fields: job.fields })) !==
          JSON.stringify(translationFields(current))
      ) {
        throw new Error('Translation job and source snapshot disagree');
      }
      if (current.archived || input.snapshot.archived || current.sourceHash !== input.snapshot.sourceHash) {
        await tx
          .update(translationJobs)
          .set({
            status: 'superseded',
            message: '원문이 변경되어 번역 결과를 폐기했습니다.',
            error: null,
            updatedAt: new Date(),
          })
          .where(eq(translationJobs.id, job.id));
        return 'superseded';
      }
      const { model, promptVersion, rows: resultRows } = input;
      if (!model?.trim() || !promptVersion?.trim() || resultRows?.length !== current.values.length) {
        throw new Error('Incomplete translation commit');
      }
      const key = (row: { entityType: string; entityId: string; field: string }) =>
        JSON.stringify([row.entityType, row.entityId, row.field]);
      const rows = new Map(resultRows.map(row => [key(row), row]));
      if (rows.size !== resultRows.length) throw new Error('Duplicate translation commit row');
      const writes = current.values.map(source => {
        const row = rows.get(key(source));
        if (
          !row ||
          row.locale !== 'en' ||
          typeof row.value !== 'string' ||
          (source.value.trim() ? !row.value.trim() : row.value !== '')
        )
          throw new Error('Incomplete translation value');
        return {
          ...row,
          sourceHash: computeSourceHash(source.value, source.field),
          model,
          promptVersion,
        };
      });
      if (writes.length)
        await tx
          .insert(translations)
          .values(writes)
          .onConflictDoUpdate({
            target: [translations.entityType, translations.entityId, translations.locale, translations.field],
            set: {
              value: sql`excluded.value`,
              sourceHash: sql`excluded.source_hash`,
              model: sql`excluded.model`,
              promptVersion: sql`excluded.prompt_version`,
              updatedAt: new Date(),
            },
          });
      const completed = await tx
        .update(translationJobs)
        .set({
          status: 'completed',
          sourceHash: current.sourceHash,
          model: input.model,
          promptVersion: input.promptVersion,
          message: '영문 번역이 완료되었습니다.',
          error: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(translationJobs.id, job.id),
            eq(translationJobs.leaseToken, input.leaseToken),
            eq(translationJobs.status, 'in_progress'),
            gt(translationJobs.leaseUntil, sql`clock_timestamp() at time zone 'UTC'`),
            input.deadline ? sql`clock_timestamp() < ${input.deadline.toISOString()}::timestamptz` : undefined
          )
        )
        .returning({ id: translationJobs.id });
      if (!completed.length || input.signal?.aborted) throw new Error('Translation attempt expired during commit');
      await tx
        .update(productContentSyncIntents)
        .set({ status: 'completed', attemptCount: job.attemptCount, error: null, updatedAt: new Date() })
        .where(
          and(
            eq(productContentSyncIntents.translationJobId, job.id),
            inArray(productContentSyncIntents.status, ['pending', 'in_progress', 'failed'])
          )
        );
      if (isProductBundle(current)) await this.replaceFailedSyncTranslation(tx, job);
      return 'completed';
    });
    return committed.catch(rethrowJobStorageError);
  }

  /** The caller holds the Product lock, so the completed job covers the newest registered source. */
  private async replaceFailedSyncTranslation(tx: Tx, completed: typeof translationJobs.$inferSelect): Promise<void> {
    const [latest] = await tx
      .select({ id: productContentSyncIntents.id, jobStatus: translationJobs.status })
      .from(productContentSyncIntents)
      .innerJoin(translationJobs, eq(translationJobs.id, productContentSyncIntents.translationJobId))
      .where(
        and(
          eq(productContentSyncIntents.productId, completed.entityId),
          eq(productContentSyncIntents.kind, 'translation')
        )
      )
      .orderBy(desc(productContentSyncIntents.sourceRevision))
      .limit(1);
    if (latest?.jobStatus !== 'failed' && latest?.jobStatus !== 'superseded') return;
    await tx
      .update(productContentSyncIntents)
      .set({
        status: 'completed',
        translationJobId: completed.id,
        attemptCount: completed.attemptCount,
        error: null,
        updatedAt: new Date(),
      })
      .where(eq(productContentSyncIntents.id, latest.id));
  }
}
