import { Inject, Service, Token } from 'typedi';
import type { Product } from '../entities/Product';
import type { ProductDescriptionJobEntity } from '../entities/ProductDescriptionJobEntity';
import { productDescriptionStaleCandidate } from '../errors/productDescriptionError';
import { ProductError, productContentDraftRequired, productInvalidArgs, productNotFound } from '../errors/productError';
import type {
  AssembledProductDescriptionEvidence,
  ProductDescriptionEvidenceDefaults,
  ProductDescriptionEvidenceSelection,
} from '../services/ProductDescriptionEvidenceProjector';

export interface ProductDescriptionApplyTransaction {
  run<T>(work: (store: ProductDescriptionApplySession) => Promise<T>): Promise<T>;
}

/** A session is owned by one transaction, never shared between requests. */
export interface ProductDescriptionApplySession {
  findJob(jobId: string, lock: boolean): Promise<ProductDescriptionJobEntity | null>;
  findLockedProduct(productId: string): Promise<Product | null>;
  assembleLocked(
    productId: string,
    selection?: ProductDescriptionEvidenceSelection,
    defaults?: ProductDescriptionEvidenceDefaults
  ): Promise<AssembledProductDescriptionEvidence>;
  applyLocked(input: { productId: string; candidateHtml: string; editorId?: string }): Promise<Product>;
  markAppliedLocked(jobId: string, appliedAt: Date): Promise<ProductDescriptionJobEntity>;
}

export interface ProductDescriptionApplyStore {
  transaction: ProductDescriptionApplyTransaction;
}

export const ProductDescriptionApplyStoreToken = new Token<ProductDescriptionApplyStore>(
  'ProductDescriptionApplyStore'
);

export type ApplyProductDescriptionCandidateResult = {
  product: Product;
  job: ProductDescriptionJobEntity;
  alreadyApplied: boolean;
};

function matchesCandidate(snapshot: AssembledProductDescriptionEvidence, job: ProductDescriptionJobEntity) {
  const evidenceMatches =
    job.evidenceHashVersion === 'v2'
      ? snapshot.evidenceHash === job.evidenceHash
      : job.evidenceHashVersion == null &&
        !snapshot.evidence.items.some(item => item.kind === 'link') &&
        snapshot.legacyEvidenceHash === job.evidenceHash;
  return (
    evidenceMatches &&
    snapshot.baseDescriptionHash === job.baseDescriptionHash &&
    snapshot.usageConditions?.revision === job.usageConditions?.revision
  );
}

export async function readReviewableProductDescriptionCandidate(
  store: Pick<ProductDescriptionApplySession, 'findJob' | 'assembleLocked'>,
  productId: string,
  jobId: string
) {
  const job = await store.findJob(jobId, true);
  if (!job || job.productId !== productId) throw productDescriptionStaleCandidate();
  if (job.appliedAt) return { job, candidateHtml: null };
  if (job.status !== 'completed' || !job.candidateHtml) {
    throw productInvalidArgs('적용 가능한 완료된 AI 소개 초안이 존재하지 않습니다.');
  }
  const snapshot = await store.assembleLocked(productId, job.evidenceSelection ?? undefined).catch((error: unknown) => {
    if (
      job.evidenceSelection != null &&
      error instanceof Error &&
      'code' in error &&
      error.code === ProductError.InvalidArgs
    ) {
      throw productDescriptionStaleCandidate();
    }
    throw error;
  });
  if (matchesCandidate(snapshot, job)) return { job, candidateHtml: job.candidateHtml };
  // The job does not record which default rule picked its evidence.
  const capFirst = job.evidenceSelection == null ? await store.assembleLocked(productId, undefined, 'cap-first') : null;
  if (!capFirst || !matchesCandidate(capFirst, job)) throw productDescriptionStaleCandidate();
  return { job, candidateHtml: job.candidateHtml };
}

@Service()
export class ApplyProductDescriptionCandidate {
  constructor(@Inject(ProductDescriptionApplyStoreToken) private readonly applyStore: ProductDescriptionApplyStore) {}

  async execute({
    jobId,
    editorId,
    requireDraftForPublishedContent = false,
  }: {
    jobId: string;
    editorId?: string;
    requireDraftForPublishedContent?: boolean;
  }): Promise<ApplyProductDescriptionCandidateResult> {
    return this.applyStore.transaction.run(async store => {
      // The first read discovers the owner only. Revalidate the job after locking Product.
      const discovered = await store.findJob(jobId, false);
      if (!discovered) throw new Error(`존재하지 않는 AI 소개 생성 작업입니다: ${jobId}`);
      const product = await store.findLockedProduct(discovered.productId);
      if (!product) throw productNotFound();
      const { job, candidateHtml } = await readReviewableProductDescriptionCandidate(store, product.id, jobId);
      if (candidateHtml === null) return { product, job, alreadyApplied: true };
      if (requireDraftForPublishedContent && product.publishedAt) throw productContentDraftRequired();
      const updatedProduct = await store.applyLocked({
        productId: product.id,
        candidateHtml,
        editorId,
      });
      const updatedJob = await store.markAppliedLocked(job.id, new Date());
      return { product: updatedProduct, job: updatedJob, alreadyApplied: false };
    });
  }
}
