import { mockedMethods } from '@darun/utils-vitest-config/testing';
import { describe, expect, it } from 'vitest';
import { Product } from '../entities/Product';
import {
  MAX_PRODUCT_PREVIOUS_NAMES,
  getProductPreviousNamesError,
  normalizeProductPreviousNames,
} from '../info/ProductPreviousNames';
import { EditProduct } from '../usecases/EditProduct';
import { createMockRepository } from './productRepositoryMock';

const product = {
  id: 'product-1',
  slug: 'renamed-service',
  name: '새 이름',
  summary: '요약',
  logoUrl: 'https://example.com/logo.png',
};

describe('상품 이전 이름', () => {
  it('앞뒤 공백을 지우고 연속 공백을 하나로 합친다', () => {
    expect(normalizeProductPreviousNames(['  옛   이름 ', 'Old  Name  '])).toEqual(['옛 이름', 'Old Name']);
  });

  it.each([
    ['빈 이름', ['']],
    ['255자 초과', ['가'.repeat(256)]],
    ['중복', ['옛 이름', '옛 이름']],
    ['대소문자만 다른 중복', ['Old Name', 'old name']],
    ['현재 이름', ['새 이름']],
  ])('%s은 거절한다', (_case, names) => {
    expect(getProductPreviousNamesError(names, product.name)).not.toBeNull();
  });

  it('현재 이름과 공백만 다른 이전 이름도 등록하지 않는다', () => {
    expect(getProductPreviousNamesError(['Foo Bar'], 'Foo  Bar')).not.toBeNull();
    expect(getProductPreviousNamesError(['  Foo   Bar  '], 'Foo Bar')).not.toBeNull();
  });

  it(`${MAX_PRODUCT_PREVIOUS_NAMES}개를 넘으면 거절한다`, () => {
    const names = Array.from({ length: MAX_PRODUCT_PREVIOUS_NAMES + 1 }, (_, index) => `옛 이름 ${index}`);
    expect(getProductPreviousNamesError(names, product.name)).not.toBeNull();
  });

  it('유효한 이름은 그대로 저장한다', async () => {
    const repository = createMockRepository();
    mockedMethods(repository).updateById.mockImplementation(async (_id, update) => update(new Product(product)));

    await expect(
      new EditProduct(repository).execute({
        id: product.id,
        previousNames: ['  옛   이름 ', 'Old Name'],
      })
    ).resolves.toMatchObject({ previousNames: ['옛 이름', 'Old Name'] });
  });

  it('현재 이름과 같은 이전 이름은 저장하지 않는다', async () => {
    const repository = createMockRepository();
    mockedMethods(repository).updateById.mockImplementation(async (_id, update) => update(new Product(product)));
    await expect(
      new EditProduct(repository).execute({
        id: product.id,
        previousNames: [product.name],
      })
    ).rejects.toMatchObject({ code: 'product/invalid-args' });
  });

  it('생략하거나 null이면 기존 이전 이름을 유지하고 빈 배열이면 모두 지운다', async () => {
    const repository = createMockRepository();
    const existing = new Product({ ...product, previousNames: ['옛 이름', 'Old Name'] });
    mockedMethods(repository).updateById.mockImplementation(async (_id, update) => update(existing));
    const edit = (previousNames?: string[] | null) =>
      new EditProduct(repository).execute({ id: product.id, previousNames });

    await expect(edit()).resolves.toMatchObject({ previousNames: ['옛 이름', 'Old Name'] });
    await expect(edit(null)).resolves.toMatchObject({ previousNames: ['옛 이름', 'Old Name'] });
    await expect(edit([])).resolves.toMatchObject({ previousNames: [] });
  });

  it('예전 이름으로 되돌리면 그 이름을 이전 이름에서 뺀다', async () => {
    const repository = createMockRepository();
    const existing = new Product({ ...product, previousNames: ['옛 이름', 'Old  Name'] });
    mockedMethods(repository).updateById.mockImplementation(async (_id, update) => update(existing));

    await expect(new EditProduct(repository).execute({ id: product.id, name: 'old name' })).resolves.toMatchObject({
      name: 'old name',
      previousNames: ['옛 이름'],
    });
  });

  it('발행된 상품에서도 이전 이름만 바꾸면 수정본을 요구하지 않고 이름 변경은 요구한다', async () => {
    const repository = createMockRepository();
    const published = new Product({ ...product, publishedAt: new Date() });
    mockedMethods(repository).updateById.mockImplementation(async (_id, update) => update(published));
    const edit = (input: { name?: string; previousNames?: string[] }) =>
      new EditProduct(repository).execute({ id: product.id, ...input, requireDraftForPublishedContent: true });

    await expect(edit({ previousNames: ['옛 이름'] })).resolves.toMatchObject({ previousNames: ['옛 이름'] });
    await expect(edit({ name: '다른 이름' })).rejects.toMatchObject({ code: 'PRODUCT_CONTENT_DRAFT_REQUIRED' });
  });
});
