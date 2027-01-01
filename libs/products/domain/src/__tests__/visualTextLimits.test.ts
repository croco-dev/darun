import { describe, expect, it } from 'vitest';
import { inspectReviewedResearchFeature } from '../research/ProductResearchLimits';
import { buildFlowDraft } from '../usecases/CreateProductFlow';
import { normalizeScreenshotImageAlt, normalizeScreenshotTitle } from '../usecases/ProductScreenshotMetadata';

const withEmoji = (length: number) => '🚀' + '가'.repeat(length - 1);

const flowText = {
  title: withEmoji(100),
  description: withEmoji(2000),
  caption: withEmoji(300),
  branchLabel: withEmoji(100),
  studyQuestion: withEmoji(300),
  studyExplanation: withEmoji(1000),
};

function buildFlow({ title, description, caption, branchLabel, studyQuestion, studyExplanation }: typeof flowText) {
  return buildFlowDraft({
    title,
    description,
    platform: 'WEB',
    flowType: 'SIGN_UP',
    steps: [
      {
        screenshotId: 'first',
        caption,
        branchLabel,
        branchTargetScreenshotId: 'third',
        studyQuestion,
        studyExplanation,
        studyTargetScreenshotId: 'second',
      },
      { screenshotId: 'second', caption: '' },
      { screenshotId: 'third', caption: '' },
    ],
  });
}

describe('이모지를 한 글자로 세는 입력 한도', () => {
  it('스크린샷 제목과 대체 텍스트는 이모지를 포함해 100자까지 받고 101자는 거절한다', () => {
    expect(normalizeScreenshotTitle(withEmoji(100))).toBe(withEmoji(100));
    expect(normalizeScreenshotImageAlt(withEmoji(100))).toBe(withEmoji(100));
    expect(() => normalizeScreenshotTitle(withEmoji(101))).toThrow('100자 이하');
    expect(() => normalizeScreenshotImageAlt(withEmoji(101))).toThrow('100자 이하');
  });

  it('플로의 모든 문구를 이모지를 포함해 안내한 글자 수까지 그대로 받는다', () => {
    const { title, description, ...step } = flowText;
    const draft = buildFlow(flowText);
    expect(draft).toMatchObject({ title, description });
    expect(draft.steps[0]).toMatchObject(step);
  });

  it.each(Object.keys(flowText) as (keyof typeof flowText)[])('플로의 %s가 한도를 한 글자 넘으면 거절한다', field => {
    expect(() => buildFlow({ ...flowText, [field]: `${flowText[field]}가` })).toThrow(
      expect.objectContaining({ code: 'product-flow/invalid-args' })
    );
  });

  it('조사한 기능의 이름·설명·이모지를 저장할 수 있는 글자 수까지 받고 한 글자 넘으면 알린다', () => {
    const feature = { name: withEmoji(100), summary: withEmoji(255), emoji: '🚀'.repeat(30) };
    expect(inspectReviewedResearchFeature(feature)).toEqual({
      feature,
      invalidName: false,
      missingSummary: false,
      summaryTooLong: false,
      emojiTooLong: false,
    });
    expect(
      inspectReviewedResearchFeature({
        name: `${feature.name}가`,
        summary: `${feature.summary}가`,
        emoji: `${feature.emoji}🚀`,
      })
    ).toMatchObject({ invalidName: true, summaryTooLong: true, emojiTooLong: true });
  });
});
