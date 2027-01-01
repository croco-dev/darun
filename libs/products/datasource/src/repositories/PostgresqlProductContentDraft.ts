import {
  dropCurrentProductName,
  Product,
  productContentDraftConflict,
  productDescriptionStaleCandidate,
  productInvalidArgs,
  readReviewableProductDescriptionCandidate,
} from '@darun/products-domain';
import { getProductInfoLengthError, splitProductUsageConditions } from '@darun/products-domain/info';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, eq, gt } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { randomUUID } from 'node:crypto';
import { productContentDrafts } from '../entities/ProductContentDraftSchema';
import {
  productContentHistory,
  productContentSnapshot,
  type ProductContentSnapshot,
} from '../entities/ProductContentHistorySchema';
import { products } from '../entities/ProductSchema';
import { appendProtectedBlock } from './PostgresqlProductContentHistory';
import { productDescriptionCandidateReader } from './PostgresqlProductDescriptionApplyStore';
import { beginProductContentWrite } from './productContentSync';
import { lockProductSource, type ProductSourceTransaction } from './productSourceMutex';

type DraftTarget = { productId: string; expectedDraftVersion: string | null };
type DraftEdit = DraftTarget & { expectedRevision: bigint; editorId: string };
type DraftRow = typeof productContentDrafts.$inferSelect;
type ProductRow = typeof products.$inferSelect;

/** Links or screenshots also raise the content revision, but leave the text a draft was based on. */
async function draftOnCurrentText(
  db: Drizzle | ProductSourceTransaction,
  product: ProductRow,
  draft: DraftRow
): Promise<DraftRow> {
  if (draft.baseRevision === product.contentRevision) return draft;
  const [textChange] = await db
    .select({ revision: productContentHistory.revision })
    .from(productContentHistory)
    .where(and(eq(productContentHistory.productId, product.id), gt(productContentHistory.revision, draft.baseRevision)))
    .limit(1);
  return textChange ? draft : { ...draft, baseRevision: product.contentRevision };
}

function editableContent(product: ProductContentSnapshot) {
  const { body, block } = splitProductUsageConditions(product.description ?? '');
  return {
    ...productContentSnapshot(product),
    description: product.description === null ? null : body,
    usageConditionsHtml: block,
  };
}

function draftView(product: ProductRow, draft: DraftRow) {
  const { candidateConditions } = draft;
  return {
    ...draft,
    usageConditionsHtml: candidateConditions?.html ?? editableContent(product).usageConditionsHtml,
    usageConditionsChanged:
      candidateConditions !== null && candidateConditions.revision !== (product.usageConditions?.revision ?? null),
  };
}

function descriptionToPublish(description: string | null, block: string) {
  if (description?.includes('darun:product-usage-conditions:v1')) {
    throw productInvalidArgs('사용 조건은 전용 편집 화면에서 수정해 주세요.');
  }
  if (!block) return description;
  const combined = appendProtectedBlock(description ?? '', block);
  if (combined === null) throw productInvalidArgs('사용 조건을 보존할 수 있도록 본문 HTML을 확인해 주세요.');
  return combined;
}

async function lockDraft(tx: ProductSourceTransaction, target: DraftTarget) {
  const product = await lockProductSource(tx, target.productId);
  if (!product.publishedAt) throw productInvalidArgs('발행된 상품의 수정본만 관리할 수 있습니다.');
  const [draft] = await tx.select().from(productContentDrafts).where(eq(productContentDrafts.productId, product.id));
  if ((draft?.draftVersion ?? null) !== target.expectedDraftVersion) throw productContentDraftConflict();
  return { product, draft: draft && (await draftOnCurrentText(tx, product, draft)) };
}

async function saveDraft(
  tx: ProductSourceTransaction,
  input: DraftEdit,
  content: ProductContentSnapshot,
  candidateConditions: DraftRow['candidateConditions']
) {
  if (!content.name.trim()) throw productInvalidArgs('서비스 이름을 입력해 주세요.');
  const invalid =
    getProductInfoLengthError('name', content.name) ?? getProductInfoLengthError('summary', content.summary);
  if (invalid) throw productInvalidArgs(invalid);
  const values = {
    ...productContentSnapshot(content),
    candidateConditions,
    baseRevision: input.expectedRevision,
    draftVersion: randomUUID(),
    editorId: input.editorId,
    updatedAt: new Date(),
  };
  const [draft] = await tx
    .insert(productContentDrafts)
    .values({ productId: input.productId, ...values })
    .onConflictDoUpdate({ target: productContentDrafts.productId, set: values })
    .returning();
  if (!draft) throw new Error('Could not save product content draft');
  return draft;
}

