// @vitest-environment node

import { expect, it } from 'vitest';
import { readDescriptionFit } from './descriptionSections';

it('reads the points under the recommended and drawback headings as plain text', () => {
  const description =
    '<h2>Recommended if</h2><ul><li><p>You plan <strong>together</strong></p></li><li>Second</li></ul><p>Between</p>' +
    '<section data-description-section="caution"><h2>Limits</h2><p>Only on the web</p></section>';

  expect(readDescriptionFit(description)).toEqual({
    recommend: ['You plan together', 'Second'],
    regret: ['Only on the web'],
  });
});

it('has no points when the introduction is missing or has no such headings', () => {
  const empty = { recommend: [], regret: [] };
  expect(readDescriptionFit(null)).toEqual(empty);
  expect(readDescriptionFit('<h2>About</h2><ul><li>General</li></ul>')).toEqual(empty);
});

it.each([
  'Consistent design',
  'Console access',
  'Considerations',
  'Prospects',
  'Pros and cons',
  'Cons and pros',
  '장점과 단점',
  '추천 대상과 유의할 점',
  '이런 분께 추천하지 않습니다',
  '추천 대상이 아닌 경우',
  'Who should use something else',
  '단점을 보완하는 기능',
  '장점 - 단점',
  'Pros – Cons',
  'Pros-and-cons',
  '추천 대상 - 이런 분께는 추천하지 않습니다',
  'Recommended if you work alone',
  '아쉬운 점은',
])('leaves the points under "%s" out of both sides', heading => {
  expect(readDescriptionFit(`<h2>${heading}</h2><ul><li>Point</li></ul>`)).toEqual({ recommend: [], regret: [] });
});

it.each([
  ['Pros', 'recommend'],
  ['추천한다면 -', 'recommend'],
  ['추천한다면 - 환승하면서, 맛집 저장', 'recommend'],
  ['아쉽다면 – 요약은 요약이니까', 'regret'],
  ['Recommended if…', 'recommend'],
  ['이런 분께 추천합니다', 'recommend'],
  ['Cons:', 'regret'],
  ['Not recommended if', 'regret'],
  ['아쉬운 점', 'regret'],
] as const)('reads the points under "%s" as %s', (heading, side) => {
  expect(readDescriptionFit(`<h2>${heading}</h2><ul><li>Point</li></ul>`)[side]).toEqual(['Point']);
});
