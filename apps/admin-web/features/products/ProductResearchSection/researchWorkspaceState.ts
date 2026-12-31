import {
  PRODUCT_RESEARCH_FEATURE_AVAILABILITY_PROMPT_VERSION,
  PRODUCT_RESEARCH_FEATURE_CONDITIONS_PROMPT_VERSION,
  PRODUCT_RESEARCH_SOURCE_COMPARISON_PROMPT_VERSION,
  normalizeReviewedResearchUrl,
} from '@darun/products-domain/research';

export type ResearchWorkspaceFeatureDraft = {
  name: string;
  summary: string;
  emoji: string;
  excluded?: boolean;
  scopeReviewed?: boolean;
  comparisonReviewed?: boolean;
};

export type ResearchWorkspaceReviewDraft = {
  name: string;
  slug: string;
  summary: string;
  logoUrl: string;
  officialUrl: string;
  categoryIds: string[];
  features: ResearchWorkspaceFeatureDraft[];
  tags: string[];
};

export type PendingResearchRequest = {
  kind: 'request' | 'retry';
  requestId: string;
  officialUrl: string;
  jobId: string | null;
};

export type ResearchWorkspacePersistedState = {
  version: 1;
  requestId: string;
  pendingResearch?: PendingResearchRequest;
  officialUrl: string;
  jobId: string | null;
  review: ResearchWorkspaceReviewDraft;
  prefilledJobId: string | null;
  logoFileName: string | null;
  uploadedLogoUrl: string | null;
  materializedSlug: string | null;
  supplementQuestion?: string;
  /** Same-question supplements that existed when the question was sent. Only a later one proves it was received. */
  supplementSentAfter?: string[];
};

export const RESEARCH_WORKSPACE_STORAGE_KEY = 'darun:admin:product-research-workspace:v1';
export const RESEARCH_WORKSPACE_DEFAULT_REVIEW: ResearchWorkspaceReviewDraft = {
  name: '',
  slug: '',
  summary: '',
  logoUrl: '',
  officialUrl: '',
  categoryIds: [],
  features: [],
  tags: [],
};

type ReviewPrefillSource = {
  name?: { value?: string | null } | null;
  suggestedSlug?: string | null;
  summary?: { value?: string | null } | null;
  features?: Array<{
    name?: string | null;
    summary?: string | null;
    emoji?: string | null;
    anchors?: Array<{ productScope?: string | null }>;
    sourceComparisons?: { kind: string }[] | null;
  }> | null;
  tags?: string[] | null;
};

export function needsFeatureProductReview(anchors: ReadonlyArray<{ productScope?: string | null }> = []): boolean {
  return (
    anchors.some(anchor => anchor.productScope === 'UNCONFIRMED') &&
    !anchors.some(anchor => anchor.productScope === 'TARGET')
  );
}

export function expectsFeatureSourceComparisons(promptVersion: string | undefined): boolean {
  return (
    promptVersion === PRODUCT_RESEARCH_SOURCE_COMPARISON_PROMPT_VERSION ||
    promptVersion === PRODUCT_RESEARCH_FEATURE_AVAILABILITY_PROMPT_VERSION
  );
}

export function expectsFeatureConditions(promptVersion: string | undefined): boolean {
  return (
    expectsFeatureSourceComparisons(promptVersion) ||
    promptVersion === PRODUCT_RESEARCH_FEATURE_CONDITIONS_PROMPT_VERSION
  );
}

export function createInitialWorkspaceReview(officialUrl = ''): ResearchWorkspaceReviewDraft {
  return { ...RESEARCH_WORKSPACE_DEFAULT_REVIEW, officialUrl, features: [], tags: [], categoryIds: [] };
}

export function createInitialWorkspaceState(requestId: string): ResearchWorkspacePersistedState {
  return {
    version: 1,
    requestId,
    officialUrl: '',
    jobId: null,
    review: createInitialWorkspaceReview(),
    prefilledJobId: null,
    logoFileName: null,
    uploadedLogoUrl: null,
    materializedSlug: null,
  };
}

export function prefillReviewFromResult(
  previous: ResearchWorkspaceReviewDraft,
  result: ReviewPrefillSource,
  officialUrl: string,
  alreadyPrefilled = false
): ResearchWorkspaceReviewDraft {
  if (alreadyPrefilled) return previous;
  const name = previous.name.trim() ? previous.name : (result.name?.value ?? '');
  const slug = previous.slug.trim() ? previous.slug : (result.suggestedSlug ?? '');
  const summary = previous.summary.trim() ? previous.summary : (result.summary?.value ?? '');
  const features =
    previous.features.length > 0
      ? previous.features
      : ((result.features ?? []).map(feature => ({
          name: feature.name ?? '',
          summary: feature.summary ?? '',
          emoji: feature.emoji ?? '✨',
          ...(needsFeatureProductReview(feature.anchors) || feature.sourceComparisons?.length
            ? { excluded: true }
            : {}),
        })) as ResearchWorkspaceFeatureDraft[]);
  const tags = previous.tags.length > 0 ? previous.tags : [...(result.tags ?? [])];
  return {
    ...previous,
    name,
    slug,
    summary,
    officialUrl: previous.officialUrl.trim() ? previous.officialUrl : officialUrl,
    features,
    tags,
  };
}

