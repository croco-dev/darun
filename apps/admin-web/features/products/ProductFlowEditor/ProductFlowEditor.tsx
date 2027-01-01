'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import { flowBranchRanges } from '@darun/products-domain/flow-branches';
import { getVisualTextLengthError } from '@darun/products-domain/visual-text';
import {
  CreateProductFlowOnEditorDocument,
  UpdateProductFlowOnEditorDocument,
  GetProductScreenshotsOnFlowEditorDocument,
  GetProductFlowOnEditorDocument,
  type ProductFlowStepInput,
  type VisualFlowType,
  type VisualPlatform,
} from '@darun/provider-graphql';
import { ArrowDown, ArrowUp, Button, Check, ImageOff, Loader2, Plus, X, cn, focusRingClassName } from '@darun/ui';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminSelect,
  AdminTextarea,
  useUnsavedChangesGuard,
} from '@darun/ui-admin';
import { getMissingGraphQLFields, withoutGraphQLFields } from '@darun/utils-apollo-client/client';
import { Link } from '@darun/utils-router';
import { notifications } from '@mantine/notifications';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { FlowWritesDisabledNotice } from '../FlowWritesDisabledNotice';

gql`
  query GetProductScreenshotsOnFlowEditor($slug: String!) {
    canCreateFlowBranches
    canCreateFlowStudies
    tempProductBySlug(slug: $slug) {
      id
      screenshots {
        id
        imageUrl
        imageAlt
        title
        platform
      }
    }
  }

  query GetProductFlowOnEditor($id: String!) {
    adminProductFlow(id: $id) {
      id
      product {
        id
        slug
      }
      title
      description
      platform
      flowType
      steps {
        position
        caption
        branchLabel
        branchTargetScreenshotId
        studyQuestion
        studyExplanation
        studyTargetScreenshotId
        screenshot {
          id
          imageUrl
          imageAlt
          title
          platform
        }
      }
    }
  }

  mutation CreateProductFlowOnEditor($input: CreateProductFlowInput!) {
    createProductFlow(input: $input) {
      flow {
        id
      }
    }
  }

  mutation UpdateProductFlowOnEditor($input: UpdateProductFlowInput!) {
    updateProductFlow(input: $input) {
      flow {
        id
      }
    }
  }
`;

type FlowEditorProps = {
  slug: string;
  flowId?: string;
  onSaved: (flowId: string) => void;
  onCancel: () => void;
};

type ScreenshotOption = {
  id: string;
  imageUrl: string;
  imageAlt: string;
  title: string | null;
  platform: string | null;
};

const branchFields = new Set(['branchLabel', 'branchTargetScreenshotId']);
const studyFields = new Set(['studyQuestion', 'studyExplanation', 'studyTargetScreenshotId']);
const stepFields = new Set([...branchFields, ...studyFields]);
const legacyFlowDocument = withoutGraphQLFields(GetProductFlowOnEditorDocument, stepFields);
const branchFlowDocument = withoutGraphQLFields(GetProductFlowOnEditorDocument, studyFields);
const capabilityFields = new Set(['canCreateFlowBranches', 'canCreateFlowStudies']);
const branchScreenshotsDocument = withoutGraphQLFields(
  GetProductScreenshotsOnFlowEditorDocument,
  new Set(['canCreateFlowStudies'])
);
const legacyScreenshotsDocument = withoutGraphQLFields(GetProductScreenshotsOnFlowEditorDocument, capabilityFields);

type StepDraft = {
  screenshotId: string;
  caption: string;
  branchLabel?: string | null;
  branchTargetScreenshotId?: string | null;
  studyQuestion?: string;
  studyExplanation?: string;
  studyTargetScreenshotId?: string;
};

const PLATFORM_OPTIONS: Array<{ value: VisualPlatform; label: string }> = [
  { value: 'WEB', label: '웹' },
  { value: 'IOS', label: 'iOS' },
  { value: 'ANDROID', label: '안드로이드' },
];

const FLOW_TYPE_OPTIONS: Array<{ value: VisualFlowType; label: string }> = [
  { value: 'ONBOARDING', label: '온보딩' },
  { value: 'SIGN_UP', label: '회원가입' },
  { value: 'SIGN_IN', label: '로그인' },
  { value: 'SEARCH', label: '검색' },
  { value: 'CHECKOUT', label: '결제' },
  { value: 'SETTINGS', label: '설정' },
  { value: 'OTHER', label: '기타' },
];

