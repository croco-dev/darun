import { Inject, Service } from 'typedi';
import { ProductFlow, type ProductFlowStep } from '../entities/ProductFlow';
import type { ProductScreenshot } from '../entities/ProductScreenshot';
import { productFlowInvalidArgs } from '../errors/productFlowError';
import { flowBranchRanges } from '../flow-branches/flowBranchRanges';
import type { ProductFlowRepository } from '../repositories/ProductFlowRepository';
import { ProductFlowRepositoryToken } from '../repositories/ProductFlowRepository';
import { isVisualTextTooLong } from '../visual-text/VisualTextLimits';
import {
  FLOW_MAX_STEPS,
  FLOW_MIN_STEPS,
  normalizeFlowCaption,
  normalizeFlowDescription,
  normalizeFlowPlatform,
  normalizeFlowStudyExplanation,
  normalizeFlowStudyQuestion,
  normalizeFlowStudyTarget,
  normalizeFlowTitle,
  normalizeFlowType,
} from './ProductFlowMetadata';

export type ProductFlowStepInput = ProductFlowStep;

export type ProductFlowDraft = {
  title: string;
  description: string;
  platform: string;
  flowType: string;
  steps: ProductFlowStep[];
};

function normalizeStudy(step: ProductFlowStep, nextId: string | undefined, previous?: ProductFlowStep) {
  const { studyQuestion, studyExplanation, studyTargetScreenshotId } = step;
  if (studyQuestion === undefined && studyExplanation === undefined && studyTargetScreenshotId === undefined) {
    // 구버전 입력은 같은 화면 쌍이 여전히 이어질 때만 학습 해설을 보존한다.
    if (nextId !== undefined && previous?.studyTargetScreenshotId === nextId) {
      return {
        studyQuestion: previous.studyQuestion,
        studyExplanation: previous.studyExplanation,
        studyTargetScreenshotId: nextId,
      };
    }
    return;
  }
  if (studyQuestion === null && studyExplanation === null && studyTargetScreenshotId === null) return;
  if (studyQuestion == null || studyExplanation == null || studyTargetScreenshotId == null) {
    throw productFlowInvalidArgs('학습 질문·해설·도착 화면을 모두 입력하거나 모두 비워 주세요.');
  }
  const target = normalizeFlowStudyTarget(studyTargetScreenshotId);
  if (target !== nextId) {
    throw productFlowInvalidArgs('학습 해설은 분기 대상이 아닌 바로 다음 화면에만 연결할 수 있습니다.');
  }
  return {
    studyQuestion: normalizeFlowStudyQuestion(studyQuestion),
    studyExplanation: normalizeFlowStudyExplanation(studyExplanation),
    studyTargetScreenshotId: target,
  };
}

/**
 * 플로 본문과 단계를 정규화한다. 단계 수 2~50, 중복 화면 금지,
 * 제목/설명/caption 길이, platform·flowType enum을 DB 작업 전에 검증한다.
 */
export function buildFlowDraft(
  { title, description, platform, flowType, steps }: ProductFlowDraft,
  previousSteps: ProductFlowStep[] = []
): ProductFlowDraft {
  if (steps.length < FLOW_MIN_STEPS || steps.length > FLOW_MAX_STEPS) {
    throw productFlowInvalidArgs('플로 단계는 2개 이상 50개 이하로 구성해 주세요.');
  }
  if (new Set(steps.map(step => step.screenshotId)).size !== steps.length) {
    throw productFlowInvalidArgs('같은 화면을 플로에 여러 번 사용할 수 없습니다.');
  }

  const previousById = new Map(previousSteps.map(step => [step.screenshotId, step]));
  const normalizedSteps: ProductFlowStep[] = steps.map(step => {
    const normalized = { screenshotId: step.screenshotId, caption: normalizeFlowCaption(step.caption) };
    // 분기 필드를 모르는 편집기의 저장은 잠긴 기존 단계의 연결을 유지한다.
    const branch =
      step.branchLabel === undefined && step.branchTargetScreenshotId === undefined
        ? previousById.get(step.screenshotId)
        : step;
    const branchLabel = branch?.branchLabel?.trim();
    const target = branch?.branchTargetScreenshotId;
    if (branch?.branchLabel == null && target == null) return normalized;
    if (!branchLabel || isVisualTextTooLong('flowBranchLabel', branchLabel) || !target)
      throw productFlowInvalidArgs('분기 조건은 1~100자로 입력하고 대상 화면을 선택해 주세요.');
    return { ...normalized, branchLabel, branchTargetScreenshotId: target };
  });
  if (flowBranchRanges(normalizedSteps).some(({ valid }) => !valid))
    throw productFlowInvalidArgs('현재 경로 안에서 기본 다음 단계보다 뒤의 화면을 선택해 주세요.');

  const branchTargets = new Set(normalizedSteps.map(step => step.branchTargetScreenshotId));
  const finalSteps = normalizedSteps.map((step, index) => {
    const nextId = normalizedSteps[index + 1]?.screenshotId;
    const study = normalizeStudy(
      steps[index],
      branchTargets.has(nextId) ? undefined : nextId,
      previousById.get(step.screenshotId)
    );
    return study ? { ...step, ...study } : step;
  });
  return {
    title: normalizeFlowTitle(title),
    description: normalizeFlowDescription(description),
    platform: normalizeFlowPlatform(platform),
    flowType: normalizeFlowType(flowType),
    steps: finalSteps,
  };
}

/**
 * 잠긴 screenshot rows에 대해 단계 무결성을 검증한다.
 * 같은 제품 소속, 플로 platform과 일치하는 분류 platform이어야 한다.
 * Repository 트랜잭션 안에서 호출된다.
 */
export function validateFlowSteps(
  lockedScreenshots: ProductScreenshot[],
  steps: Array<{ screenshotId: string }>,
  { productId, platform }: { productId: string; platform: string }
): void {
  const lockedById = new Map(lockedScreenshots.map(screenshot => [screenshot.id, screenshot]));

  for (const step of steps) {
    const screenshot = lockedById.get(step.screenshotId);
    if (!screenshot) {
      throw productFlowInvalidArgs('존재하지 않는 화면이 플로에 포함되어 있습니다.');
    }
    if (screenshot.productId !== productId) {
      throw productFlowInvalidArgs('같은 제품의 화면만 플로에 사용할 수 있습니다.');
    }
    if (screenshot.platform !== platform) {
      throw productFlowInvalidArgs('플로 플랫폼과 일치하는 분류가 있는 화면만 사용할 수 있습니다.');
    }
  }
}

@Service()
export class CreateProductFlow {
  constructor(
    @Inject(ProductFlowRepositoryToken)
    private readonly productFlowRepository: ProductFlowRepository
  ) {}

  async execute({
    productId,
    title,
    description,
    platform,
    flowType,
    steps,
    requestId,
  }: {
    productId: string;
    title: string;
    description: string;
    platform: string;
    flowType: string;
    steps: ProductFlowStepInput[];
    requestId?: string;
  }): Promise<ProductFlow> {
    if (requestId !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) {
      throw productFlowInvalidArgs('플로 등록 요청 ID는 UUID 형식이어야 합니다.');
    }
    const draft = buildFlowDraft({ title, description, platform, flowType, steps });

    return this.productFlowRepository.insert(
      new ProductFlow({
        productId,
        title: draft.title,
        description: draft.description,
        platform: draft.platform,
        flowType: draft.flowType,
        steps: draft.steps,
      }),
      lockedScreenshots => validateFlowSteps(lockedScreenshots, draft.steps, { productId, platform: draft.platform }),
      requestId
    );
  }
}
