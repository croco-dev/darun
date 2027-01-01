'use client';

import { gql } from '@apollo/client';
import { useApolloClient, useLazyQuery, useMutation, useQuery } from '@apollo/client/react';
import {
  PRODUCT_RESEARCH_FEATURE_EMOJI_MAX_LENGTH,
  PRODUCT_RESEARCH_FEATURE_NAME_MAX_LENGTH,
  PRODUCT_RESEARCH_FEATURE_SUMMARY_MAX_LENGTH,
  PRODUCT_RESEARCH_MAX_TAGS,
  inspectReviewedResearchFeature,
  normalizeResearchCandidateUrl,
  normalizeResearchRequestUrl,
  normalizeResearchTags,
  normalizeReviewedResearchText,
  normalizeReviewedResearchUrl,
} from '@darun/products-domain/research';
import { ExistingProductCandidatesPanel, useExistingProductCandidates } from '@darun/products-feature';
import { ProductBasicOnAdminDetailPageDocument } from '@darun/provider-graphql';
import { Button, LogoImage } from '@darun/ui';
import {
  AdminActions,
  AdminField,
  AdminInput,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
  AdminTextarea,
} from '@darun/ui-admin';
import { useImageUpload } from '@darun/utils-image-upload';
import { Link, useNavigate, useSearchParams } from '@darun/utils-router';
import { notifications } from '@mantine/notifications';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { OfficialUrlSuggestions } from './OfficialUrlSuggestions';
import { ProductResearchSupplements, useProductResearchSupplements } from './ProductResearchSupplements';
import {
  HeldResearchFeatures,
  type HeldResearchFeature,
  ResearchFeatureConditions,
  ResearchFeatureSourceComparisons,
  ResearchFeatureAvailability,
  type ResearchFeatureAvailabilityEvidence,
  ResearchFieldEvidence,
  ResearchProposalValues,
  ResearchSourceList,
  type ResearchEvidence,
  type ResearchSourceComparison,
  type ResearchSource,
} from './ResearchFieldEvidence';
import { describeResearchOmissions, isResearchOmission } from './researchOmissions';
import {
  clearSentSupplementQuestion,
  hasUnsavedSharedDraft,
  clearWorkspacePendingResearch,
  listWorkspaceDrafts,
  readWorkspaceDraft,
  saveWorkspaceDraft,
  selectOtherDrafts,
  type ResearchWorkspaceDraft,
} from './researchWorkspaceDrafts';
import {
  createInitialWorkspaceReview,
  expectsFeatureConditions,
  expectsFeatureSourceComparisons,
  newRequestId,
  parseTagsInput,
  prefillReviewFromResult,
  resolveLogoUrlForMaterialize,
  restoreReviewUrlScheme,
  shouldStopResearchPolling,
  type PendingResearchRequest,
  type ResearchWorkspaceFeatureDraft,
  type ResearchWorkspaceReviewDraft,
  type ResearchWorkspacePersistedState,
  type WorkspaceImageSelection,
} from './researchWorkspaceState';

const REQUEST_PRODUCT_RESEARCH = gql`
  mutation RequestProductResearchWorkspace($input: RequestProductResearchInput!) {
    requestProductResearch(input: $input) {
      id
      officialUrl
      status
      errorCode
      errorMessage
    }
  }
`;

const RETRY_PRODUCT_RESEARCH = gql`
  mutation RetryProductResearchWorkspace($jobId: String!, $input: RetryProductResearchInput) {
    retryProductResearch(jobId: $jobId, input: $input) {
      id
      officialUrl
      status
      errorCode
      errorMessage
    }
  }
`;

const PRODUCT_RESEARCH_JOB = gql`
  query ProductResearchJobWorkspace($id: String!) {
    productResearchJob(id: $id) {
      id
      status
      errorCode
      errorMessage
      canReuseSearch
      officialUrl
      materializedProductId
      result {
        originalUrl
        promptVersion
        name {
          value
          anchors {
            sourceId
            excerpt
          }
          evidenceType
        }
        suggestedSlug
        summary {
          value
          anchors {
            sourceId
            excerpt
          }
          evidenceType
        }
        features {
          name
          summary
          emoji
          anchors {
            sourceId
            excerpt
            productScope
          }
          availability {
            stage
            anchor {
              sourceId
              excerpt
            }
            historicalAnchors {
              sourceId
              excerpt
            }
          }
          scopeAnchors {
            sourceId
            excerpt
            productScope
          }
          sourceComparisons {
            kind
            anchors {
              sourceId
              excerpt
            }
          }
          evidenceType
        }
        heldFeatures {
          name
          evidenceType
          anchors {
            sourceId
            excerpt
            productScope
          }
          scopeAnchors {
            sourceId
            excerpt
            productScope
          }
          sourceComparisons {
            kind
            anchors {
              sourceId
              excerpt
            }
          }
          availability {
            stage
            anchor {
              sourceId
              excerpt
            }
          }
        }
        tags
        warnings
        sources {
          id
          title
          url
          hostname
          relationToInput
        }
        categoryCandidates {
          categoryId
          reason
        }
        companyCandidate {
          name
          website
          anchors {
            sourceId
            excerpt
          }
        }
        alternativeCandidates {
          name
          website
          anchors {
            sourceId
            excerpt
          }
        }
      }
    }
  }
`;

const CATEGORIES = gql`
  query CategoriesOnResearchWorkspace($first: Int!, $locale: String!) {
    categories(first: $first, locale: $locale) {
      id
      slug
      labelKo
      labelEn
    }
  }
`;
const MAX_GRAPHQL_INT = 2_147_483_647;

const MATERIALIZE_RESEARCHED_PRODUCT = gql`
  mutation MaterializeResearchedProductWorkspace($input: MaterializeResearchedProductInput!) {
    materializeResearchedProduct(input: $input) {
      id
      slug
      name
    }
  }
`;

type ResearchJobPayload = {
  productResearchJob?: {
    id: string;
    status: string;
    errorCode?: string | null;
    errorMessage?: string | null;
    canReuseSearch?: boolean;
    officialUrl: string;
    materializedProductId?: string | null;
    result?: {
      originalUrl: string;
      promptVersion?: string;
      name?: (ResearchEvidence & { value?: string }) | null;
      suggestedSlug?: string;
      summary?: (ResearchEvidence & { value?: string }) | null;
      features?:
        | (ResearchEvidence & {
            name: string;
            summary: string;
            emoji: string;
            scopeAnchors?: NonNullable<ResearchEvidence['anchors']> | null;
            sourceComparisons?: ResearchSourceComparison[] | null;
            availability?: ResearchFeatureAvailabilityEvidence | null;
          })[]
        | null;
      heldFeatures?: HeldResearchFeature[] | null;
      tags?: string[] | null;
      warnings?: string[] | null;
      sources?: ResearchSource[] | null;
      categoryCandidates?: { categoryId?: string | null; reason?: string | null }[] | null;
      companyCandidate?: {
        name?: string | null;
        website?: string | null;
        anchors?: { sourceId: string; excerpt: string }[] | null;
      } | null;
      alternativeCandidates?:
        | ({
            name?: string | null;
            website?: string | null;
            anchors?: { sourceId: string; excerpt: string }[] | null;
          } | null)[]
        | null;
    } | null;
  } | null;
};

type CategoryOption = { id: string; slug: string; labelKo: string; labelEn: string };

type RequestResearchPayload = {
  requestProductResearch?: { id: string; officialUrl?: string };
};

type RetryResearchPayload = {
  retryProductResearch?: { id: string; officialUrl?: string } | null;
};

type MaterializePayload = {
  materializeResearchedProduct?: { id: string; slug: string; name: string };
};

type RequestResearchVariables = { input: { requestId: string; officialUrl: string } };

type RetryResearchVariables = { jobId: string; input?: { requestId?: string } };
type MaterializeVariables = {
  input: {
    researchJobId: string;
    supplementIds?: string[];
    name: string;
    slug: string;
    summary: string;
    logoUrl: string;
    officialUrl: string;
    officialUrlConfirmed: boolean;
    featureConditionsReviewed?: boolean;
    featureComparisonsReviewed?: boolean;
    categoryIds: string[];
    features: { name: string; summary: string; emoji: string }[];
    tags: string[];
  };
};

const POLL_INTERVAL_MS = 3000;
const MAX_LOGO_SIZE = 5 * 1024 * 1024;

function readStoredWorkspace(targetJobId?: string | null): ResearchWorkspacePersistedState | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return readWorkspaceDraft(window.localStorage, window.sessionStorage, targetJobId);
  } catch {
    return null;
  }
}

