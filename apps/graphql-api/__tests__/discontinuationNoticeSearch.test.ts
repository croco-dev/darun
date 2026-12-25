import 'reflect-metadata';
import { expect, it, vi } from 'vitest';
import type { PostgresqlProductDiscontinuationNotices } from '../src/adapters/PostgresqlProductDiscontinuationNotices';
import { ProductDiscontinuationNoticeResolver } from '../src/app/graphql/ProductDiscontinuationNotice.resolver';

it('자모가 나뉜 한글 검색어로도 종료 안내를 찾는다', async () => {
  const search = vi.fn().mockResolvedValue([]);
  const resolver = new ProductDiscontinuationNoticeResolver({
    search,
  } as unknown as PostgresqlProductDiscontinuationNotices);

  await resolver.searchProductDiscontinuationNotices(` ${'피그마'.normalize('NFD')} `);

  expect(search).toHaveBeenCalledWith('피그마');
});
