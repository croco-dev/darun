import 'reflect-metadata';
import { buildFlowDraft, normalizeScreenshotImageAlt, normalizeScreenshotTitle } from '@darun/products-domain';
import { inspectReviewedResearchFeature } from '@darun/products-domain/research';
import { getTableColumns } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { productFeatures } from '../entities/ProductFeaturesSchema';
import { productFlows, productFlowSteps } from '../entities/ProductFlowsSchema';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';

const screenshot = getTableColumns(productScreenshots);
const flow = getTableColumns(productFlows);
const flowStep = getTableColumns(productFlowSteps);
const feature = getTableColumns(productFeatures);

function varcharLength(column: { getSQLType(): string }) {
  return Number(/^varchar\((\d+)\)$/.exec(column.getSQLType())?.[1]);
}

function buildFlow(patch: { title?: string; step?: Record<string, string> }) {
  return buildFlowDraft({
    title: patch.title ?? '가입',
    description: '',
    platform: 'WEB',
    flowType: 'SIGN_UP',
    steps: [
      {
        screenshotId: 'first',
        caption: '',
        branchLabel: '거절',
        branchTargetScreenshotId: 'third',
        studyQuestion: '다음은?',
        studyExplanation: '결제합니다.',
        studyTargetScreenshotId: 'second',
        ...patch.step,
      },
      { screenshotId: 'second', caption: '' },
      { screenshotId: 'third', caption: '' },
    ],
  });
}

function inspectFeature(patch: Partial<Record<'name' | 'summary' | 'emoji', string>>) {
  const inspected = inspectReviewedResearchFeature({ name: '검색', summary: '찾기', emoji: '🔎', ...patch });
  if (inspected.invalidName || inspected.summaryTooLong || inspected.emojiTooLong) throw new Error('too long');
}

describe('검증을 통과한 문구와 저장할 열의 길이', () => {
  it.each([
    ['스크린샷 제목', varcharLength(screenshot.title), normalizeScreenshotTitle],
    ['스크린샷 대체 텍스트', varcharLength(screenshot.imageAlt), normalizeScreenshotImageAlt],
    ['플로 제목', varcharLength(flow.title), (title: string) => buildFlow({ title })],
    ['플로 단계 설명', varcharLength(flowStep.caption), (caption: string) => buildFlow({ step: { caption } })],
    [
      '플로 분기 조건',
      varcharLength(flowStep.branchLabel),
      (branchLabel: string) => buildFlow({ step: { branchLabel } }),
    ],
    [
      '플로 학습 질문',
      varcharLength(flowStep.studyQuestion),
      (studyQuestion: string) => buildFlow({ step: { studyQuestion } }),
    ],
    [
      '플로 학습 해설',
      varcharLength(flowStep.studyExplanation),
      (studyExplanation: string) => buildFlow({ step: { studyExplanation } }),
    ],
    ['조사한 기능 이름', varcharLength(feature.name), (name: string) => inspectFeature({ name })],
    ['조사한 기능 설명', varcharLength(feature.summary), (summary: string) => inspectFeature({ summary })],
    ['조사한 기능 이모지', varcharLength(feature.emoji), (emoji: string) => inspectFeature({ emoji })],
  ])('%s은 열 길이를 꽉 채운 이모지까지 받고 한 글자라도 넘으면 거절한다', (_name, length, accept) => {
    expect(length).toBeGreaterThan(0);
    expect(() => accept('🚀'.repeat(length))).not.toThrow();
    expect(() => accept('🚀'.repeat(length + 1))).toThrow();
  });
});
