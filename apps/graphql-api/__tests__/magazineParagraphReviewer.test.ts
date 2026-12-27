import 'reflect-metadata';
import type { LlmClient } from '@darun/utils-llm';
import { expect, it, vi } from 'vitest';
import { MagazineParagraphReviewer } from '../src/adapters/MagazineParagraphReviewer';

const reviewWith = (suggestions: object[]) => {
  const completion = vi.fn().mockResolvedValue({ content: JSON.stringify({ suggestions }) });
  return new MagazineParagraphReviewer({ completion } as unknown as LlmClient).review({
    content: '<p>모든 팀에 적합하다.</p><p>무료로 쓸 수 있다.</p>',
    title: '도구 고르기',
    usageRecord: null,
    citations: [],
    prerequisites: [],
  });
};
const changed = { paragraph: 0, rationale: '범위가 넓습니다.', replacements: ['작은 팀에 적합하다.'] };
const unchanged = { paragraph: 1, rationale: '그대로 둡니다.', replacements: ['무료로 쓸 수 있다.'] };

it('바뀐 것이 없는 제안만 빼고 나머지 제안을 보여 준다', async () => {
  expect(await reviewWith([changed, unchanged])).toMatchObject([
    { original: '모든 팀에 적합하다.', proposed: '작은 팀에 적합하다.' },
  ]);
  expect(await reviewWith([unchanged])).toEqual([]);
});

it('같은 문단을 두 번 고친 응답은 받지 않는다', async () => {
  await expect(reviewWith([unchanged, { ...changed, paragraph: 1 }])).rejects.toThrow();
});

const extraReplacement = { ...changed, paragraph: 1, replacements: ['무료다.', '원문에 없는 문장'] };
const missingParagraph = { ...changed, paragraph: 7 };

it.each([
  ['조각 수가 다른', extraReplacement],
  ['없는 문단을 가리킨', missingParagraph],
  ['근거가 빈', { ...changed, paragraph: 1, rationale: ' ' }],
])('%s 제안만 빼고 나머지 제안을 보여 준다', async (_name, broken) => {
  const expected = [{ original: '모든 팀에 적합하다.', proposed: '작은 팀에 적합하다.' }];
  expect(await reviewWith([broken, changed])).toMatchObject(expected);
  expect(await reviewWith([changed, broken])).toMatchObject(expected);
});

it('보여 줄 제안 없이 어긋난 제안만 남으면 실패로 알린다', async () => {
  await expect(reviewWith([extraReplacement, missingParagraph])).rejects.toThrow();
  await expect(
    reviewWith([{ ...unchanged, paragraph: 0, replacements: ['모든 팀에 적합하다.'] }, extraReplacement])
  ).rejects.toThrow();
});

it('같은 문단의 제안 하나가 어긋나도 두 번 고친 응답으로 거절한다', async () => {
  const broken = { ...changed, replacements: [] };
  await expect(reviewWith([broken, changed])).rejects.toThrow();
  await expect(reviewWith([changed, broken])).rejects.toThrow();
});
