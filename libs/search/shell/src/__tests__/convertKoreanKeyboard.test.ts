import { describe, expect, it } from 'vitest';
import { convertKoreanKeyboard } from '../components/SearchProductList/convertKoreanKeyboard';

describe('convertKoreanKeyboard', () => {
  it.each([
    ['shtus', '노션'],
    ['(shtus!)', '(노션!)'],
    ['VlrMaK', '피그마'],
    ['Rna', '꿈'],
    ['whl', '죄'],
    ['dksw', '앉'],
    ['dkswkd', '안장'],
    ['qkfqrk', '밟가'],
    ['gksrmf 2026', '한글 2026'],
    ['랴흠', 'figma'],
    ['랴흠!', 'figma!'],
    ['ㅜㅐ샤ㅐㅜ', 'notion'],
    ['꿈의', 'Rnadml'],
  ])('converts %s to %s using the other keyboard layout', (query, candidate) => {
    expect(convertKoreanKeyboard(query)).toBe(candidate);
  });

  it.each(['zzzz', '노션 Notion', '2026', ''])('omits a correction for %j', query => {
    expect(convertKoreanKeyboard(query)).toBeNull();
  });
});
