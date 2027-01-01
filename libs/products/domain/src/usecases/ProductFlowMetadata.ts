import { isVisualPlatform, type VisualPlatform } from '../entities/VisualClassification';
import { isVisualFlowType, type VisualFlowType } from '../entities/VisualFlowType';
import { productFlowInvalidArgs } from '../errors/productFlowError';
import { isVisualTextTooLong } from '../visual-text/VisualTextLimits';

export const FLOW_MIN_STEPS = 2;
export const FLOW_MAX_STEPS = 50;

export function normalizeFlowTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length < 1 || isVisualTextTooLong('flowTitle', trimmed)) {
    throw productFlowInvalidArgs('플로 제목은 1자 이상 100자 이하로 입력해 주세요.');
  }
  return trimmed;
}

export function normalizeFlowDescription(description: string): string {
  const trimmed = description.trim();
  if (isVisualTextTooLong('flowDescription', trimmed)) {
    throw productFlowInvalidArgs('플로 설명은 2000자 이하로 입력해 주세요.');
  }
  return trimmed;
}

export function normalizeFlowPlatform(platform: string): VisualPlatform {
  if (!isVisualPlatform(platform)) {
    throw productFlowInvalidArgs('지원하지 않는 플랫폼 값입니다.');
  }
  return platform;
}

export function normalizeFlowType(flowType: string): VisualFlowType {
  if (!isVisualFlowType(flowType)) {
    throw productFlowInvalidArgs('지원하지 않는 플로 유형 값입니다.');
  }
  return flowType;
}

export function normalizeFlowCaption(caption: string): string {
  const trimmed = caption.trim();
  if (isVisualTextTooLong('flowCaption', trimmed)) {
    throw productFlowInvalidArgs('단계 설명은 300자 이하로 입력해 주세요.');
  }
  return trimmed;
}

export function normalizeFlowStudyQuestion(question: string): string {
  const trimmed = question.trim();
  if (trimmed.length < 1 || isVisualTextTooLong('flowStudyQuestion', trimmed)) {
    throw productFlowInvalidArgs('학습 질문은 1자 이상 300자 이하로 입력해 주세요.');
  }
  return trimmed;
}

export function normalizeFlowStudyExplanation(explanation: string): string {
  const trimmed = explanation.trim();
  if (trimmed.length < 1 || isVisualTextTooLong('flowStudyExplanation', trimmed)) {
    throw productFlowInvalidArgs('학습 해설은 1자 이상 1000자 이하로 입력해 주세요.');
  }
  return trimmed;
}

export function normalizeFlowStudyTarget(targetScreenshotId: string): string {
  const trimmed = targetScreenshotId.trim();
  if (!trimmed) {
    throw productFlowInvalidArgs('학습 해설의 도착 화면을 선택해 주세요.');
  }
  return trimmed;
}
