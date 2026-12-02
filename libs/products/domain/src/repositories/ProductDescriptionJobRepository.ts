import { Token } from 'typedi';
import type {
  ProductDescriptionJobEntity,
  ProductDescriptionJobSummary,
  ProductDescriptionJobStatus,
} from '../entities/ProductDescriptionJobEntity';
import type {
  ProductDescriptionEvidenceSelection,
  ProductDescriptionReviewSnapshot,
} from '../services/ProductDescriptionEvidenceProjector';
import type { ProductUsageConditionsSnapshot } from '../services/ProductUsageConditions';

export const ProductDescriptionJobRepositoryToken = new Token<ProductDescriptionJobRepository>(
  'ProductDescriptionJobRepository'
);

export type UpdateProductDescriptionJobOptions = {
  commitBefore?: Date;
  message?: string | null;
  error?: string | null;
  evidenceHash?: string | null;
  evidenceHashVersion?: string | null;
  baseDescriptionHash?: string | null;
  candidateDocument?: string | null;
  candidateHtml?: string | null;
  reviewSnapshot?: ProductDescriptionReviewSnapshot | null;
  usageConditions?: ProductUsageConditionsSnapshot | null;
  writerModel?: string | null;
  reviewerModel?: string | null;
  writerPromptVersion?: string | null;
  reviewerPromptVersion?: string | null;
  rendererVersion?: string | null;
  appliedAt?: Date | null;
};

export interface ProductDescriptionJobRepository {
  createJob(job: {
    productId: string;
    evidenceSelection?: ProductDescriptionEvidenceSelection;
    requestKey?: string;
    retryOfJobId?: string;
    status?: ProductDescriptionJobStatus;
    message?: string;
    evidenceHash?: string;
    baseDescriptionHash?: string;
  }): Promise<ProductDescriptionJobEntity>;

  findJobById(id: string): Promise<ProductDescriptionJobEntity | null>;

  /** Load only HTML, batching concurrent field reads without caching across requests. */
  findCandidateHtmlByJobId(id: string): Promise<string | null>;

  /** Atomically claim a due pending or expired attempt, or fail an exhausted logical job. */
  claimJobLease(input: {
    jobId: string;
    leaseToken: string;
    leaseUntil: Date;
  }): Promise<ProductDescriptionJobEntity | null>;

  /** Candidate payload and terminal status are written by the same fenced statement. */
  completeJobLease(
    jobId: string,
    leaseToken: string,
    nextStatus: Extract<ProductDescriptionJobStatus, 'completed' | 'failed' | 'superseded'>,
    options?: UpdateProductDescriptionJobOptions
  ): Promise<ProductDescriptionJobEntity | null>;

  retryJobLease(jobId: string, leaseToken: string, error: string): Promise<ProductDescriptionJobEntity | null>;

  /** Reserve up to 25 due jobs with SKIP LOCKED; commit before sending SQS. */
  findRecoverableJobs(input: { now: Date; limit?: number }): Promise<ProductDescriptionJobEntity[]>;

  findJobs(options?: {
    status?: ProductDescriptionJobStatus;
    limit?: number;
    offset?: number;
  }): Promise<ProductDescriptionJobSummary[]>;

  findJobPage(options: {
    status?: ProductDescriptionJobStatus;
    limit: number;
    after?: { createdAt: string; id: string };
  }): Promise<{
    jobs: ProductDescriptionJobSummary[];
    next?: { createdAt: string; id: string };
  }>;
}
