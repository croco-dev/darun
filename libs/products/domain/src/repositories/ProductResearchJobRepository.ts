import { Token } from 'typedi';
import type {
  ProductResearchJobEntity,
  ProductResearchSearchSnapshot,
  ProductResearchSupplement,
  ProductResearchSupplementResult,
} from '../entities/ProductResearchJobEntity';

export const ProductResearchJobRepositoryToken = new Token<ProductResearchJobRepository>(
  'ProductResearchJobRepository'
);

export type ClaimProductResearchJobResult =
  | { claimed: true; job: ProductResearchJobEntity }
  | { claimed: false; job: ProductResearchJobEntity | null };

export type RecoverableProductResearchJob = Pick<
  ProductResearchJobEntity,
  'id' | 'status' | 'leaseUntil' | 'attemptCount'
>;

export type ProductResearchJobCursor = {
  researchCreatedAt: string;
  researchJobId: string;
};

export type ProductResearchJobSummary = Pick<
  ProductResearchJobEntity,
  'id' | 'officialUrl' | 'status' | 'createdAt'
> & {
  cursor: ProductResearchJobCursor;
};

export interface ProductResearchJobRepository {
  findById(id: string): Promise<ProductResearchJobEntity | null>;
  listSummaries(input: { limit: number; after?: ProductResearchJobCursor }): Promise<ProductResearchJobSummary[]>;
  findByRequestKey(requestKey: string): Promise<ProductResearchJobEntity | null>;
  findByProductId(productId: string): Promise<ProductResearchJobEntity | null>;
  listSupplements(parentJobId: string): Promise<ProductResearchJobEntity[]>;
  createSupplement(input: {
    parentJobId: string;
    requestKey: string;
    question: string;
  }): Promise<ProductResearchJobEntity>;
  setSupplementAcceptance(input: {
    parentJobId: string;
    id: string;
    accepted: boolean;
  }): Promise<ProductResearchJobEntity>;
  createPendingJob(input: {
    requestKey: string;
    officialUrl: string;
    retryOfJobId?: string;
    refreshProductId?: string;
  }): Promise<ProductResearchJobEntity>;
  saveSearchSnapshot(input: {
    jobId: string;
    leaseToken: string;
    snapshot: ProductResearchSearchSnapshot;
    commitBefore?: Date;
  }): Promise<boolean>;
  saveSupplementSearches(input: {
    jobId: string;
    leaseToken: string;
    searches: ProductResearchSupplement['searches'];
    commitBefore?: Date;
  }): Promise<boolean>;
  claimJob(input: { jobId: string; leaseToken: string; leaseUntil: Date }): Promise<ClaimProductResearchJobResult>;
  completeJob(input: {
    jobId: string;
    leaseToken: string;
    commitBefore?: Date;
    result: NonNullable<ProductResearchJobEntity['result']> | ProductResearchSupplementResult;
    sourceSnapshotHash: string;
    promptVersion: string;
    model: string;
  }): Promise<ProductResearchJobEntity | null>;
  failJob(input: {
    jobId: string;
    leaseToken: string;
    errorCode: NonNullable<ProductResearchJobEntity['errorCode']>;
    errorMessage: string;
  }): Promise<ProductResearchJobEntity | null>;
  retryJobLease(input: {
    jobId: string;
    leaseToken: string;
    errorCode: NonNullable<ProductResearchJobEntity['errorCode']>;
    errorMessage: string;
  }): Promise<ProductResearchJobEntity | null>;
  /** Reserve up to 25 due jobs with SKIP LOCKED; commit before sending SQS. */
  findRecoverableJobs(input: { now: Date; limit?: number }): Promise<ProductResearchJobEntity[]>;
}