const MIN_STEPS = 2;
const MAX_STEPS = 50;

type FlowDraft = {
  readonly title: string;
  readonly description: string;
  readonly platform: VisualPlatform;
  readonly flowType: VisualFlowType;
  readonly steps: readonly StepDraft[];
};

const EMPTY_FLOW: FlowDraft = { title: '', description: '', platform: 'WEB', flowType: 'ONBOARDING', steps: [] };

function isSameFlow(a: FlowDraft, b: FlowDraft) {
  return (
    a.title === b.title &&
    a.description === b.description &&
    a.platform === b.platform &&
    a.flowType === b.flowType &&
    a.steps.length === b.steps.length &&
    a.steps.every(
      (step, index) =>
        step.screenshotId === b.steps[index]?.screenshotId &&
        step.caption === b.steps[index]?.caption &&
        step.studyQuestion === b.steps[index]?.studyQuestion &&
        step.studyExplanation === b.steps[index]?.studyExplanation &&
        step.studyTargetScreenshotId === b.steps[index]?.studyTargetScreenshotId &&
        step.branchLabel === b.steps[index]?.branchLabel &&
        step.branchTargetScreenshotId === b.steps[index]?.branchTargetScreenshotId
    )
  );
}

function rejectsFlowRequestIdBeforeExecution(error: unknown) {
  if (!CombinedGraphQLErrors.is(error) || error.errors.length !== 1) return false;

  const [entry] = error.errors;
  return (
    !entry.path &&
    entry.extensions?.code === 'BAD_USER_INPUT' &&
    entry.message.startsWith('Variable "$input" got invalid value ') &&
    entry.message.endsWith('; Field "requestId" is not defined by type "CreateProductFlowInput".')
  );
}

const hasErrorCode = (error: unknown, code: string) =>
  CombinedGraphQLErrors.is(error) && error.errors.some(item => item.extensions?.code === code);

function StepImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src && failedSrc === src);
  const sizeClasses = className ?? 'h-20 w-32 shrink-0';

  if (failed) {
    return (
      <div className={cn('flex items-center justify-center rounded-md bg-muted text-muted-foreground', sizeClasses)}>
        <ImageOff size={18} aria-hidden />
      </div>
    );
  }
  return (
    <img src={src} alt={alt} className={cn('rounded-md object-cover', sizeClasses)} onError={() => setFailedSrc(src)} />
  );
}

