import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import type { ProductTag } from '../entities/ProductTag';
import { UpdateProductTag } from '../usecases/UpdateProductTag';

describe('UpdateProductTag', () => {
  it('반복된 이름은 한 번만 저장하고 대소문자와 공백은 그대로 유지한다', async () => {
    let saved: ProductTag | undefined;
    const upsert = vi.fn(async (value: ProductTag) => {
      saved = value;
      return value;
    });
    await new UpdateProductTag({
      upsert,
      findOneByProductId: vi.fn(),
      findByProductIds: vi.fn(),
    }).execute({
      productId: 'product-tags',
      tagNames: ['새 태그', 'Tag', '새 태그', 'tag', ' Tag '],
    });
    expect(saved?.productId).toBe('product-tags');
    expect(saved?.tags.map(tag => tag.name)).toEqual(['새 태그', 'Tag', 'tag', ' Tag ']);
  });

  it.each(['a', '한', '😀'])(
    '태그 이름은 %s 100자까지 저장하고 101자는 저장소를 부르기 전에 거절한다',
    async character => {
      const upsert = vi.fn(async (value: ProductTag) => value);
      const usecase = new UpdateProductTag({ upsert, findOneByProductId: vi.fn(), findByProductIds: vi.fn() });
      const longest = character.repeat(100);

      await usecase.execute({ productId: 'product-tags', tagNames: [longest] });
      await usecase.execute({ productId: 'product-tags', tagNames: [` ${longest} `], trimUnmatchedNames: true });
      expect(upsert).toHaveBeenCalledTimes(2);

      for (const input of [
        { tagNames: ['새 태그', longest + character] },
        { tagNames: [` ${longest}${character} `], trimUnmatchedNames: true },
        { tagNames: [`${longest} `] },
      ]) {
        await expect(usecase.execute({ productId: 'product-tags', ...input })).rejects.toMatchObject({
          code: 'product/invalid-args',
          message: '태그 이름은 100자 이하로 입력해주세요.',
        });
      }
      expect(upsert).toHaveBeenCalledTimes(2);
    }
  );
});
