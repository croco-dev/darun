import { describe, expect, it, vi } from 'vitest';
import { findIntentSuggestions, findSearchSuggestions } from './findSearchSuggestions';
import { parseSearchIntent, pickNamedProduct } from './searchIntent';

vi.mock('@darun/products-shell', () => ({
  compareProductHref: (locale: string, first: string, second: string) => `/${locale}/compare/${first}/${second}`,
}));

const product = (slug: string, name: string) => ({ id: slug, slug, name, logoUrl: '' });
const notion = product('notion', 'Notion (노션)');
const craft = product('craft', 'Craft');
const aircraft = product('aircraft', 'Aircraft');
const categories = [
  { id: 'c1', slug: 'design', labelKo: '디자인', labelEn: 'Design' },
  { id: 'c2', slug: 'work', labelKo: '업무 협업', labelEn: 'Collaboration' },
];

function clientWith(products: Record<string, unknown[]>, { categoriesFail = false } = {}) {
  const query = vi.fn(async ({ variables = {} }: { variables?: { query?: string } }) => {
    if (variables.query !== undefined) return { data: { searchProducts: products[variables.query] ?? [] } };
    if (categoriesFail) throw new Error('categories down');
    return { data: { publicProductCategories: categories } };
  });
  return { query } as unknown as Parameters<typeof findSearchSuggestions>[0] & { query: typeof query };
}

describe('parseSearchIntent', () => {
  it.each([
    ['notion vs craft', { kind: 'compare', first: 'notion', second: 'craft' }],
    ['노션 VS. 크래프트 비교', { kind: 'compare', first: '노션', second: '크래프트' }],
    ['Google Docs versus Notion', { kind: 'compare', first: 'Google Docs', second: 'Notion' }],
    ['GitHub 대안', { kind: 'alternatives', name: 'GitHub' }],
    ['노션 대체 서비스', { kind: 'alternatives', name: '노션' }],
    ['alternatives to Notion', { kind: 'alternatives', name: 'Notion' }],
    ['Notion alternative', { kind: 'alternatives', name: 'Notion' }],
    ['alternatives for  Google   Docs', { kind: 'alternatives', name: 'Google Docs' }],
    ['깃허브대체  서비스', { kind: 'alternatives', name: '깃허브' }],
    ['craft vs 비교', { kind: 'compare', first: 'craft', second: '비교' }],
  ])('reads %s', (query, intent) => expect(parseSearchIntent(query)).toEqual(intent));

  it.each(['', 'notion', 'vs code', 'notion vs', '대안', 'canvs pro', '비교', 'alternatives', 'alternatives to'])(
    'leaves %s as a plain search',
    query => expect(parseSearchIntent(query)).toBeNull()
  );

  it('answers an address that carries a very long run of spaces without freezing the page', () => {
    expect(parseSearchIntent(`a${' '.repeat(200_000)}!`)).toBeNull();
    expect(parseSearchIntent(`alternative to${' '.repeat(200_000)}Notion`)).toEqual({
      kind: 'alternatives',
      name: 'Notion',
    });
  });
});

it('prefers the service that carries the written name over the first match', () => {
  expect(pickNamedProduct([aircraft, craft], 'craft')).toBe(craft);
  expect(pickNamedProduct([aircraft, notion], '노션')).toBe(notion);
  expect(pickNamedProduct([aircraft], 'craft')).toBe(aircraft);
  expect(pickNamedProduct([], 'craft')).toBeUndefined();
});

describe('findSearchSuggestions', () => {
  it('lists matching services before matching categories', async () => {
    const found = await findSearchSuggestions(clientWith({ 디자인: [craft] }), '디자인', 'ko');
    expect(found.map(suggestion => suggestion.href)).toEqual([
      '/ko/products/craft?from=search',
      '/ko/categories/design',
    ]);
  });

  it('finds a category by a name whose Hangul letters arrive decomposed on either side', async () => {
    const decomposed = { id: 'c3', slug: 'note', labelKo: '노트'.normalize('NFD'), labelEn: 'Notes' };
    categories.push(decomposed);
    try {
      const hrefs = async (query: string) =>
        (await findSearchSuggestions(clientWith({}), query, 'ko')).map(suggestion => suggestion.href);
      expect(await hrefs('노트')).toEqual(['/ko/categories/note']);
      expect(await hrefs('디자인'.normalize('NFD'))).toEqual(['/ko/categories/design']);
    } finally {
      categories.pop();
    }
  });

  it('keeps the services when the categories cannot be read', async () => {
    const found = await findSearchSuggestions(clientWith({ craft: [craft] }, { categoriesFail: true }), 'craft', 'ko');
    expect(found.map(suggestion => suggestion.id)).toEqual(['craft']);
  });

  it('does not search a lone consonant, a single Latin letter, or an address', async () => {
    const client = clientWith({});
    for (const query of ['ㄴ', 'n', 'https://notion.so']) {
      expect(await findSearchSuggestions(client, query, 'ko')).toEqual([]);
    }
    expect(client.query).not.toHaveBeenCalled();
  });
});

describe('findIntentSuggestions', () => {
  const compare = { kind: 'compare', first: 'notion', second: 'craft' } as const;

  it('offers the named pair first and other matches of the second name after it', async () => {
    const found = await findIntentSuggestions(
      clientWith({ notion: [notion], craft: [aircraft, craft] }),
      compare,
      'ko'
    );
    expect(found.map(suggestion => suggestion.href)).toEqual([
      '/ko/compare/notion/craft',
      '/ko/compare/notion/aircraft',
    ]);
  });

  it('offers nothing when one side is unknown or both sides are the same service', async () => {
    expect(await findIntentSuggestions(clientWith({ notion: [notion] }), compare, 'ko')).toEqual([]);
    expect(await findIntentSuggestions(clientWith({ notion: [notion], craft: [notion] }), compare, 'ko')).toEqual([]);
  });

  it('leads to the alternatives of the named service', async () => {
    const found = await findIntentSuggestions(
      clientWith({ notion: [notion] }),
      { kind: 'alternatives', name: 'notion' },
      'en'
    );
    expect(found.map(suggestion => suggestion.href)).toEqual(['/en/products/notion/alternatives']);
  });
});