export const ProductFlowEditor = ({ slug, flowId, onSaved, onCancel }: FlowEditorProps) => {
  const isEdit = flowId !== undefined;
  const client = useApolloClient();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [platform, setPlatform] = useState<VisualPlatform>('WEB');
  const [flowType, setFlowType] = useState<VisualFlowType>('ONBOARDING');
  const [steps, setSteps] = useState<StepDraft[]>([]);
  const [hydratedFromServer, setHydratedFromServer] = useState(!isEdit);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [legacyCreateUnconfirmed, setLegacyCreateUnconfirmed] = useState(false);
  const saveInFlight = useRef(false);
  const createRequestId = useRef<string | null>(null);
  const legacyCreateSent = useRef(false);
  const createFailureNotification = useRef<string | undefined>(undefined);
  const [pendingPlatform, setPendingPlatform] = useState<VisualPlatform | null>(null);

  const currentScreenshots = useQuery(GetProductScreenshotsOnFlowEditorDocument, { variables: { slug } });
  const missingCapabilities = getMissingGraphQLFields(currentScreenshots.error, 'Query', capabilityFields);
  const missingCapability = !!missingCapabilities;
  const legacyScreenshots = useQuery<typeof currentScreenshots.data, { slug: string }>(
    missingCapabilities?.has('canCreateFlowBranches') ? legacyScreenshotsDocument : branchScreenshotsDocument,
    {
      variables: { slug },
      skip: !missingCapability,
      fetchPolicy: 'no-cache',
    }
  );
  const screenshotsResult = missingCapability ? legacyScreenshots : currentScreenshots;
  const variables = { id: flowId ?? '' };
  const currentFlow = useQuery(GetProductFlowOnEditorDocument, { variables, skip: !isEdit });
  const missingSteps = getMissingGraphQLFields(currentFlow.error, 'VisualFlowStep', stepFields);
  const legacy = isEdit && !!missingSteps;
  const missingBranches = !!missingSteps?.has('branchLabel') || !!missingSteps?.has('branchTargetScreenshotId');
  const legacyFlow = useQuery<typeof currentFlow.data, typeof variables>(
    missingBranches ? legacyFlowDocument : branchFlowDocument,
    {
      variables,
      skip: !legacy,
      fetchPolicy: 'no-cache',
    }
  );
  const flowResult = legacy ? legacyFlow : currentFlow;
  const writesDisabled = screenshotsResult.data?.canCreateFlowBranches === false;
  const canBranch = isEdit ? !missingBranches : screenshotsResult.data?.canCreateFlowBranches === true;
  const canStudy = isEdit ? !legacy : currentScreenshots.data?.canCreateFlowStudies === true;

  const screenshots: ScreenshotOption[] = useMemo(
    () =>
      (screenshotsResult.data?.tempProductBySlug?.screenshots ?? []).flatMap(shot =>
        shot
          ? [
              {
                id: shot.id ?? '',
                imageUrl: shot.imageUrl ?? '',
                imageAlt: shot.imageAlt ?? '',
                title: shot.title ?? null,
                platform: shot.platform ?? null,
              },
            ]
          : []
      ),
    [screenshotsResult.data]
  );

  // 편집 대상 플로를 한 번만 반영한다. 이후 서버 재조회가 로컬 편집 내용을 덮어쓰지 않는다.
  const serverFlow = flowResult.data?.adminProductFlow;
  const matchesProduct = serverFlow?.product.slug === slug;
  const screenshotById = useMemo(() => {
    const result = new Map<string, ScreenshotOption>();
    if (matchesProduct) {
      for (const step of serverFlow?.steps ?? []) {
        if (step?.screenshot) result.set(step.screenshot.id, step.screenshot);
      }
    }
    for (const shot of screenshots) result.set(shot.id, shot);
    return result;
  }, [matchesProduct, serverFlow, screenshots]);
  const loadedFlow = useMemo<FlowDraft>(
    () =>
      isEdit && serverFlow && matchesProduct
        ? {
            title: serverFlow.title ?? '',
            description: serverFlow.description ?? '',
            platform: (serverFlow.platform as VisualPlatform) ?? 'WEB',
            flowType: (serverFlow.flowType as VisualFlowType) ?? 'ONBOARDING',
            steps: (serverFlow.steps ?? []).flatMap(step =>
              step?.screenshot?.id
                ? [
                    {
                      screenshotId: step.screenshot.id,
                      caption: step.caption ?? '',
                      branchLabel: step.branchLabel ?? undefined,
                      branchTargetScreenshotId: step.branchTargetScreenshotId ?? undefined,
                      studyQuestion: step.studyQuestion ?? undefined,
                      studyExplanation: step.studyExplanation ?? undefined,
                      studyTargetScreenshotId: step.studyTargetScreenshotId ?? undefined,
                    },
                  ]
                : []
            ),
          }
        : EMPTY_FLOW,
    [isEdit, serverFlow, matchesProduct]
  );
  const leaveGuard = useUnsavedChangesGuard(
    hydratedFromServer &&
      !saving &&
      !saved &&
      !isSameFlow({ title, description, platform, flowType, steps }, loadedFlow)
  );
  useEffect(() => {
    if (isEdit && !hydratedFromServer && serverFlow && matchesProduct) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버 플로 데이터 초기 동기화에 필요
      setHydratedFromServer(true);
      setTitle(loadedFlow.title);
      setDescription(loadedFlow.description);
      setPlatform(loadedFlow.platform);
      setFlowType(loadedFlow.flowType);
      setSteps([...loadedFlow.steps]);
    }
  }, [isEdit, hydratedFromServer, serverFlow, matchesProduct, loadedFlow]);

  const [createFlow] = useMutation(CreateProductFlowOnEditorDocument);
  const [updateFlow] = useMutation(UpdateProductFlowOnEditorDocument);

  const moveStep = (index: number, direction: -1 | 1) => {
    if (saving) return;
    setSteps(current => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) {
        return current;
      }
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeStep = (index: number) => {
    if (saving) return;
    setSteps(current => current.filter((_, i) => i !== index));
  };

  const addStep = (screenshotId: string) => {
    if (saving || steps.some(step => step.screenshotId === screenshotId) || steps.length >= MAX_STEPS) return;
    const nextSteps = [...steps, { screenshotId, caption: '' }];
    setSteps(nextSteps);
    if (
      nextSteps.length >= MAX_STEPS ||
      usableScreenshots.every(shot => nextSteps.some(step => step.screenshotId === shot.id))
    ) {
      setPickMode(false);
    }
  };

  const stepsOnPlatform = (nextPlatform: VisualPlatform) =>
    steps.filter(step => screenshotById.get(step.screenshotId)?.platform === nextPlatform);

  const applyPlatformChange = (nextPlatform: VisualPlatform) => {
    setPlatform(nextPlatform);
    setSteps(stepsOnPlatform(nextPlatform));
    setPickMode(false);
    setPendingPlatform(null);
  };

  const requestPlatformChange = (nextPlatform: VisualPlatform) => {
    if (stepsOnPlatform(nextPlatform).length < steps.length) {
      setPendingPlatform(nextPlatform);
      return;
    }
    applyPlatformChange(nextPlatform);
  };

  const updateStep = (index: number, patch: Partial<StepDraft>) => {
    setSteps(current => current.map((step, i) => (i === index ? { ...step, ...patch } : step)));
  };

  const usableScreenshots = screenshots.filter(shot => shot.platform === platform);
  const pickedIds = new Set(steps.map(step => step.screenshotId));
  const unclassifiedCount = screenshots.filter(shot => !shot.platform && !pickedIds.has(shot.id)).length;
  const selectableScreenshots = usableScreenshots.filter(shot => !pickedIds.has(shot.id));

  const ranges = flowBranchRanges(steps);
  const studyTargets = steps.map((_, index) =>
    index + 1 < ranges[index].end ? steps[index + 1]?.screenshotId : undefined
  );
  const incompleteStudy = steps.some(
    (step, index) =>
      step.studyTargetScreenshotId &&
      step.studyTargetScreenshotId === studyTargets[index] &&
      (!step.studyQuestion?.trim() || !step.studyExplanation?.trim())
  );
  const branchErrors = steps.map((step, index) => {
    if (!step.branchTargetScreenshotId) return null;
    if (!ranges[index].valid) {
      return '현재 경로에서 갈 수 없는 화면입니다. 분기 화면을 다시 선택하거나 분기를 해제해 주세요.';
    }
    return step.branchLabel?.trim() ? null : '분기 조건을 입력해 주세요.';
  });
  const titleError = getVisualTextLengthError('flowTitle', title);
  const descriptionError = getVisualTextLengthError('flowDescription', description);
  const stepTextErrors = steps.map((step, index) => {
    const studying = step.studyTargetScreenshotId && step.studyTargetScreenshotId === studyTargets[index];
    return {
      caption: getVisualTextLengthError('flowCaption', step.caption),
      studyQuestion: studying ? getVisualTextLengthError('flowStudyQuestion', step.studyQuestion) : null,
      studyExplanation: studying ? getVisualTextLengthError('flowStudyExplanation', step.studyExplanation) : null,
      branchLabel: step.branchTargetScreenshotId ? getVisualTextLengthError('flowBranchLabel', step.branchLabel) : null,
    };
  });
  const hasTextTooLong =
    Boolean(titleError || descriptionError) || stepTextErrors.some(errors => Object.values(errors).some(Boolean));

  const canSave =
    (!isEdit || matchesProduct) &&
    hydratedFromServer &&
    !saving &&
    !writesDisabled &&
    !legacyCreateUnconfirmed &&
    title.trim().length > 0 &&
    steps.length >= MIN_STEPS &&
    steps.length <= MAX_STEPS &&
    !incompleteStudy &&
    !hasTextTooLong &&
    !branchErrors.some(Boolean);

  const reportSaveFailure = (fallback: string, error?: unknown) => {
    const rejectedAsDisabled = hasErrorCode(error, 'product-flow/writes-disabled');
    if (legacyCreateSent.current) {
      if (!rejectedAsDisabled) {
        setLegacyCreateUnconfirmed(true);
        return;
      }
      // The API rejects a disabled write before saving anything, so the next attempt starts over.
      legacyCreateSent.current = false;
      createRequestId.current = null;
    }

    let message = fallback;
    if (rejectedAsDisabled) {
      message = '지금은 플로 저장이 꺼져 있습니다. 작성한 내용은 그대로 두었으니 저장이 켜지면 다시 시도해 주세요.';
    } else if (!isEdit && hasErrorCode(error, 'IDEMPOTENCY_KEY_CONFLICT')) {
      message = '이미 저장된 플로와 입력 내용이 다릅니다. 상품 상세의 플로 목록에서 저장된 항목을 확인해 주세요.';
    }
    const notificationId = notifications.show({ title: '저장 실패', message, color: 'red' });
    if (!isEdit) createFailureNotification.current = notificationId;
  };

  const handleSave = async () => {
    if (!canSave || saveInFlight.current || legacyCreateSent.current) {
      return;
    }
    const input = {
      title: title.trim(),
      description: description.trim(),
      platform,
      flowType,
      steps: steps.map((step, index) => {
        const previous = loadedFlow.steps.find(savedStep => savedStep.screenshotId === step.screenshotId);
        const inputStep: ProductFlowStepInput = { screenshotId: step.screenshotId, caption: step.caption.trim() };
        if (step.studyTargetScreenshotId && step.studyTargetScreenshotId === studyTargets[index]) {
          inputStep.studyTargetScreenshotId = step.studyTargetScreenshotId;
          inputStep.studyQuestion = step.studyQuestion?.trim();
          inputStep.studyExplanation = step.studyExplanation?.trim();
        } else if (previous?.studyTargetScreenshotId) {
          inputStep.studyTargetScreenshotId = null;
          inputStep.studyQuestion = null;
          inputStep.studyExplanation = null;
        }
        if (step.branchTargetScreenshotId) {
          return {
            ...inputStep,
            branchLabel: step.branchLabel?.trim(),
            branchTargetScreenshotId: step.branchTargetScreenshotId,
          };
        }
        return previous?.branchTargetScreenshotId
          ? { ...inputStep, branchLabel: null, branchTargetScreenshotId: null }
          : inputStep;
      }),
    };
    saveInFlight.current = true;
    setSaving(true);
    try {
      let savedId = flowId;
      if (isEdit && flowId) {
        await updateFlow({ variables: { input: { id: flowId, ...input } } });
      } else {
        const firstAttempt = createRequestId.current === null;
        const requestId = (createRequestId.current ??= crypto.randomUUID());
        if (createFailureNotification.current) {
          notifications.hide(createFailureNotification.current);
          createFailureNotification.current = undefined;
        }
        const createInput = { productSlug: slug, ...input };
        const result = await createFlow({ variables: { input: { ...createInput, requestId } } }).catch(error => {
          // A previous attempt may already have committed on a newer API.
          if (!firstAttempt || !rejectsFlowRequestIdBeforeExecution(error)) throw error;
          legacyCreateSent.current = true;
          return createFlow({ variables: { input: createInput } });
        });
        savedId = result.data?.createProductFlow?.flow?.id;
      }
      if (savedId) {
        // 목록이 unmount된 경우에도 다음 진입에서 저장값을 읽는다. 후속 조회는 저장 성공과 분리한다.
        client.cache.batch({
          update(cache) {
            cache.evict({ id: 'ROOT_QUERY', fieldName: 'adminProductFlowSummaries', args: { productSlug: slug } });
            cache.evict({ id: 'ROOT_QUERY', fieldName: 'adminProductFlow', args: { id: savedId } });
          },
        });
        setSaved(true);
        onSaved(savedId);
      } else {
        reportSaveFailure('플로 생성 결과를 확인할 수 없습니다.');
      }
    } catch (error) {
      reportSaveFailure('플로를 저장하지 못했습니다. 입력 내용을 확인한 뒤 다시 시도해 주세요.', error);
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  if (isEdit && flowResult.loading) {
    return <AdminLoadingState title="플로를 불러오는 중입니다." description="" />;
  }

  if (isEdit && flowResult.error && !serverFlow) {
    return (
      <AdminErrorState
        title="플로를 불러오지 못했습니다."
        error={flowResult.error}
        action={
          <Button type="button" variant="contained" color="primary" onClick={() => flowResult.refetch()}>
            다시 시도
          </Button>
        }
      />
    );
  }

  if (isEdit && !serverFlow) {
    return (
      <AdminEmptyState
        title="플로를 찾을 수 없습니다."
        description="삭제되었거나 존재하지 않는 플로입니다."
        action={
          <Button as="a" href={`/products/${encodeURIComponent(slug)}`} variant="contained" color="primary">
            상품으로 돌아가기
          </Button>
        }
      />
    );
  }

  if (isEdit && serverFlow && !matchesProduct) {
    return (
      <AdminEmptyState
        title="다른 상품에 속한 플로입니다."
        description="이 플로가 속한 상품의 편집 화면에서 수정해 주세요."
        action={
          <Button
            as="a"
            href={`/products/${encodeURIComponent(serverFlow.product.slug)}/flows/${encodeURIComponent(serverFlow.id)}/edit`}
            variant="contained"
            color="primary"
          >
            소속 상품에서 플로 수정
          </Button>
        }
      />
    );
  }

  let screenshotListStatus: ReactNode = null;
  if (screenshotsResult.loading) {
    screenshotListStatus = (
      <output className="block text-sm text-muted-foreground">스크린샷을 불러오는 중입니다.</output>
    );
  } else if (screenshotsResult.error) {
    screenshotListStatus = (
      <AdminErrorState
        title="스크린샷을 불러오지 못했습니다."
        description="입력한 내용은 유지됩니다. 스크린샷을 다시 불러와 주세요."
        error={screenshotsResult.error}
        action={
          <Button
            type="button"
            variant="contained"
            color="primary"
            onClick={() => void screenshotsResult.refetch().catch(() => undefined)}
          >
            스크린샷 다시 불러오기
          </Button>
        }
      />
    );
  } else if (usableScreenshots.length === 0) {
    screenshotListStatus = (
      <output className="block text-sm text-muted-foreground">이 플랫폼에 등록된 스크린샷이 없습니다.</output>
    );
  }

  const pendingPlatformLabel = PLATFORM_OPTIONS.find(option => option.value === pendingPlatform)?.label;
  const pendingRemovedCount = pendingPlatform ? steps.length - stepsOnPlatform(pendingPlatform).length : 0;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {writesDisabled && <FlowWritesDisabledNotice />}
      <fieldset disabled={saving || writesDisabled} aria-busy={saving} className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-col gap-4 rounded-lg border border-border bg-muted/40 p-4">
          <AdminField label="제목" error={titleError}>
            <AdminInput
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="예: 회원가입"
              className="bg-background"
            />
          </AdminField>
          <AdminField label="설명" optional error={descriptionError}>
            <AdminTextarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={3}
              placeholder="플로가 보여주는 흐름을 설명해 주세요."
              className="bg-background"
            />
          </AdminField>
          <div className="grid gap-4 sm:grid-cols-2">
            <AdminField label="플랫폼">
              <AdminSelect value={platform} onChange={e => requestPlatformChange(e.target.value as VisualPlatform)}>
                {PLATFORM_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </AdminSelect>
            </AdminField>
            <AdminField label="플로 유형">
              <AdminSelect value={flowType} onChange={e => setFlowType(e.target.value as VisualFlowType)}>
                {FLOW_TYPE_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </AdminSelect>
            </AdminField>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              단계{' '}
              <span className="font-normal tabular-nums text-muted-foreground">
                ({steps.length}/{MAX_STEPS})
              </span>
            </h2>
            <div className="flex items-center gap-1.5">
              {pickMode && (
                <Button type="button" variant="text" color="secondary" size="sm" onClick={() => setPickMode(false)}>
                  선택 닫기
                </Button>
              )}
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                onClick={() => setPickMode(true)}
                className="inline-flex items-center gap-1.5 motion-reduce:transform-none"
                disabled={
                  screenshotsResult.loading ||
                  Boolean(screenshotsResult.error) ||
                  steps.length >= MAX_STEPS ||
                  selectableScreenshots.length === 0
                }
              >
                <Plus size={16} className="shrink-0" aria-hidden="true" />
                단계 추가
              </Button>
            </div>
          </div>
          {steps.length < MIN_STEPS && (
            <p className="text-xs text-muted-foreground break-words [word-break:keep-all]" role="status">
              플로는 {MIN_STEPS}단계 이상으로 구성해 주세요.
            </p>
          )}
          {screenshotListStatus}
          {!screenshotsResult.loading && !screenshotsResult.error && unclassifiedCount > 0 && (
            <p className="text-sm text-muted-foreground break-words [word-break:keep-all]">
              플랫폼이 미분류인 스크린샷 {unclassifiedCount}장은 단계로 추가할 수 없습니다.{' '}
              <Link
                href={`/products/${encodeURIComponent(slug)}#product-edit-screenshots`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                스크린샷 분류하기
              </Link>
            </p>
          )}
          {pickMode && !screenshotsResult.loading && !screenshotsResult.error && (
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-muted/60 p-3 sm:grid-cols-3 md:grid-cols-4">
              {selectableScreenshots.map(shot => (
                <button
                  key={shot.id}
                  type="button"
                  onClick={() => addStep(shot.id)}
                  className={cn(
                    'group flex flex-col gap-1.5 rounded-lg border border-border bg-background p-1.5 text-left transition hover:border-foreground motion-reduce:transition-none',
                    focusRingClassName
                  )}
                >
                  <StepImage src={shot.imageUrl} alt={shot.imageAlt || '스크린샷'} className="aspect-video w-full" />
                  <span className="truncate px-0.5 text-xs font-medium text-foreground">
                    {shot.title ?? shot.imageAlt}
                  </span>
                </button>
              ))}
              {selectableScreenshots.length === 0 && (
                <p className="col-span-full py-2 text-center text-sm text-muted-foreground break-words [word-break:keep-all]">
                  이 플랫폼에서 추가로 사용할 수 있는 스크린샷이 없습니다.
                </p>
              )}
            </div>
          )}
          <ol className="flex flex-col gap-2">
            {steps.map((step, index) => {
              const shot = screenshotById.get(step.screenshotId);
              const targets = steps.slice(index + 2, ranges[index].end);
              return (
                <li
                  key={step.screenshotId}
                  className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-3 sm:w-48 sm:shrink-0">
                    {shot ? <StepImage src={shot.imageUrl} alt={shot.imageAlt || '단계 스크린샷'} /> : null}
                    <div className="flex min-w-0 flex-col">
                      <span className="text-xs font-semibold text-muted-foreground tabular-nums">단계 {index + 1}</span>
                      <span className="truncate text-sm font-medium text-foreground">
                        {shot?.title ?? shot?.imageAlt ?? '스크린샷'}
                      </span>
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <AdminField error={stepTextErrors[index].caption}>
                      <AdminInput
                        type="text"
                        value={step.caption}
                        onChange={e => updateStep(index, { caption: e.target.value })}
                        placeholder="이 단계에서 일어나는 일 (최대 300자)"
                        aria-label={`단계 ${index + 1} 설명`}
                        className="bg-background"
                      />
                    </AdminField>
                    {canStudy &&
                      step.studyTargetScreenshotId &&
                      step.studyTargetScreenshotId !== studyTargets[index] && (
                        <output className="text-sm text-muted-foreground">
                          다음 화면이 바뀌어 저장하면 기존 질문과 해설이 삭제됩니다.
                        </output>
                      )}
                    {canStudy && studyTargets[index] && (
                      <fieldset className="flex min-w-0 flex-col gap-2">
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={step.studyTargetScreenshotId === studyTargets[index]}
                            onChange={event =>
                              updateStep(index, {
                                studyTargetScreenshotId: event.target.checked ? studyTargets[index] : undefined,
                                studyQuestion: undefined,
                                studyExplanation: undefined,
                              })
                            }
                          />
                          {index + 1}단계에서 {index + 2}단계로 넘어가기 전 질문하기
                        </label>
                        {step.studyTargetScreenshotId === studyTargets[index] && (
                          <>
                            <AdminField error={stepTextErrors[index].studyQuestion}>
                              <AdminInput
                                required
                                aria-label={`${index + 1}단계 질문`}
                                placeholder="다음 화면을 예상할 질문"
                                value={step.studyQuestion ?? ''}
                                onChange={event => updateStep(index, { studyQuestion: event.target.value })}
                              />
                            </AdminField>
                            <AdminField error={stepTextErrors[index].studyExplanation}>
                              <AdminTextarea
                                required
                                aria-label={`${index + 1}단계 해설`}
                                placeholder="다음 화면과 함께 보여 줄 해설"
                                value={step.studyExplanation ?? ''}
                                onChange={event => updateStep(index, { studyExplanation: event.target.value })}
                              />
                            </AdminField>
                          </>
                        )}
                      </fieldset>
                    )}
                    {canBranch && (targets.length > 0 || step.branchTargetScreenshotId) && (
                      <div className="flex flex-col gap-2">
                        <AdminSelect
                          aria-label={`단계 ${index + 1} 분기 화면`}
                          value={step.branchTargetScreenshotId ?? ''}
                          onChange={event =>
                            updateStep(
                              index,
                              event.target.value
                                ? { branchTargetScreenshotId: event.target.value }
                                : { branchLabel: undefined, branchTargetScreenshotId: undefined }
                            )
                          }
                        >
                          <option value="">분기 없음</option>
                          {step.branchTargetScreenshotId && !ranges[index].valid && (
                            <option disabled value={step.branchTargetScreenshotId}>
                              분기 화면 다시 선택
                            </option>
                          )}
                          {targets.map((candidate, offset) => {
                            const target = screenshotById.get(candidate.screenshotId);
                            return (
                              <option key={candidate.screenshotId} value={candidate.screenshotId}>
                                분기 → 단계 {index + 3 + offset} · {target?.title || target?.imageAlt}
                              </option>
                            );
                          })}
                        </AdminSelect>
                        {step.branchTargetScreenshotId && (
                          <AdminField error={stepTextErrors[index].branchLabel}>
                            <AdminInput
                              aria-label={`단계 ${index + 1} 분기 조건`}
                              placeholder="분기 조건 (예: 승인 거절)"
                              value={step.branchLabel ?? ''}
                              onChange={event => updateStep(index, { branchLabel: event.target.value })}
                            />
                          </AdminField>
                        )}
                        {branchErrors[index] && (
                          <p role="alert" className="text-sm text-destructive">
                            {branchErrors[index]}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveStep(index, -1)}
                      disabled={index === 0}
                      className="inline-flex min-h-10 min-w-10 xl:min-h-8 xl:min-w-8 items-center justify-center rounded p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-40 disabled:pointer-events-none"
                      title="위로 이동"
                      aria-label={`단계 ${index + 1} 위로 이동`}
                    >
                      <ArrowUp size={16} className="shrink-0" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStep(index, 1)}
                      disabled={index === steps.length - 1}
                      className="inline-flex min-h-10 min-w-10 xl:min-h-8 xl:min-w-8 items-center justify-center rounded p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-40 disabled:pointer-events-none"
                      title="아래로 이동"
                      aria-label={`단계 ${index + 1} 아래로 이동`}
                    >
                      <ArrowDown size={16} className="shrink-0" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeStep(index)}
                      className="inline-flex min-h-10 min-w-10 xl:min-h-8 xl:min-w-8 items-center justify-center rounded p-1.5 text-muted-foreground transition hover:bg-destructive-subtle hover:text-destructive motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/60"
                      title="단계 제거"
                      aria-label={`단계 ${index + 1} 제거`}
                    >
                      <X size={16} className="shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </fieldset>
      {legacyCreateUnconfirmed && (
        <p role="alert" className="text-sm text-destructive">
          플로 등록 결과를 확인할 수 없습니다. 다시 등록하기 전에 상품 상세의 플로 목록을 확인해 주세요.
        </p>
      )}
      <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
        <Button
          type="button"
          variant="contained"
          color="secondary"
          data-leaves-page
          onClick={event => {
            if (!event.defaultPrevented) onCancel();
          }}
          disabled={saving}
        >
          취소
        </Button>
        <Button
          type="button"
          variant="contained"
          color="primary"
          onClick={handleSave}
          disabled={!canSave}
          className="flex items-center gap-1.5 motion-reduce:transform-none"
        >
          {saving ? (
            <Loader2 size={16} className="animate-spin motion-reduce:animate-none shrink-0" aria-label="저장 중" />
          ) : (
            <Check size={16} className="shrink-0" aria-hidden="true" />
          )}
          {isEdit ? '저장' : '추가'}
        </Button>
      </div>
      <AdminConfirmDialog
        opened={pendingPlatform !== null}
        title={`${pendingPlatformLabel ?? ''} 플랫폼으로 바꿀까요?`}
        confirmLabel={`단계 ${pendingRemovedCount}개 빼고 변경`}
        cancelLabel="변경 취소"
        onConfirm={() => pendingPlatform && applyPlatformChange(pendingPlatform)}
        onCancel={() => setPendingPlatform(null)}
      >
        <p>
          {pendingPlatformLabel} 화면이 아닌 단계 {pendingRemovedCount}개가 플로에서 빠지고, 그 단계에 쓴 설명도 함께
          지워집니다.
        </p>
      </AdminConfirmDialog>
      {leaveGuard}
    </div>
  );
};