export const ProductResearchSection = () => {
  const evidenceId = useId();
  const navigate = useNavigate();
  const researchJobIdParam = useSearchParams().get('researchJobId');
  const client = useApolloClient();
  const { upload } = useImageUpload();
  const [hydrated, setHydrated] = useState(false);
  const [restoreRequest, setRestoreRequest] = useState<ResearchWorkspaceDraft | null>(null);
  const appliedRestoreRequestRef = useRef<ResearchWorkspaceDraft | null>(null);
  const [activeDraft, setActiveDraft] = useState<{
    id: string;
    routeJobId: string | null;
    restoreRequest: ResearchWorkspaceDraft | null;
  } | null>(null);
  const [otherDrafts, setOtherDrafts] = useState<ResearchWorkspaceDraft[]>([]);
  const [draftStorageError, setDraftStorageError] = useState(false);
  const [saveAttempt, setSaveAttempt] = useState(0);
  const [requestId, setRequestId] = useState(() => newRequestId());
  const [officialUrl, setOfficialUrl] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [review, setReview] = useState<ResearchWorkspaceReviewDraft>(() => createInitialWorkspaceReview());
  const [tagsInput, setTagsInput] = useState<string | null>(null);
  const [logoSelection, setLogoSelection] = useState<WorkspaceImageSelection | null>(null);
  const [uploadedLogoUrl, setUploadedLogoUrl] = useState<string | null>(null);
  const [isMaterializing, setIsMaterializing] = useState(false);
  const materializePendingRef = useRef(false);
  const [supplementQuestion, setSupplementQuestion] = useState('');
  const [supplementSentAfter, setSupplementSentAfter] = useState<string[]>();
  const supplementAcceptanceRef = useRef(new Set<string>());
  const [acceptingSupplementOn, setAcceptingSupplementOn] = useState<ReadonlySet<string>>(() => new Set());
  const onSupplementAcceptance = useCallback((jobId: string, working: boolean) => {
    if (working) {
      supplementAcceptanceRef.current.add(jobId);
    } else {
      supplementAcceptanceRef.current.delete(jobId);
    }
    setAcceptingSupplementOn(new Set(supplementAcceptanceRef.current));
  }, []);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [logoInputKey, setLogoInputKey] = useState(0);
  const [isPolling, setIsPolling] = useState(false);
  const [jobLookup, setJobLookup] = useState<{
    job?: ResearchJobPayload['productResearchJob'];
    loading: boolean;
    error?: { message: string };
    verifiedProductSlug?: string;
  }>({ loading: false });
  // 최신 action 세대의 실패만 표시한다. 대체된 이전 action의 후착 오류는 화면에 남지 않는다.
  const [actionError, setActionError] = useState<{ message: string } | null>(null);
  const jobLookupSeqRef = useRef(0);
  const [materializedSlug, setMaterializedSlug] = useState<string | null>(null);
  const [officialUrlConfirmation, setOfficialUrlConfirmation] = useState<{ jobId: string; url: string } | null>(null);
  const isOfficialUrlConfirmed =
    officialUrlConfirmation?.jobId === jobId && officialUrlConfirmation?.url === review.officialUrl.trim();
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const jobIdRef = useRef<string | null>(null);
  // request/retry/등록/route가 함께 사용하는 단조 증가 action 세대다. 후착 응답은 이 세대가 최신일 때만 화면을 바꾼다.
  const requestSeqRef = useRef(0);
  const pendingResearchRef = useRef<PendingResearchRequest | undefined>(undefined);
  const [pendingResearch, setPendingResearch] = useState<PendingResearchRequest>();
  const prefilledJobRef = useRef<string | null>(null);

  const setActiveJobId = useCallback((nextJobId: string | null) => {
    jobIdRef.current = nextJobId;
    jobLookupSeqRef.current += 1;
    setJobLookup({ loading: false });
    setJobId(nextJobId);
  }, []);

  const [requestResearch, { loading: isRequesting }] = useMutation<RequestResearchPayload, RequestResearchVariables>(
    REQUEST_PRODUCT_RESEARCH
  );
  const [retryResearch, { loading: isRetrying }] = useMutation<RetryResearchPayload, RetryResearchVariables>(
    RETRY_PRODUCT_RESEARCH
  );
  const [materialize] = useMutation<MaterializePayload, MaterializeVariables>(MATERIALIZE_RESEARCHED_PRODUCT);
  const [fetchJob] = useLazyQuery<ResearchJobPayload>(PRODUCT_RESEARCH_JOB, { fetchPolicy: 'network-only' });
  const {
    data: categoryData,
    loading: categoriesLoading,
    error: categoriesError,
    refetch: refetchCategories,
  } = useQuery<{ categories?: CategoryOption[] }>(CATEGORIES, {
    variables: { first: MAX_GRAPHQL_INT, locale: 'ko' },
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: true,
  });

  const job = jobLookup.job?.id === jobId ? jobLookup.job : null;
  const jobMissing = jobLookup.job === null;
  const jobLoading = jobLookup.loading;
  const result = job?.result ?? null;
  const cautions = (result?.warnings ?? []).filter(warning => !isResearchOmission(warning));
  const omissions = describeResearchOmissions(result?.warnings);
  const reusableSearchUrl = job?.canReuseSearch ? job.officialUrl : undefined;
  const requestButtonLabel = job?.canReuseSearch ? '새로 검색해 조사' : '조사 요청';
  const retryButtonLabel = job?.canReuseSearch ? '같은 근거로 재시도' : '실패 작업 재조사';
  const normalizedOfficialUrl = normalizeResearchRequestUrl(officialUrl);
  const urlCandidates = useExistingProductCandidates('', normalizeResearchCandidateUrl(officialUrl));
  const canReviewCandidates = Boolean(result && !materializedSlug && !job?.materializedProductId);
  const supplements = useProductResearchSupplements(canReviewCandidates && job?.status === 'completed' ? job.id : null);
  const reviewCandidates = useExistingProductCandidates(
    canReviewCandidates ? normalizeReviewedResearchText(review.name) : '',
    canReviewCandidates ? (normalizeReviewedResearchUrl(review.officialUrl.trim() || job?.officialUrl || '') ?? '') : ''
  );
  const tagCount = normalizeResearchTags(review.tags).length;
  const tagsError =
    tagCount > PRODUCT_RESEARCH_MAX_TAGS
      ? `현재 ${tagCount}개입니다. 태그를 ${PRODUCT_RESEARCH_MAX_TAGS}개 이내로 줄여 주세요.`
      : null;
  const needsFeatureReview = !job?.materializedProductId;
  const hasScopedFeatures = result?.features?.some(feature => feature.scopeAnchors?.length);
  const hasSourceComparisons = result?.features?.some(feature => feature.sourceComparisons?.length);
  const expectsSourceComparisons = expectsFeatureSourceComparisons(result?.promptVersion);
  const scopeEvidenceUnavailable =
    needsFeatureReview &&
    expectsFeatureConditions(result?.promptVersion) &&
    result?.features?.some(feature => feature.scopeAnchors == null);
  const sourceComparisonsUnavailable =
    needsFeatureReview &&
    expectsSourceComparisons &&
    result?.features?.some(feature => feature.sourceComparisons == null);
  const hasUnreviewedComparisons =
    needsFeatureReview &&
    review.features.some(
      (feature, index) =>
        feature.excluded !== true &&
        Boolean(result?.features?.[index]?.sourceComparisons?.length) &&
        feature.comparisonReviewed !== true
    );
  const hasUnreviewedScopes =
    needsFeatureReview &&
    review.features.some(
      (feature, index) =>
        feature.excluded !== true &&
        Boolean(result?.features?.[index]?.scopeAnchors?.length) &&
        feature.scopeReviewed !== true
    );
  const featureErrors = review.features.map(feature => {
    if (feature.excluded === true) return null;
    const inspected = inspectReviewedResearchFeature(feature);
    let summaryError: string | null = null;
    if (inspected.missingSummary) {
      summaryError = '기능 설명을 입력해 주세요.';
    } else if (inspected.summaryTooLong) {
      const length = Array.from(inspected.feature.summary).length;
      summaryError = `현재 ${length}자, ${length - PRODUCT_RESEARCH_FEATURE_SUMMARY_MAX_LENGTH}자 초과입니다. ${PRODUCT_RESEARCH_FEATURE_SUMMARY_MAX_LENGTH}자 이내로 줄여 주세요.`;
    }
    return {
      name: inspected.invalidName
        ? `기능 이름을 ${PRODUCT_RESEARCH_FEATURE_NAME_MAX_LENGTH}자 이내로 입력해 주세요.`
        : null,
      summary: summaryError,
      emoji: inspected.emojiTooLong
        ? `이모지를 ${PRODUCT_RESEARCH_FEATURE_EMOJI_MAX_LENGTH}자 이내로 줄여 주세요.`
        : null,
    };
  });
  const hasFeatureErrors = featureErrors.some(errors => errors && (errors.name || errors.summary || errors.emoji));
  const categories = useMemo(() => categoryData?.categories ?? [], [categoryData]);
  const mutationError = actionError ?? (materializedSlug ? null : jobLookup.error) ?? null;

  const stopPolling = useCallback(() => {
    if (pollTimer.current) {
      clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
    setIsPolling(false);
  }, []);

  const stopPollingForJob = useCallback(
    (targetJobId: string) => {
      if (jobIdRef.current !== targetJobId) {
        return;
      }
      stopPolling();
    },
    [stopPolling]
  );

  // 모든 조회 경로가 같은 job/요청/조회 순서 fence를 통과해야 현재 화면을 바꿀 수 있다.
  const loadJob = useCallback(
    async (targetJobId: string, savedProductSlug?: string) => {
      if (jobIdRef.current !== targetJobId) return;
      const lookupSeq = ++jobLookupSeqRef.current;
      const requestSeq = requestSeqRef.current;
      const isCurrent = () =>
        jobIdRef.current === targetJobId &&
        jobLookupSeqRef.current === lookupSeq &&
        // 완료 작업의 확인은 새 조사 제출이 실패해도 현재 작업에서 끝까지 진행한다.
        (savedProductSlug !== undefined || requestSeqRef.current === requestSeq);
      setJobLookup(previous => ({ ...previous, loading: true, error: undefined, verifiedProductSlug: undefined }));
      try {
        const response = await fetchJob({ variables: { id: targetJobId } });
        if (!isCurrent()) return;
        if (response.error) throw response.error;
        const payloadJob = response.data?.productResearchJob;
        if (payloadJob === undefined || (payloadJob && payloadJob.id !== targetJobId)) {
          setJobLookup(previous => ({ ...previous, loading: false }));
          return;
        }
        let verifiedProductSlug: string | undefined;
        if (savedProductSlug && payloadJob?.materializedProductId) {
          const { data } = await client.query({
            query: ProductBasicOnAdminDetailPageDocument,
            variables: { slug: savedProductSlug },
            fetchPolicy: 'no-cache',
          });
          if (!isCurrent()) return;
          const product = data?.tempProductBySlug;
          if (product?.id === payloadJob.materializedProductId && product.slug === savedProductSlug) {
            verifiedProductSlug = product.slug;
          }
        }
        setJobLookup({ job: payloadJob, loading: false, verifiedProductSlug });
        if (payloadJob === null || shouldStopResearchPolling(payloadJob.status)) {
          stopPollingForJob(targetJobId);
        }
        return payloadJob;
      } catch (error) {
        if (isCurrent()) {
          setJobLookup(previous => ({
            ...previous,
            loading: false,
            error: { message: error instanceof Error ? error.message : '조사 작업 조회에 실패했습니다.' },
          }));
        }
      }
    },
    [client, fetchJob, stopPollingForJob]
  );

  const pollJob = useCallback(
    (targetJobId: string) => {
      if (jobIdRef.current !== targetJobId) return;
      if (pollTimer.current) {
        clearInterval(pollTimer.current);
        pollTimer.current = null;
      }
      if (document.visibilityState !== 'visible') {
        setIsPolling(false);
        return;
      }
      setIsPolling(true);
      pollTimer.current = setInterval(() => {
        if (document.visibilityState === 'visible') void loadJob(targetJobId);
      }, POLL_INTERVAL_MS);
    },
    [loadJob]
  );

  const restoredJobIdRef = useRef<string | null>(null);

  useEffect(() => {
    stopPolling();
    requestSeqRef.current += 1;
    setActionError(null);
    materializePendingRef.current = false;
    setIsMaterializing(false);
    const requestedDraft = restoreRequest !== appliedRestoreRequestRef.current ? restoreRequest : null;
    appliedRestoreRequestRef.current = restoreRequest;
    const stored =
      requestedDraft && requestedDraft.workspace.jobId === (researchJobIdParam ?? jobIdRef.current)
        ? requestedDraft.workspace
        : readStoredWorkspace(researchJobIdParam);
    // 새 mount·복원마다 별도 writer를 쓴다. 복제 탭의 sessionStorage도 공유 writer를 만들지 않는다.
    setActiveDraft({
      id: newRequestId(),
      routeJobId: researchJobIdParam,
      restoreRequest,
    });

    const selectedJobId = researchJobIdParam ?? stored?.jobId ?? null;
    const pending = !requestedDraft && stored?.jobId === selectedJobId ? stored.pendingResearch : undefined;
    pendingResearchRef.current = pending;
    setPendingResearch(pending);
    setRequestId(stored?.requestId ?? newRequestId());
    setOfficialUrl(stored?.officialUrl ?? '');
    setReview(stored?.review ?? createInitialWorkspaceReview());
    setTagsInput(null);
    setSupplementQuestion(stored?.supplementQuestion ?? '');
    setSupplementSentAfter(stored?.supplementSentAfter);
    setUploadedLogoUrl(stored?.uploadedLogoUrl ?? null);
    if (stored?.review.logoUrl.trim()) {
      setLogoSelection({ kind: 'url', logoUrl: stored.review.logoUrl });
    } else if (stored?.logoFileName) {
      setLogoSelection({ kind: 'missing-file', fileName: stored.logoFileName });
    } else {
      setLogoSelection(null);
    }
    setLogoPreviewUrl(null);
    setLogoInputKey(key => key + 1);
    setOfficialUrlConfirmation(null);
    setMaterializedSlug(stored?.materializedSlug ?? null);
    prefilledJobRef.current =
      stored?.prefilledJobId === selectedJobId || stored?.review.name || stored?.review.slug ? selectedJobId : null;
    setActiveJobId(selectedJobId);
    restoredJobIdRef.current = selectedJobId;
    setHydrated(true);
  }, [researchJobIdParam, restoreRequest, setActiveJobId, stopPolling]);

  useEffect(() => {
    const restoredJobId = restoredJobIdRef.current;
    if (
      !hydrated ||
      !restoredJobId ||
      jobId !== restoredJobId ||
      activeDraft?.routeJobId !== researchJobIdParam ||
      activeDraft?.restoreRequest !== restoreRequest
    ) {
      return;
    }
    restoredJobIdRef.current = null;
    jobIdRef.current = restoredJobId;
    void loadJob(restoredJobId, materializedSlug ?? undefined).then(payloadJob => {
      if (!materializedSlug && payloadJob && !shouldStopResearchPolling(payloadJob.status)) pollJob(restoredJobId);
    });
  }, [hydrated, activeDraft, jobId, researchJobIdParam, restoreRequest, materializedSlug, loadJob, pollJob]);

  const workspaceContent = useMemo(
    () => ({
      officialUrl,
      jobId,
      review,
      logoFileName: logoSelection && logoSelection.kind !== 'url' ? logoSelection.fileName : null,
      uploadedLogoUrl,
      ...(supplementQuestion ? { supplementQuestion } : {}),
    }),
    [officialUrl, jobId, review, logoSelection, uploadedLogoUrl, supplementQuestion]
  );
  const visibleOtherDrafts = useMemo(
    () => selectOtherDrafts(otherDrafts, workspaceContent),
    [otherDrafts, workspaceContent]
  );

  const saveDraft = useCallback(
    (pending: PendingResearchRequest | undefined, latestRequestId = requestId) => {
      if (
        !hydrated ||
        !activeDraft ||
        activeDraft.routeJobId !== researchJobIdParam ||
        activeDraft.restoreRequest !== restoreRequest
      ) {
        return false;
      }
      try {
        saveWorkspaceDraft(window.localStorage, window.sessionStorage, activeDraft.id, {
          version: 1,
          requestId: latestRequestId,
          pendingResearch: pending,
          ...workspaceContent,
          supplementSentAfter,
          prefilledJobId: prefilledJobRef.current,
          materializedSlug,
        });
        setDraftStorageError(false);
        return true;
      } catch {
        setDraftStorageError(true);
        return false;
      }
    },
    [
      hydrated,
      activeDraft,
      researchJobIdParam,
      restoreRequest,
      requestId,
      workspaceContent,
      supplementSentAfter,
      materializedSlug,
    ]
  );

  useEffect(() => {
    saveDraft(pendingResearchRef.current);
  }, [saveDraft, saveAttempt]);

  const refreshDrafts = useCallback(() => {
    if (!activeDraft) return;
    try {
      setOtherDrafts(listWorkspaceDrafts(window.localStorage, jobId).filter(draft => draft.id !== activeDraft.id));
    } catch {
      setDraftStorageError(true);
    }
  }, [activeDraft, jobId]);

  useEffect(() => {
    refreshDrafts();
    window.addEventListener('storage', refreshDrafts);
    window.addEventListener('focus', refreshDrafts);
    return () => {
      window.removeEventListener('storage', refreshDrafts);
      window.removeEventListener('focus', refreshDrafts);
    };
  }, [refreshDrafts]);

  useEffect(() => {
    const keepShownContent = () => {
      if (!activeDraft) return;
      try {
        if (!hasUnsavedSharedDraft(window.localStorage, activeDraft.id, workspaceContent)) return;
      } catch {
        setDraftStorageError(true);
        return;
      }
      saveDraft(pendingResearchRef.current);
    };
    window.addEventListener('storage', keepShownContent);
    window.addEventListener('focus', keepShownContent);
    return () => {
      window.removeEventListener('storage', keepShownContent);
      window.removeEventListener('focus', keepShownContent);
    };
  }, [activeDraft, workspaceContent, saveDraft]);

  useEffect(() => {
    return () => {
      // 다른 route로 떠난 화면도 후착 등록·로고 후처리의 권한을 잃는다.
      requestSeqRef.current += 1;
      jobLookupSeqRef.current += 1;
      if (pollTimer.current) {
        clearInterval(pollTimer.current);
        pollTimer.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        stopPolling();
      } else if (jobIdRef.current && !materializedSlug) {
        const target = jobIdRef.current;
        void loadJob(target).then(payloadJob => {
          const finished = payloadJob === null || (payloadJob && shouldStopResearchPolling(payloadJob.status));
          if (!finished) pollJob(target);
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [loadJob, materializedSlug, pollJob, stopPolling]);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  useEffect(() => {
    if (reusableSearchUrl && !materializedSlug) {
      setOfficialUrl(previous => previous || reusableSearchUrl);
    }
  }, [reusableSearchUrl, materializedSlug]);

  // 조사 주소가 처음 확인될 때만 맞춘다. 그 뒤 편집자가 입력하는 값은 바꾸지 않는다.
  const researchedUrl = job?.officialUrl;
  useEffect(() => {
    if (researchedUrl && !materializedSlug) {
      setReview(previous => restoreReviewUrlScheme(previous, researchedUrl));
    }
  }, [researchedUrl, materializedSlug]);

  useEffect(() => {
    if (!result || materializedSlug || sourceComparisonsUnavailable) {
      return;
    }
    if (!jobId || job?.id !== jobId) {
      return;
    }
    if (prefilledJobRef.current === jobId) return;
    prefilledJobRef.current = jobId;
    setOfficialUrl(previous => previous || job?.officialUrl || '');

    setReview(previous => {
      const next = prefillReviewFromResult(previous, result, job?.officialUrl ?? officialUrl);
      return JSON.stringify(next) === JSON.stringify(previous) ? previous : next;
    });
  }, [result, job, jobId, officialUrl, materializedSlug, sourceComparisonsUnavailable]);

  function beginResearch(kind: PendingResearchRequest['kind'], url: string, startFresh = false) {
    const previous = pendingResearchRef.current;
    const pending =
      !startFresh && previous?.kind === kind && previous.officialUrl === url && previous.jobId === jobId
        ? previous
        : { kind, requestId: newRequestId(), officialUrl: url, jobId };
    // 응답 전에 새로고침해도 같은 키로 다시 보낼 수 있게 전송 전에 편집본에 기록한다.
    if (!saveDraft(pending, kind === 'request' ? pending.requestId : requestId)) return;
    pendingResearchRef.current = pending;
    setPendingResearch(pending);
    if (kind === 'request') setRequestId(pending.requestId);
    return pending.requestId;
  }

  function clearPendingResearch() {
    const pending = pendingResearchRef.current;
    if (!pending) return;
    pendingResearchRef.current = undefined;
    setPendingResearch(undefined);
    if (!activeDraft) return;
    try {
      // 전송 중 바뀐 편집값은 그대로 두고 이전 작업의 재전송 키만 지운다.
      clearWorkspacePendingResearch(window.localStorage, activeDraft.id, pending.jobId, pending.requestId);
    } catch {
      setDraftStorageError(true);
    }
  }

  const handleSupplementQuestionSent = useCallback(
    (parentJobId: string, question: string) => {
      try {
        // 응답 전에 다른 조사를 열었거나 화면을 떠났어도 보낸 질문이 원래 조사에 다시 나오지 않게 한다.
        clearSentSupplementQuestion(window.localStorage, parentJobId, question);
      } catch {
        setDraftStorageError(true);
      }
      if (jobIdRef.current !== parentJobId) return;
      setSupplementQuestion(previous => (previous.trim() === question ? '' : previous));
      setSupplementSentAfter(undefined);
      refreshDrafts();
    },
    [refreshDrafts]
  );

  // 응답을 받지 못한 질문은 비워지지 않는다. 보낸 뒤에 생긴 같은 질문의 조사가 있으면 접수된 것이다.
  const sentQuestion = supplementSentAfter && supplementQuestion.trim();
  const questionWasReceived = supplements.records.some(
    record =>
      record.question === sentQuestion && record.status !== 'failed' && !supplementSentAfter?.includes(record.id)
  );
  useEffect(() => {
    if (jobId && sentQuestion && questionWasReceived) handleSupplementQuestionSent(jobId, sentQuestion);
  }, [jobId, sentQuestion, questionWasReceived, handleSupplementQuestionSent]);

  const resetWorkspaceForJob = useCallback(
    (nextJobId: string, requestedUrl: string, nextResearchedUrl: string) => {
      stopPolling();
      setActiveJobId(nextJobId);
      prefilledJobRef.current = null;
      setOfficialUrlConfirmation(null);
      setOfficialUrl(requestedUrl);
      setReview({ ...createInitialWorkspaceReview(nextResearchedUrl) });
      setTagsInput(null);
      setSupplementQuestion('');
      setSupplementSentAfter(undefined);
      setLogoSelection(null);
      setUploadedLogoUrl(null);
      setMaterializedSlug(null);
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl);
        setLogoPreviewUrl(null);
      }
      setLogoInputKey(key => key + 1);
    },
    [logoPreviewUrl, setActiveJobId, stopPolling]
  );

  const handleRequest = async (event: React.SyntheticEvent, startFresh = false) => {
    event.preventDefault();
    if (urlCandidates.status === 'loading') return;
    const trimmedUrl = officialUrl.trim();
    if (!trimmedUrl) {
      notifications.show({ message: '공식 사이트 URL을 입력해주세요.', color: 'red' });
      return;
    }
    // 연속 제출 경합에서 최신 제출만 Job·Review·poll 입력을 차지한다.
    // jobId state/closure는 제출 사이 렌더 이전에 갱신되지 않을 수 있어 제출 순서 판정에 쓸 수 없다.
    const submittedSeq = requestSeqRef.current + 1;
    requestSeqRef.current = submittedSeq;
    setActionError(null);
    materializePendingRef.current = false;
    setIsMaterializing(false);
    if (!normalizedOfficialUrl.ok) {
      setActionError({ message: normalizedOfficialUrl.reason });
      return;
    }
    const activeRequestId = beginResearch('request', normalizedOfficialUrl.url, startFresh);
    if (!activeRequestId) return;
    try {
      const response = await requestResearch({
        variables: { input: { requestId: activeRequestId, officialUrl: trimmedUrl } },
      });
      const nextJobId = response.data?.requestProductResearch?.id;
      const nextResearchedUrl = response.data?.requestProductResearch?.officialUrl ?? normalizedOfficialUrl.url;
      if (!nextJobId) {
        return;
      }
      if (requestSeqRef.current !== submittedSeq) {
        return;
      }
      clearPendingResearch();
      const requestedJobId = jobId;
      const switchedJob = nextJobId !== requestedJobId;
      if (switchedJob) {
        resetWorkspaceForJob(nextJobId, trimmedUrl, nextResearchedUrl);
      } else {
        setActiveJobId(nextJobId);
        setOfficialUrl(trimmedUrl);
        setReview(previous => ({ ...previous, officialUrl: nextResearchedUrl }));
        setMaterializedSlug(null);
      }
      const payloadJob = await loadJob(nextJobId);
      if (requestSeqRef.current !== submittedSeq) {
        return;
      }
      if (jobIdRef.current !== nextJobId) {
        return;
      }
      if (payloadJob && !shouldStopResearchPolling(payloadJob.status)) pollJob(nextJobId);
      navigate(`/products/new?researchJobId=${encodeURIComponent(nextJobId)}`, {
        replace: true,
        preventScrollReset: true,
      });
    } catch (error) {
      // 최신 action의 실제 실패만 표시하고 대체된 이전 요청의 후착 오류는 버린다. 입력은 그대로 둔다.
      if (requestSeqRef.current === submittedSeq) {
        setActionError({
          message: error instanceof Error && error.message ? error.message : '조사 요청에 실패했습니다.',
        });
      }
    }
  };

  const handleRetry = async () => {
    const retriedJobId = jobId;
    if (!retriedJobId || !job?.officialUrl) {
      return;
    }
    const retryRequestId = beginResearch('retry', job.officialUrl);
    if (!retryRequestId) return;
    // 재조사도 request와 같은 action 세대를 사용한다. 새 action/route가 시작되면 이전 retry 응답은 화면을 바꾸지 못한다.
    const submittedSeq = requestSeqRef.current + 1;
    requestSeqRef.current = submittedSeq;
    setActionError(null);
    materializePendingRef.current = false;
    setIsMaterializing(false);
    try {
      const response = await retryResearch({
        variables: { jobId: retriedJobId, input: { requestId: retryRequestId } },
      });
      const payload = response.data?.retryProductResearch;
      const nextJobId = payload?.id;
      if (!nextJobId || requestSeqRef.current !== submittedSeq || jobIdRef.current !== retriedJobId) {
        return;
      }
      clearPendingResearch();
      if (nextJobId !== retriedJobId) {
        setRequestId(retryRequestId);
        resetWorkspaceForJob(nextJobId, job.officialUrl, job.officialUrl);
        const payloadJob = await loadJob(nextJobId);
        if (requestSeqRef.current !== submittedSeq || jobIdRef.current !== nextJobId) {
          return;
        }
        if (payloadJob && !shouldStopResearchPolling(payloadJob.status)) pollJob(nextJobId);
        navigate(`/products/new?researchJobId=${encodeURIComponent(nextJobId)}`, {
          replace: true,
          preventScrollReset: true,
        });
      } else {
        const payloadJob = await loadJob(nextJobId);
        if (requestSeqRef.current !== submittedSeq || jobIdRef.current !== nextJobId) {
          return;
        }
        if (payloadJob && !shouldStopResearchPolling(payloadJob.status)) pollJob(nextJobId);
      }
    } catch (error) {
      // 최신 action의 실제 실패만 표시하고 대체된 이전 재조사의 후착 오류는 버린다. 기존 Job 상태와 편집값을 유지한다.
      if (requestSeqRef.current === submittedSeq) {
        setActionError({
          message: error instanceof Error && error.message ? error.message : '재조사 요청에 실패했습니다.',
        });
      }
    }
  };

  const handleRefresh = useCallback(async () => {
    const refreshedJobId = jobIdRef.current ?? jobId;
    if (!refreshedJobId) {
      return;
    }
    const payloadJob = await loadJob(refreshedJobId);
    if (payloadJob && !shouldStopResearchPolling(payloadJob.status)) pollJob(refreshedJobId);
  }, [loadJob, jobId, pollJob]);

  const updateFeature = (index: number, patch: Partial<ResearchWorkspaceFeatureDraft>) => {
    if (materializePendingRef.current) return;
    setReview(previous => ({
      ...previous,
      features: previous.features.map((feature, featureIndex) =>
        featureIndex === index ? { ...feature, ...patch } : feature
      ),
    }));
  };

  const handleLogoFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (materializePendingRef.current) return;
    const file = event.currentTarget.files?.[0];
    if (!file) {
      return;
    }
    if (!file.type.startsWith('image/')) {
      notifications.show({ message: '이미지 파일(PNG, JPEG, WebP)만 업로드할 수 있습니다.', color: 'red' });
      event.currentTarget.value = '';
      return;
    }
    if (file.size > MAX_LOGO_SIZE) {
      notifications.show({ message: '로고 이미지는 5MB 이하만 업로드할 수 있습니다.', color: 'red' });
      event.currentTarget.value = '';
      return;
    }
    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
    }
    setLogoPreviewUrl(URL.createObjectURL(file));
    setLogoSelection({ kind: 'file', file, fileName: file.name });
    setUploadedLogoUrl(null);
    setReview(previous => ({ ...previous, logoUrl: '' }));
  };

  const clearLogoFile = () => {
    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
      setLogoPreviewUrl(null);
    }
    setLogoInputKey(key => key + 1);
  };

  const ensureUploadedLogo = useCallback(
    async (isCurrent: () => boolean) => {
      if (logoSelection?.kind === 'file') {
        if (uploadedLogoUrl) {
          return uploadedLogoUrl;
        }
        const slugSeed = review.slug.trim() || 'research-logo';
        try {
          const url = await upload('images/logos', logoSelection.file, slugSeed);
          if (!isCurrent()) return null;
          if (!url) return null;
          setUploadedLogoUrl(url);
          setReview(previous => ({ ...previous, logoUrl: url }));
          return url;
        } catch {
          if (isCurrent()) {
            notifications.show({ message: '로고 업로드에 실패했습니다. 다시 시도해주세요.', color: 'red' });
          }
          return null;
        }
      }
      if (logoSelection?.kind === 'url') {
        return logoSelection.logoUrl.trim() || null;
      }
      return resolveLogoUrlForMaterialize(null, uploadedLogoUrl);
    },
    [logoSelection, review.slug, upload, uploadedLogoUrl]
  );

  const handleMaterialize = async (event: React.FormEvent) => {
    event.preventDefault();
    if (
      materializedSlug ||
      materializePendingRef.current ||
      !supplements.ready ||
      reviewCandidates.status === 'loading' ||
      (jobId && supplementAcceptanceRef.current.has(jobId))
    )
      return;
    if (tagsError) {
      notifications.show({ message: tagsError, color: 'red' });
      return;
    }
    if (scopeEvidenceUnavailable) {
      notifications.show({ message: '기능 조건을 아직 불러올 수 없습니다. 결과를 새로고침해 주세요.', color: 'red' });
      return;
    }
    if (sourceComparisonsUnavailable || hasUnreviewedComparisons) {
      notifications.show({
        message: sourceComparisonsUnavailable
          ? '기능의 출처 비교를 불러올 수 없습니다. 결과를 새로고침해 주세요.'
          : '출처를 비교한 기능의 등록 여부를 확인해 주세요.',
        color: 'red',
      });
      return;
    }
    if (hasUnreviewedScopes) {
      notifications.show({ message: '등록할 기능의 요금제·플랫폼 조건을 확인해 주세요.', color: 'red' });
      return;
    }
    if (hasFeatureErrors) {
      notifications.show({ message: '등록할 기능의 입력 오류를 확인해 주세요.', color: 'red' });
      return;
    }
    if (!jobId || job?.id !== jobId || job?.status !== 'completed' || !result) {
      notifications.show({ message: '완료된 조사 결과에서만 서비스를 생성할 수 있습니다.', color: 'red' });
      return;
    }
    // 등록도 첫 로고 await 전에 이전 request/retry·조회의 화면 권한과 중복 전송 키 수명을 끝낸다.
    const submittedSeq = requestSeqRef.current + 1;
    requestSeqRef.current = submittedSeq;
    clearPendingResearch();
    // 대체된 조회의 응답 권한뿐 아니라 대기도 종료하되 현재 job·근거·편집값은 유지한다.
    setJobLookup(previous => ({ ...previous, loading: false }));
    const submittedJobId = jobId;
    const supplementIds = supplements.records.filter(item => item.accepted).map(item => item.id);
    const isCurrent = () => requestSeqRef.current === submittedSeq && jobIdRef.current === submittedJobId;
    setActionError(null);
    materializePendingRef.current = true;
    setIsMaterializing(true);
    try {
      const logoUrl = await ensureUploadedLogo(isCurrent);
      if (!isCurrent()) return;
      if (!logoUrl) {
        // 고른 파일을 올리지 못한 이유는 업로드가 이미 알렸다.
        if (logoSelection?.kind !== 'file') {
          notifications.show({ message: '로고 파일을 올리거나 로고 URL을 직접 입력해주세요.', color: 'red' });
        }
        return;
      }
      const response = await materialize({
        variables: {
          input: {
            researchJobId: submittedJobId,
            ...(supplementIds.length ? { supplementIds } : {}),
            name: review.name.trim(),
            slug: review.slug.trim(),
            summary: review.summary.trim(),
            logoUrl,
            officialUrl: review.officialUrl.trim() || job.officialUrl,
            officialUrlConfirmed: isOfficialUrlConfirmed,
            ...(hasScopedFeatures && needsFeatureReview ? { featureConditionsReviewed: true } : {}),
            ...(hasSourceComparisons && needsFeatureReview ? { featureComparisonsReviewed: true } : {}),
            categoryIds: review.categoryIds,
            features: review.features
              .filter(feature => feature.excluded !== true)
              .map(feature => ({
                name: feature.name.trim(),
                summary: feature.summary.trim(),
                emoji: feature.emoji.trim() || '✨',
              })),
            tags: review.tags,
          },
        },
      });
      if (!isCurrent()) return;
      const slug = response.data?.materializeResearchedProduct?.slug;
      if (slug) {
        notifications.show({
          message: job.materializedProductId ? '기존 서비스로 이동합니다.' : '미발행 서비스가 생성되었습니다.',
          color: 'teal',
        });
        setJobLookup(previous => ({ ...previous, verifiedProductSlug: slug }));
        setMaterializedSlug(slug);
        stopPolling();
        navigate(`/products/${encodeURIComponent(slug)}`);
      }
    } catch (error) {
      // 서버 등록·이력은 유지하고 최신 action의 실패만 입력을 보존한 채 표시한다.
      if (isCurrent()) {
        setActionError({
          message: error instanceof Error && error.message ? error.message : '검토 등록에 실패했습니다.',
        });
      }
    } finally {
      if (isCurrent()) {
        materializePendingRef.current = false;
        setIsMaterializing(false);
      }
    }
  };

  const toggleCategory = (categoryId: string) => {
    if (materializePendingRef.current) return;
    setReview(previous => ({
      ...previous,
      categoryIds: previous.categoryIds.includes(categoryId)
        ? previous.categoryIds.filter(id => id !== categoryId)
        : [...previous.categoryIds, categoryId],
    }));
  };

  const sources = new Map(
    (result?.sources ?? []).map((source, index) => [
      source.id,
      { ...source, targetId: `${evidenceId}-source-${index}` },
    ])
  );
  const nameEvidence = { targetId: `${evidenceId}-name`, label: '서비스 이름', evidence: result?.name };
  const summaryEvidence = { targetId: `${evidenceId}-summary`, label: '요약', evidence: result?.summary };
  // 기능 초안은 조사 결과와 같은 순서를 유지하며 포함 여부만 바뀐다.
  const featureReviews = review.features.map((draft, index) => ({
    draft,
    scopeAnchors: result?.features?.[index]?.scopeAnchors ?? [],
    comparisons: result?.features?.[index]?.sourceComparisons ?? [],
    availability: result?.features?.[index]?.availability,
    citation: {
      targetId: `${evidenceId}-feature-${index}`,
      label: `기능 ${index + 1}`,
      evidence: result?.features?.[index],
    },
  }));

  // 회사/대안 후보는 읽기 전용 제안이다.
  const evidenceOfCandidate = (candidate: { anchors?: Array<{ sourceId: string }> | null }) =>
    Array.from(new Set((candidate.anchors ?? []).map(anchor => sources.get(anchor.sourceId))))
      .filter(source => source !== undefined)
      .map(source => source.hostname);
  const companyCandidate = result?.companyCandidate
    ? {
        label: result.companyCandidate.name,
        hostnames: evidenceOfCandidate(result.companyCandidate),
      }
    : null;
  const alternativeCandidates = (result?.alternativeCandidates ?? [])
    .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate?.name))
    .map(candidate => ({
      label: `${candidate.name}${candidate.website ? ` (${candidate.website})` : ''}`,
      hostnames: evidenceOfCandidate(candidate),
    }));

  return (
    <AdminPanel>
      <AdminSectionHeader title="URL로 서비스 조사" />
      <AdminSectionBody>
        {draftStorageError && (
          <div role="alert" className="flex flex-col gap-2 text-sm text-cherry-700">
            <p>
              이 브라우저에 초안을 저장하지 못했습니다. 현재 입력은 유지되지만 새로고침하면 사라질 수 있습니다. 저장에
              성공한 뒤 조사를 요청하거나 다른 편집본을 복원할 수 있습니다.
            </p>
            <Button type="button" variant="contained" color="secondary" onClick={() => setSaveAttempt(n => n + 1)}>
              초안 저장 다시 시도
            </Button>
          </div>
        )}
        {visibleOtherDrafts.length > 0 && (
          <details className="min-w-0 rounded-lg border border-dark-200 p-3">
            <summary className="cursor-pointer text-sm font-semibold">
              저장된 다른 편집본 ({visibleOtherDrafts.length}개)
            </summary>
            <p className="mt-2 text-xs text-dark-500" role="status">
              다른 탭의 변경은 현재 입력에 덮어쓰지 않습니다. 복원하면 현재 초안도 별도로 남습니다.
            </p>
            <ul className="mt-3 flex max-h-64 flex-col gap-3 overflow-auto">
              {visibleOtherDrafts.map(draft => (
                <li key={draft.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 break-words text-sm">
                    <p>{draft.workspace.review.name || '이름 없는 초안'}</p>
                    <p className="text-xs text-dark-500">{draft.workspace.review.summary}</p>
                    {draft.workspace.supplementQuestion && (
                      <p className="text-xs text-muted-foreground">보충 질문 · {draft.workspace.supplementQuestion}</p>
                    )}
                    <p className="text-xs text-dark-500">
                      {new Date(draft.updatedAt).toLocaleString('ko-KR', {
                        timeZone: 'Asia/Seoul',
                      })}{' '}
                      · {draft.id.slice(0, 8)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="contained"
                    color="secondary"
                    disabled={draftStorageError || isRequesting || isRetrying || isMaterializing}
                    aria-label={`${draft.workspace.review.name || '이름 없는 초안'} 편집본 복원`}
                    onClick={() => {
                      if (saveDraft(pendingResearchRef.current)) setRestoreRequest({ ...draft });
                    }}
                  >
                    이 편집본 복원
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <OfficialUrlSuggestions onSelect={setOfficialUrl} disabled={isRequesting || isRetrying || isMaterializing} />
        <form onSubmit={handleRequest} className="flex flex-col gap-3">
          <AdminField label="공식 사이트 URL" error={mutationError?.message}>
            <AdminInput
              name="officialUrl"
              value={officialUrl}
              onChange={event => setOfficialUrl(event.currentTarget.value)}
              placeholder="예: https://linear.app"
              disabled={isRequesting}
            />
          </AdminField>
          <ExistingProductCandidatesPanel candidates={urlCandidates} />
          <AdminActions>
            <Button
              type="submit"
              variant="contained"
              color="primary"
              disabled={isRequesting || !officialUrl.trim() || urlCandidates.status === 'loading'}
            >
              {isRequesting ? '조사 요청 중...' : requestButtonLabel}
            </Button>
            {pendingResearch?.kind === 'request' &&
              normalizedOfficialUrl.ok &&
              pendingResearch.officialUrl === normalizedOfficialUrl.url && (
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  disabled={isRequesting || isRetrying || isMaterializing || urlCandidates.status === 'loading'}
                  onClick={event => void handleRequest(event, true)}
                >
                  이전 요청과 별개로 새 조사
                </Button>
              )}
            {jobId && !materializedSlug && (
              <Button
                type="button"
                variant="contained"
                color="secondary"
                disabled={jobLoading || isPolling}
                onClick={handleRefresh}
              >
                {jobLoading ? '새로고침 중...' : isPolling ? '자동 확인 중...' : '결과 새로고침'}
              </Button>
            )}
            {job?.status === 'failed' && !materializedSlug && (
              <Button type="button" variant="contained" color="secondary" disabled={isRetrying} onClick={handleRetry}>
                {isRetrying ? '재조사 요청 중...' : retryButtonLabel}
              </Button>
            )}
          </AdminActions>
        </form>

        {jobId && (
          <p className="rounded-lg bg-muted/60 px-3 py-2 font-mono text-xs text-muted-foreground break-all">
            작업 ID: {jobId}
            {job?.status ? ` · 상태: ${job.status}` : ''}
            {job?.errorMessage ? ` · ${job.errorMessage}` : ''}
          </p>
        )}

        {materializedSlug && (
          <div className="flex flex-col items-start gap-2 rounded-lg border border-dark-200 p-3 text-sm">
            <h3 className="font-semibold text-dark-900">서비스 등록 완료</h3>
            {jobLoading ? (
              <p role="status">등록한 서비스를 확인하는 중입니다.</p>
            ) : jobLookup.verifiedProductSlug === materializedSlug ? (
              <Link href={`/products/${encodeURIComponent(materializedSlug)}`} className="underline">
                등록한 서비스 상세로 이동
              </Link>
            ) : (
              <>
                <p role="status">
                  {jobLookup.error
                    ? '등록한 서비스를 확인하지 못했습니다.'
                    : '저장된 주소에서 등록한 서비스를 찾을 수 없습니다.'}
                </p>
                <AdminActions>
                  {jobId && (
                    <Button
                      type="button"
                      variant="contained"
                      color="secondary"
                      onClick={() => void loadJob(jobId, materializedSlug)}
                    >
                      등록 서비스 다시 확인
                    </Button>
                  )}
                  <Link href="/products" className="underline">
                    서비스 목록에서 찾기
                  </Link>
                </AdminActions>
              </>
            )}
          </div>
        )}

        {jobMissing && !materializedSlug && (
          <p role="status" className="text-xs text-warning">
            조사 작업을 찾을 수 없습니다. 자동 확인을 중단했습니다. 결과를 새로고침하거나 URL로 새 조사를 요청해주세요.
            아래 수동 등록도 계속 사용할 수 있습니다. 저장된 편집값은 유지됩니다.
          </p>
        )}

        {job?.status === 'failed' && !materializedSlug && (
          <p className="text-xs text-cherry-700">
            조사가 실패했습니다. 기존 실패 작업은 그대로 두고 새 작업으로만 재조사합니다.
          </p>
        )}

        {result && (
          <div className="flex flex-col gap-3 rounded-lg border border-dark-200 p-3">
            <div className="flex flex-col gap-1">
              <p className="text-sm font-semibold">{result.name?.value}</p>
              {result.summary?.value && <p className="text-sm text-dark-600">{result.summary.value}</p>}
              <p className="text-xs text-dark-500">제안 slug: {result.suggestedSlug}</p>
              {cautions.length > 0 && <p className="text-xs text-warning">주의: {cautions.join(', ')}</p>}
              {omissions && <p className="text-xs text-warning">{omissions}</p>}
            </div>

            {canReviewCandidates && job?.status === 'completed' && (
              <ProductResearchSupplements
                key={job.id}
                parentJobId={job.id}
                supplements={supplements}
                question={supplementQuestion}
                onQuestionChange={question => {
                  setSupplementQuestion(question);
                  setSupplementSentAfter(undefined);
                }}
                onQuestionSending={question =>
                  setSupplementSentAfter(
                    supplements.ready
                      ? supplements.records.filter(record => record.question === question).map(record => record.id)
                      : undefined
                  )
                }
                onQuestionSent={handleSupplementQuestionSent}
                disabled={isMaterializing || acceptingSupplementOn.has(job.id)}
                onAcceptance={onSupplementAcceptance}
              />
            )}
            <form onSubmit={handleMaterialize} aria-busy={isMaterializing}>
              <fieldset disabled={isMaterializing || Boolean(materializedSlug)} className="flex min-w-0 flex-col gap-3">
                <AdminField label="서비스 이름">
                  <AdminInput
                    name="review-name"
                    value={review.name}
                    onChange={event => {
                      const nextValue = event.currentTarget.value;
                      setReview(previous => ({ ...previous, name: nextValue }));
                    }}
                  />
                </AdminField>
                <ResearchFieldEvidence field={nameEvidence} sources={sources}>
                  <ResearchProposalValues values={[{ original: result.name?.value, current: review.name }]} />
                </ResearchFieldEvidence>
                <AdminField label="주소">
                  <AdminInput
                    name="review-slug"
                    leadingText="darun.io/ko/products/"
                    value={review.slug}
                    onChange={event => {
                      const nextValue = event.currentTarget.value;
                      setReview(previous => ({ ...previous, slug: nextValue }));
                    }}
                  />
                </AdminField>
                <AdminField label="요약">
                  <AdminTextarea
                    name="review-summary"
                    rows={4}
                    value={review.summary}
                    onChange={event => {
                      const nextValue = event.currentTarget.value;
                      setReview(previous => ({ ...previous, summary: nextValue }));
                    }}
                  />
                </AdminField>
                <ResearchFieldEvidence field={summaryEvidence} sources={sources}>
                  <ResearchProposalValues values={[{ original: result.summary?.value, current: review.summary }]} />
                </ResearchFieldEvidence>
                <AdminField label="공식 URL">
                  <AdminInput
                    name="review-official-url"
                    value={review.officialUrl}
                    onChange={event => {
                      const nextValue = event.currentTarget.value;
                      setOfficialUrlConfirmation(null);
                      setReview(previous => ({ ...previous, officialUrl: nextValue }));
                    }}
                  />
                </AdminField>
                {review.officialUrl.trim() !== result.originalUrl && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={isOfficialUrlConfirmed}
                      onChange={event =>
                        setOfficialUrlConfirmation(
                          event.currentTarget.checked && jobId ? { jobId, url: review.officialUrl.trim() } : null
                        )
                      }
                    />
                    변경한 URL이 공식 사이트인지 직접 확인했습니다.
                  </label>
                )}

                <ExistingProductCandidatesPanel candidates={reviewCandidates} />
                <fieldset className="flex min-w-0 flex-col gap-1.5">
                  <legend className="mb-1.5 text-sm font-medium text-dark-900">카테고리 (선택, 비워둘 수 있음)</legend>
                  {categoriesLoading ? (
                    <p role="status" className="text-xs text-dark-500">
                      카테고리를 불러오는 중입니다.
                    </p>
                  ) : categoriesError ? (
                    <div role="alert" className="flex flex-col items-start gap-2 text-sm text-cherry-700">
                      <p>카테고리를 불러오지 못했습니다. 입력과 선택은 유지됩니다.</p>
                      <Button
                        type="button"
                        variant="contained"
                        color="secondary"
                        onClick={() => {
                          // 재조회 실패도 query의 오류 상태로 표시한다.
                          void refetchCategories().catch(() => undefined);
                        }}
                      >
                        카테고리 다시 시도
                      </Button>
                    </div>
                  ) : categories.length === 0 ? (
                    <p role="status" className="text-xs text-dark-500">
                      등록된 카테고리가 없습니다. 미분류로 등록할 수 있습니다.
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    {categories.map((category, index) => {
                      const reasons = new Set(
                        result.categoryCandidates?.flatMap(({ categoryId, reason }) =>
                          categoryId === category.id && reason ? [reason] : []
                        )
                      );
                      const reasonId = `${evidenceId}-category-${index}`;
                      return (
                        <div key={category.id} className="min-w-0 rounded-md bg-surface-100 p-2 text-xs text-dark-700">
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              className="h-4 w-4 shrink-0"
                              checked={review.categoryIds.includes(category.id)}
                              onChange={() => toggleCategory(category.id)}
                              aria-describedby={reasons.size > 0 ? reasonId : undefined}
                            />
                            <span className="min-w-0 [overflow-wrap:anywhere]">{category.labelKo}</span>
                          </label>
                          {reasons.size > 0 && (
                            <div id={reasonId} className="mt-1 [overflow-wrap:anywhere]">
                              <p className="font-medium">추천 이유</p>
                              <ul className="list-disc pl-4">
                                {Array.from(reasons, reason => (
                                  <li key={reason}>{reason}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </fieldset>

                {featureReviews.map(({ draft: feature, citation, scopeAnchors, comparisons, availability }, index) => (
                  <div key={`feature-${index}`} className="flex flex-col gap-2 rounded-lg bg-black/[0.02] p-2">
                    <label className="flex flex-wrap items-center gap-2 text-sm text-dark-900">
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0"
                        checked={feature.excluded !== true}
                        onChange={event =>
                          updateFeature(index, {
                            excluded: !event.currentTarget.checked,
                            comparisonReviewed: undefined,
                          })
                        }
                      />
                      <span>{`기능 ${index + 1} 등록에 포함`}</span>
                    </label>
                    <ResearchFeatureAvailability availability={availability} sources={sources} />
                    <fieldset disabled={feature.excluded === true} className="flex min-w-0 flex-col gap-2">
                      <AdminField label={`기능 ${index + 1} 이름`} error={featureErrors[index]?.name}>
                        <AdminInput
                          value={feature.name}
                          onChange={event => {
                            const nextValue = event.currentTarget.value;
                            updateFeature(index, {
                              name: nextValue,
                              scopeReviewed: undefined,
                              comparisonReviewed: undefined,
                            });
                          }}
                        />
                      </AdminField>
                      <AdminField
                        label={`기능 ${index + 1} 설명`}
                        help={`${PRODUCT_RESEARCH_FEATURE_SUMMARY_MAX_LENGTH}자 이내로 입력해 주세요.`}
                        error={featureErrors[index]?.summary}
                      >
                        <AdminTextarea
                          rows={3}
                          value={feature.summary}
                          onChange={event => {
                            const nextValue = event.currentTarget.value;
                            updateFeature(index, {
                              summary: nextValue,
                              scopeReviewed: undefined,
                              comparisonReviewed: undefined,
                            });
                          }}
                        />
                      </AdminField>
                      <AdminField label={`기능 ${index + 1} 이모지`} error={featureErrors[index]?.emoji}>
                        <AdminInput
                          value={feature.emoji}
                          onChange={event => {
                            const nextValue = event.currentTarget.value;
                            updateFeature(index, { emoji: nextValue });
                          }}
                        />
                      </AdminField>
                    </fieldset>
                    {comparisons.length > 0 && (
                      <ResearchFeatureSourceComparisons
                        id={`${citation.targetId}-source-comparisons`}
                        comparisons={comparisons}
                        sources={sources}
                        pending={needsFeatureReview && feature.comparisonReviewed !== true}
                      >
                        {needsFeatureReview && feature.excluded !== true && (
                          <label className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4 shrink-0"
                              checked={feature.comparisonReviewed === true}
                              onChange={event =>
                                updateFeature(index, { comparisonReviewed: event.currentTarget.checked })
                              }
                              aria-describedby={`${citation.targetId}-source-comparisons`}
                            />
                            <span>{`기능 ${index + 1}의 출처별 설명을 확인하고 작성한 내용으로 등록합니다`}</span>
                          </label>
                        )}
                      </ResearchFeatureSourceComparisons>
                    )}
                    <ResearchFeatureConditions
                      id={`${citation.targetId}-scope`}
                      anchors={scopeAnchors}
                      sources={sources}
                    >
                      {needsFeatureReview && feature.excluded !== true && (
                        <label className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 shrink-0"
                            checked={feature.scopeReviewed === true}
                            onChange={event => updateFeature(index, { scopeReviewed: event.currentTarget.checked })}
                            aria-describedby={`${citation.targetId}-scope`}
                          />
                          <span>{`기능 ${index + 1} 이름과 설명에 원문 조건을 반영했습니다`}</span>
                        </label>
                      )}
                    </ResearchFeatureConditions>
                    <ResearchFieldEvidence field={citation} sources={sources}>
                      <ResearchProposalValues
                        values={[
                          { label: '이름', original: citation.evidence?.name, current: feature.name },
                          { label: '설명', original: citation.evidence?.summary, current: feature.summary },
                          { label: '이모지', original: citation.evidence?.emoji, current: feature.emoji },
                        ]}
                      />
                    </ResearchFieldEvidence>
                  </div>
                ))}

                <HeldResearchFeatures features={result.heldFeatures} sources={sources} />

                <AdminField
                  label="태그 (쉼표 구분)"
                  help={`최대 ${PRODUCT_RESEARCH_MAX_TAGS}개. 등록된 별칭을 입력하면 대표 태그로 저장합니다.`}
                  error={tagsError}
                >
                  <AdminInput
                    name="review-tags"
                    value={tagsInput ?? review.tags.join(',')}
                    onChange={event => {
                      const nextValue = event.currentTarget.value;
                      setTagsInput(nextValue);
                      setReview(previous => ({ ...previous, tags: parseTagsInput(nextValue) }));
                    }}
                    placeholder="예: 협업, 생산성"
                  />
                </AdminField>

                <AdminField label="로고 파일">
                  <div className="flex flex-col gap-2">
                    <AdminInput
                      key={logoInputKey}
                      name="review-logo-file"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={isMaterializing}
                      onChange={handleLogoFileChange}
                    />
                    {(logoPreviewUrl || logoSelection?.kind === 'url') && (
                      <div className="flex items-center gap-3">
                        <LogoImage
                          src={logoSelection?.kind === 'url' ? logoSelection.logoUrl.trim() : logoPreviewUrl}
                          fallbackSrc="/images/default-product-icon.svg"
                          width={48}
                          height={48}
                          alt="조사 로고 미리보기"
                          className="h-12 w-12 rounded-lg border border-border bg-background object-contain p-1"
                        />
                        <span className="text-xs text-muted-foreground">
                          {logoSelection?.kind === 'file' ? logoSelection.fileName : '선택된 로고 미리보기'}
                        </span>
                      </div>
                    )}
                    {uploadedLogoUrl && uploadedLogoUrl === review.logoUrl.trim() && (
                      <span className="break-all text-xs text-muted-foreground">업로드 완료: {uploadedLogoUrl}</span>
                    )}
                    {logoSelection?.kind === 'missing-file' && (
                      <output className="block text-xs text-warning">
                        선택했던 파일({logoSelection.fileName})은 복원할 수 없습니다. 로고 파일을 다시 선택해주세요.
                      </output>
                    )}
                  </div>
                </AdminField>
                <AdminField label="또는 로고 URL 직접 입력">
                  <AdminInput
                    name="review-logo-url"
                    value={review.logoUrl}
                    disabled={isMaterializing}
                    placeholder="https://..."
                    onChange={event => {
                      const nextUrl = event.currentTarget.value;
                      setReview(previous => ({ ...previous, logoUrl: nextUrl }));
                      setLogoSelection(nextUrl.trim() ? { kind: 'url', logoUrl: nextUrl } : null);
                      if (!nextUrl.trim()) setUploadedLogoUrl(null);
                      clearLogoFile();
                    }}
                  />
                </AdminField>

                <AdminActions>
                  {(logoSelection || uploadedLogoUrl || review.logoUrl.trim()) && (
                    <Button
                      type="button"
                      variant="contained"
                      color="secondary"
                      disabled={isMaterializing}
                      onClick={() => {
                        setLogoSelection(null);
                        setUploadedLogoUrl(null);
                        setReview(previous => ({ ...previous, logoUrl: '' }));
                        clearLogoFile();
                      }}
                    >
                      로고 선택 취소
                    </Button>
                  )}
                  {!materializedSlug && (
                    <Button
                      type="submit"
                      variant="contained"
                      color="primary"
                      disabled={
                        isMaterializing ||
                        !supplements.ready ||
                        (jobId !== null && acceptingSupplementOn.has(jobId)) ||
                        job?.status !== 'completed' ||
                        hasFeatureErrors ||
                        hasUnreviewedScopes ||
                        hasUnreviewedComparisons ||
                        sourceComparisonsUnavailable ||
                        scopeEvidenceUnavailable ||
                        reviewCandidates.status === 'loading'
                      }
                    >
                      {isMaterializing ? '생성 중...' : '검토 내용으로 미발행 생성'}
                    </Button>
                  )}
                </AdminActions>
                {scopeEvidenceUnavailable && (
                  <output className="block text-sm text-dark-700">
                    기능 조건을 아직 불러올 수 없습니다. 결과를 새로고침해 주세요.
                  </output>
                )}
                {sourceComparisonsUnavailable && (
                  <output className="block text-sm text-dark-700">
                    기능의 출처 비교를 불러올 수 없습니다. 결과를 새로고침해 주세요.
                  </output>
                )}
                <p className="text-xs text-dark-500">
                  생성된 서비스는 미발행 상태이며 자동 발행·색인·번역·Description이 실행되지 않습니다.
                </p>
              </fieldset>
            </form>

            <div className="flex flex-col gap-2">
              <ResearchSourceList
                sources={sources}
                fields={[nameEvidence, summaryEvidence, ...featureReviews.map(({ citation }) => citation)]}
              />
              {companyCandidate && (
                <p className="text-xs text-dark-500">
                  회사 후보(읽기 전용 제안): {companyCandidate.label}
                  {companyCandidate.hostnames.length > 0 && ` · 근거: ${companyCandidate.hostnames.join(', ')}`}
                </p>
              )}
              {alternativeCandidates.length > 0 && (
                <p className="text-xs text-dark-500">
                  대안 후보(읽기 전용 제안):{' '}
                  {alternativeCandidates
                    .map(
                      candidate =>
                        `${candidate.label}${candidate.hostnames.length > 0 ? ` (근거: ${candidate.hostnames.join(', ')})` : ''}`
                    )
                    .join(', ')}
                </p>
              )}
            </div>
          </div>
        )}
      </AdminSectionBody>
    </AdminPanel>
  );
};
