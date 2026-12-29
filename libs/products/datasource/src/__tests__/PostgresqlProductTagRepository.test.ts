import 'reflect-metadata';
import type { Drizzle } from '@darun/provider-database';
import { describe, expect, it, vi } from 'vitest';
import { PostgresqlProductTagRepository } from '../repositories/PostgresqlProductTagRepository';

describe('PostgresqlProductTagRepository batching', () => {
  it('batches 30 selected tag lookups, preserving healthy and absent product entries', async () => {
    const select = vi.fn(() => ({
      from: () => ({
        innerJoin: () => ({
          where: async () => [
            {
              product_tags: { productId: 'p17' },
              tags: { id: 'tag', name: 'Useful', type: 'Simple', count: 1 },
            },
          ],
        }),
      }),
    }));
    const repository = new PostgresqlProductTagRepository({ select } as unknown as Drizzle);
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, index) => repository.findOneByProductId(`p${index}`))
    );
    expect(select).toHaveBeenCalledTimes(1);
    expect(results[17]?.tags.map(tag => tag.name)).toEqual(['Useful']);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it.each([1, 30])('%i개를 함께 조회해도 태그를 이름순으로, 이름이 같으면 id순으로 돌려준다', async count => {
    const productIds = Array.from({ length: count }, (_, index) => `p${index}`);
    const stored = [
      { id: 'tag-3', name: '자산관리' },
      { id: 'tag-4', name: 'Finance' },
      { id: 'tag-2', name: '금융' },
      { id: 'tag-1', name: '금융' },
    ];
    // Without an order the database can return the rows of each product differently.
    const rows = productIds.flatMap((productId, index) =>
      [...stored.slice(index % stored.length), ...stored.slice(0, index % stored.length)].map(tag => ({
        product_tags: { productId },
        tags: { ...tag, type: 'Simple', count: 1 },
      }))
    );
    const select = () => ({ from: () => ({ innerJoin: () => ({ where: async () => rows }) }) });
    const repository = new PostgresqlProductTagRepository({ select } as unknown as Drizzle);

    const results = await Promise.all(productIds.map(id => repository.findOneByProductId(id)));

    for (const result of results) {
      expect(result?.tags.map(tag => tag.id)).toEqual(['tag-4', 'tag-1', 'tag-2', 'tag-3']);
    }
  });
});