@Service()
export class PostgresqlProductContentDraft {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async get(slug: string) {
    const [row] = await this.db
      .select({ product: products, draft: productContentDrafts })
      .from(products)
      .leftJoin(productContentDrafts, eq(productContentDrafts.productId, products.id))
      .where(eq(products.slug, slug));
    if (!row) return null;
    const { product, draft } = row;
    return {
      productId: product.id,
      enabled: product.publishedAt !== null,
      revision: product.contentRevision,
      current: editableContent(product),
      draft: draft && draftView(product, await draftOnCurrentText(this.db, product, draft)),
    };
  }

  save(input: DraftEdit, content: ProductContentSnapshot) {
    return this.db.transaction(async tx => {
      const { product, draft } = await lockDraft(tx, input);
      if (product.contentRevision !== input.expectedRevision) throw productContentDraftConflict();
      const candidateConditions = draft?.candidateConditions ?? null;
      descriptionToPublish(
        content.description,
        candidateConditions?.html ?? editableContent(product).usageConditionsHtml
      );
      return draftView(product, await saveDraft(tx, input, content, candidateConditions));
    });
  }

  importCandidate(input: DraftEdit & { jobId: string }) {
    return this.db.transaction(async tx => {
      const { product, draft } = await lockDraft(tx, input);
      if (
        product.contentRevision !== input.expectedRevision ||
        (draft && draft.baseRevision !== input.expectedRevision)
      ) {
        throw productContentDraftConflict();
      }
      const { job, candidateHtml } = await readReviewableProductDescriptionCandidate(
        productDescriptionCandidateReader(tx),
        product.id,
        input.jobId
      );
      if (candidateHtml === null) throw productDescriptionStaleCandidate();
      const { body: description, block } = splitProductUsageConditions(candidateHtml);
      descriptionToPublish(description, block);
      return draftView(
        product,
        await saveDraft(
          tx,
          input,
          { ...(draft ?? product), description },
          { revision: job.usageConditions?.revision ?? null, html: block }
        )
      );
    });
  }

  async discard(input: DraftTarget) {
    return this.db.transaction(async tx => {
      const { draft } = await lockDraft(tx, input);
      if (!draft) throw productContentDraftConflict();
      await tx.delete(productContentDrafts).where(eq(productContentDrafts.productId, input.productId));
      return true;
    });
  }

  publish(input: DraftEdit) {
    return this.db.transaction(async tx => {
      const { product, draft } = await lockDraft(tx, input);
      if (
        !draft ||
        draft.baseRevision !== input.expectedRevision ||
        product.contentRevision !== input.expectedRevision
      ) {
        throw productContentDraftConflict();
      }
      const reviewed = draftView(product, draft);
      if (reviewed.usageConditionsChanged) {
        throw productInvalidArgs('사용 조건이 바뀌었습니다. 최신 조건으로 생성한 후보를 수정본에 가져와 주세요.');
      }
      const content = productContentSnapshot(draft);
      content.description = descriptionToPublish(content.description, reviewed.usageConditionsHtml);
      const finish = await beginProductContentWrite(tx, product.id, { reason: 'MANUAL', editorId: input.editorId });
      const [updated] = await tx
        .update(products)
        .set({ ...content, previousNames: dropCurrentProductName(product.previousNames, content.name) })
        .where(eq(products.id, product.id))
        .returning()
        .catch(() => {
          throw new Error('Could not publish product content draft');
        });
      if (!updated) throw new Error('Could not publish product content draft');
      const checkpoint = await finish();
      await tx.delete(productContentDrafts).where(eq(productContentDrafts.productId, product.id));
      return new Product({
        ...updated,
        publishedAt: updated.publishedAt ?? undefined,
        updatedAt: checkpoint?.updatedAt ?? updated.updatedAt ?? undefined,
        ownedCompanyId: updated.ownedCompanyId ?? undefined,
      });
    });
  }
}
