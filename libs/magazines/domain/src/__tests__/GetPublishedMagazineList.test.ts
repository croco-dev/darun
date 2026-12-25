import 'reflect-metadata';
import { expect, it, vi } from 'vitest';
import type { MagazineRepository } from '../repositories/MagazineRepository';
import { GetPublishedMagazineList } from '../usecases/GetPublishedMagazineList';

it('자모가 나뉜 한글 검색어를 저장된 제목과 같은 표기로 찾는다', async () => {
  const findPublishedPage = vi.fn().mockResolvedValue({ items: [] });
  const list = new GetPublishedMagazineList({ findPublishedPage } as unknown as MagazineRepository);

  await list.searchTitles(` ${'피그마'.normalize('NFD')} `);

  expect(findPublishedPage).toHaveBeenCalledWith(3, undefined, undefined, undefined, false, '피그마');
});