export function restoreReviewUrlScheme(
  review: ResearchWorkspaceReviewDraft,
  researchedUrl: string
): ResearchWorkspaceReviewDraft {
  const completed = normalizeReviewedResearchUrl(`https://${review.officialUrl.trim()}`);
  return completed === researchedUrl ? { ...review, officialUrl: researchedUrl } : review;
}

function isReviewDraft(value: unknown): value is ResearchWorkspaceReviewDraft {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.name === 'string' &&
    typeof candidate.slug === 'string' &&
    typeof candidate.summary === 'string' &&
    typeof candidate.logoUrl === 'string' &&
    typeof candidate.officialUrl === 'string' &&
    Array.isArray(candidate.categoryIds) &&
    Array.isArray(candidate.features) &&
    Array.isArray(candidate.tags)
  );
}

function parsePendingResearch(value: unknown, jobId: string | null): PendingResearchRequest | undefined {
  if (typeof value !== 'object' || value === null) return;
  const candidate = value as Partial<PendingResearchRequest>;
  if (
    (candidate.kind === 'request' || (candidate.kind === 'retry' && jobId !== null)) &&
    typeof candidate.requestId === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(candidate.requestId) &&
    typeof candidate.officialUrl === 'string' &&
    candidate.officialUrl.length > 0 &&
    candidate.jobId === jobId
  ) {
    return { kind: candidate.kind, requestId: candidate.requestId, officialUrl: candidate.officialUrl, jobId };
  }
}

export function parseWorkspaceState(raw: string | null): ResearchWorkspacePersistedState | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ResearchWorkspacePersistedState>;
    if (parsed.version !== 1 || typeof parsed.requestId !== 'string' || !parsed.requestId.trim()) {
      return null;
    }
    if (!isReviewDraft(parsed.review)) {
      return null;
    }
    const jobId = typeof parsed.jobId === 'string' ? parsed.jobId : null;
    const pendingResearch = parsePendingResearch(parsed.pendingResearch, jobId);
    return {
      version: 1,
      requestId: parsed.requestId,
      ...(pendingResearch ? { pendingResearch } : {}),
      officialUrl: typeof parsed.officialUrl === 'string' ? parsed.officialUrl : '',
      jobId,
      prefilledJobId: typeof parsed.prefilledJobId === 'string' ? parsed.prefilledJobId : null,
      review: {
        name: parsed.review.name,
        slug: parsed.review.slug,
        summary: parsed.review.summary,
        logoUrl: parsed.review.logoUrl,
        officialUrl: parsed.review.officialUrl,
        categoryIds: parsed.review.categoryIds.filter((id): id is string => typeof id === 'string'),
        features: parsed.review.features.filter(
          (feature): feature is ResearchWorkspaceFeatureDraft =>
            typeof feature === 'object' &&
            feature !== null &&
            typeof (feature as ResearchWorkspaceFeatureDraft).name === 'string' &&
            typeof (feature as ResearchWorkspaceFeatureDraft).summary === 'string'
        ),
        tags: parsed.review.tags.filter((tag): tag is string => typeof tag === 'string'),
      },
      logoFileName: typeof parsed.logoFileName === 'string' ? parsed.logoFileName : null,
      uploadedLogoUrl:
        typeof parsed.uploadedLogoUrl === 'string' && parsed.uploadedLogoUrl.trim()
          ? parsed.uploadedLogoUrl
          : typeof parsed.review.logoUrl === 'string' && parsed.review.logoUrl.startsWith('https://res.cloudinary.com/')
            ? parsed.review.logoUrl
            : null,
      materializedSlug: typeof parsed.materializedSlug === 'string' ? parsed.materializedSlug : null,
      ...(typeof parsed.supplementQuestion === 'string' && parsed.supplementQuestion
        ? { supplementQuestion: parsed.supplementQuestion }
        : {}),
      ...(Array.isArray(parsed.supplementSentAfter)
        ? { supplementSentAfter: parsed.supplementSentAfter.filter((id): id is string => typeof id === 'string') }
        : {}),
    };
  } catch {
    return null;
  }
}

export function newRequestId(): string {
  return crypto.randomUUID();
}

export function parseTagsInput(value: string): string[] {
  return [...new Set(value.split(',').filter(tag => tag.trim()))];
}

export type WorkspaceImageSelection =
  | { kind: 'file'; file: File; fileName: string }
  | { kind: 'missing-file'; fileName: string }
  | { kind: 'url'; logoUrl: string };

export function resolveLogoUrlForMaterialize(
  selection: WorkspaceImageSelection | null,
  uploadedLogoUrl: string | null
): string | null {
  if (selection?.kind === 'url') {
    return selection.logoUrl.trim() || null;
  }
  if (selection?.kind === 'file') {
    return uploadedLogoUrl?.trim() || null;
  }
  return null;
}

export function shouldStopResearchPolling(status: string | null | undefined): boolean {
  return status === 'completed' || status === 'failed';
}
