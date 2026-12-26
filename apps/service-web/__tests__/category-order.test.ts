import { expect, it } from 'vitest';
import { sortCategories } from '../app/[locale]/categories/sortCategories';

const categories = [
  ['게임', 'Games'],
  ['금융', 'Finance'],
  ['생산성', 'Productivity'],
  ['내비게이션', 'Navigation'],
  ['개발자 도구', 'Developer Tools'],
].map(([labelKo, labelEn], index) => ({ id: String(index), slug: `category-${index}`, labelKo, labelEn }));

it('orders the category directory by the name shown in each language', () => {
  expect(sortCategories(categories, 'ko').map(({ labelKo }) => labelKo)).toEqual([
    '개발자 도구',
    '게임',
    '금융',
    '내비게이션',
    '생산성',
  ]);
  expect(sortCategories(categories, 'en').map(({ labelEn }) => labelEn)).toEqual([
    'Developer Tools',
    'Finance',
    'Games',
    'Navigation',
    'Productivity',
  ]);
});
