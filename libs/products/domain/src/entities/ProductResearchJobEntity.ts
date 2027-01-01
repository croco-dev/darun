import type { RawSearchSource } from '../services/ProductResearchSource';

export type ProductResearchJobStatus = 'pending' | 'in_progress' | 'completed' | 'failed';

export type ProductResearchDispatchStatus = 'QUEUED' | 'RETRY_REQUIRED' | 'DEDUPED';

export type ProductResearchStage = 'searching' | 'synthesizing';

export type ProductResearchFailureCode =
  | 'INVALID_URL'
  | 'SEARCH_NOT_CONFIGURED'
  | 'SEARCH_RATE_LIMITED'
  | 'SEARCH_UNAVAILABLE'
  | 'NO_USABLE_SOURCES'
  | 'LLM_UNAVAILABLE'
  | 'LLM_INVALID_REQUEST'
  | 'LLM_AUTHENTICATION_FAILED'
  | 'LLM_RESPONSE_REFUSED'
  | 'LLM_RESPONSE_INCOMPLETE'
  | 'LLM_STRUCTURED_OUTPUT_UNSUPPORTED'
  | 'INVALID_GENERATION'
  | 'RETRY_EXHAUSTED';

export type ProductResearchOmittedItem = 'CATEGORY' | 'TAG' | 'COMPANY' | 'ALTERNATIVE' | 'FEATURE';

export type ProductResearchWarning =
  | `OMITTED_${ProductResearchOmittedItem}:${number}`
  | 'PARTIAL_SEARCH_FAILURE'
  | 'NO_INPUT_HOST_SOURCES'
  | 'SPARSE_FACTS'
  | 'AMBIGUOUS_PRODUCT';

export type ResearchRelationToInput = 'INPUT_HOST_MATCH' | 'EXTERNAL';

export type ResearchEvidenceType = 'INPUT_HOST' | 'MULTIPLE_EXTERNAL' | 'SINGLE_EXTERNAL' | 'NONE';

export type ResearchSource = {
  id: string;
  title: string;
  url: string;
  hostname: string;
  snippet: string;
  extraSnippets: string[];
  relationToInput: ResearchRelationToInput;
};

export type ProductResearchSearchSnapshot = {
  sources: ResearchSource[];
  hash: string;
  partialSearchFailure: boolean;
};

export type ResearchAnchor = {
  sourceId: string;
  excerpt: string;
  productScope?: 'TARGET' | 'UNCONFIRMED';
};

export type ResearchFeatureSourceComparison = {
  kind: 'CONFLICT' | 'DIFFERENT_CONDITIONS' | 'NEEDS_REVIEW';
  anchors: [ResearchAnchor, ResearchAnchor];
};

export type ResearchFeatureAvailabilityStage = 'PLANNED' | 'LIMITED_BETA' | 'RELEASED' | 'REVIEW_REQUIRED';

export type ResearchFeatureAvailability = {
  stage: ResearchFeatureAvailabilityStage;
  anchor: ResearchAnchor;
  historicalAnchors?: ResearchAnchor[];
};

export type ProductResearchSupplementResult = {
  answer: string | null;
  unresolvedReason: string | null;
  anchors: ResearchAnchor[];
  sources: ResearchSource[];
};

export type ProductResearchSupplement = {
  parentJobId: string;
  parentSourceSnapshotHash: string;
  question: string;
  accepted: boolean;
  result: ProductResearchSupplementResult | null;
  searches: Array<Array<RawSearchSource & { passagesTruncated?: true }> | null>;
};

export type ResearchText = {
  value: string;
  anchors: ResearchAnchor[];
  evidenceType: ResearchEvidenceType;
};

export type ProductResearchFeature = {
  name: string;
  summary: string;
  emoji: string;
  anchors: ResearchAnchor[];
  scopeAnchors?: ResearchAnchor[];
  sourceComparisons?: ResearchFeatureSourceComparison[];
  availability?: ResearchFeatureAvailability;
  evidenceType: ResearchEvidenceType;
};

export type ProductResearchDraftV1 = {
  version: 1;
  originalUrl: string;
  identity: {
    name: ResearchText;
    suggestedSlug: string;
  };
  summary: ResearchText | null;
  categoryCandidates: Array<{
    categoryId: string;
    reason: string;
  }>;
  features: ProductResearchFeature[];
  heldFeatures?: ProductResearchFeature[];
  tags: string[];
  companyCandidate: { name: string; website?: string; anchors: ResearchAnchor[] } | null;
  alternativeCandidates: Array<{ name: string; website?: string; anchors: ResearchAnchor[] }>;
  sources: ResearchSource[];
  warnings: ProductResearchWarning[];
  sourceSnapshotHash: string;
  promptVersion: string;
  model: string;
};

export type ProductFeatureResearchChange = {
  proposal: number;
  featureId: string;
  before: { name: string; summary: string | null } | null;
  after: { name: string; summary: string };
  anchors: ResearchAnchor[];
};

export type ProductResearchJobEntity = {
  refreshProductId?: string | null;
  refreshContentRevision?: bigint | null;
  id: string;
  requestKey: string;
  officialUrl: string;
  status: ProductResearchJobStatus;
  stage: ProductResearchStage | null;
  errorCode: ProductResearchFailureCode | null;
  errorMessage: string | null;
  result: ProductResearchDraftV1 | null;
  searchSnapshot?: ProductResearchSearchSnapshot;
  supplement?: ProductResearchSupplement;
  sourceSnapshotHash: string | null;
  promptVersion: string | null;
  model: string | null;
  leaseToken: string | null;
  leaseUntil: Date | null;
  attemptCount: number;
  runNotBefore?: Date;
  nextDispatchAt?: Date;
  retryOfJobId?: string | null;
  dispatchStatus?: string;
  materializedProductId: string | null;
  appliedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export const PRODUCT_RESEARCH_DRAFT_VERSION = 1 as const;
