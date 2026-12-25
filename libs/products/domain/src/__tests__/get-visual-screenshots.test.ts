import { describe, expect, it, vi } from 'vitest';
import type {
  ProductScreenshotRepository,
  VisualScreenshotFilter,
  VisualScreenshotWithProduct,
} from '../repositories/ProductScreenshotRepository';
import { GetVisualScreenshots, VISUAL_SCREENSHOTS_MAX_FIRST } from '../usecases/GetVisualScreenshots';
import { normalizeVisualQuery } from '../usecases/ProductScreenshotMetadata';

const createScreenshot = (overrides: Partial<VisualScreenshotWithProduct> = {}): VisualScreenshotWithProduct => ({
  id: '01HW0000000000000000000000',
  imageUrl: 'https://example.com/a.png',
  imageAlt: 'alt',
  imageRevision: 1,
  productId: 'product-1',
  title: null,
  platform: null,
  screenType: null,
  productName: '다런',
  productSlug: 'darun',
  productSummary: '요약',
  productLogoUrl: 'https://example.com/logo.png',
  ...overrides,
});

const createMockRepository = () => ({
  findById: vi.fn(),
  findManyByProductIdSortByPriorityDesc: vi.fn(),
  insert: vi.fn(),
  deleteById: vi.fn(),
  updateById: vi.fn(),
  findNearestVisualPublishedBeforeId: vi.fn().mockResolvedValue([]),
  findManyVisualPublishedByFilterAndAfterIdAndLimit: vi.fn(),
  findManyVisualPublishedByFilterAndPageAndLimit: vi.fn(),
  findVisualPublishedById: vi.fn(),
  countVisualPublishedByFilter: vi.fn(),
  insertVisualViewEvent: vi.fn().mockResolvedValue(true),
  setVisualSave: vi.fn().mockResolvedValue({ saved: true }),
  toggleVisualSave: vi.fn().mockResolvedValue({ saved: true }),
  isVisualSaved: vi.fn().mockResolvedValue(false),
  findVisualSavesByUser: vi.fn().mockResolvedValue({ screenshotIds: [], flowIds: [], totalCount: 0 }),
});

describe('GetVisualScreenshots', () => {
  it('first 1~48 범위 밖은 DB 접근 없이 거절한다', async () => {
    const mockRepository = createMockRepository();
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    await expect(useCase.execute({ first: 0 })).rejects.toThrow('pagination/invalid-connection-args');
    await expect(useCase.execute({ first: VISUAL_SCREENSHOTS_MAX_FIRST + 1 })).rejects.toThrow(
      'pagination/invalid-connection-args'
    );
    expect(mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit).not.toHaveBeenCalled();
    expect(mockRepository.countVisualPublishedByFilter).not.toHaveBeenCalled();
  });

  it('trim 후 100자 이하 query는 통과하고 101자는 자르지 않고 거절한다', async () => {
    const mockRepository = createMockRepository();
    mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit.mockResolvedValue([]);
    mockRepository.countVisualPublishedByFilter.mockResolvedValue(0);
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    await useCase.execute({ query: '  ' + '가'.repeat(100) + '  ', first: 24 });
    const filter = mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit.mock
      .calls[0][0] as VisualScreenshotFilter;
    expect(filter.query).toBe('가'.repeat(100));

    await expect(useCase.execute({ query: '가'.repeat(101), first: 24 })).rejects.toMatchObject({
      code: 'product/invalid-args',
    });
  });

  it('자모가 나뉜 한글 검색어를 저장된 이름과 같은 표기로 찾는다', () => {
    expect(normalizeVisualQuery('결제'.normalize('NFD'))).toBe('결제');
  });

  it('SQL 필터 뒤 페이지를 자른다: 24건 초과 시 24건만 반환하고 hasNextPage를 알린다', async () => {
    const mockRepository = createMockRepository();
    const twentyFive = Array.from({ length: 25 }, (_, i) =>
      createScreenshot({ id: `01HW00000000000000000000${String(i).padStart(2, '0')}` })
    );
    mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit.mockImplementation(
      async (filter: VisualScreenshotFilter, limit: number) => twentyFive.slice(0, limit)
    );
    mockRepository.countVisualPublishedByFilter.mockResolvedValue(25);
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    const result = await useCase.execute({ first: 24 });

    expect(mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit).toHaveBeenCalledWith(
      expect.anything(),
      25,
      undefined
    );
    expect(result.screenshots).toHaveLength(24);
    expect(result.hasNextPage).toBe(true);
    expect(result.totalCount).toBe(25);
  });

  it('정확히 24건이면 hasNextPage가 false다', async () => {
    const mockRepository = createMockRepository();
    const twentyFour = Array.from({ length: 24 }, (_, i) =>
      createScreenshot({ id: `01HW00000000000000000000${String(i).padStart(2, '0')}` })
    );
    mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit.mockResolvedValue(twentyFour);
    mockRepository.countVisualPublishedByFilter.mockResolvedValue(24);
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    const result = await useCase.execute({ first: 24 });

    expect(result.screenshots).toHaveLength(24);
    expect(result.hasNextPage).toBe(false);
  });

  it.each(['LATEST', 'POPULAR'] as const)('%s 총건수 조회는 집계 오류를 그대로 전달한다', async sort => {
    const mockRepository = createMockRepository();
    mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit.mockResolvedValue([]);
    mockRepository.findManyVisualPublishedByFilterAndPageAndLimit.mockResolvedValue([]);
    const countError = new Error('집계 실패');
    mockRepository.countVisualPublishedByFilter.mockRejectedValue(countError);
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    await expect(useCase.execute({ sort, first: 24 })).rejects.toBe(countError);
    expect(mockRepository.countVisualPublishedByFilter).toHaveBeenCalledExactlyOnceWith({ query: '' });
  });

  it('최신 목록과 집계가 동시에 실패하면 목록 조회의 오류를 전달한다', async () => {
    const mockRepository = createMockRepository();
    const rowsError = new Error('목록 조회 실패');
    mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit.mockRejectedValue(rowsError);
    mockRepository.countVisualPublishedByFilter.mockRejectedValue(new Error('집계 실패'));
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    await expect(useCase.execute({ first: 24 })).rejects.toBe(rowsError);
  });

  it('잘못된 platform/screenType 필터는 DB 접근 없이 invalid-args로 거절한다', async () => {
    const mockRepository = createMockRepository();
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    await expect(useCase.execute({ platform: 'WINDOWS_PHONE' as string, first: 24 })).rejects.toMatchObject({
      code: 'product/invalid-args',
    });
    await expect(useCase.execute({ screenType: 'SPLASH' as string, first: 24 })).rejects.toMatchObject({
      code: 'product/invalid-args',
    });
    expect(mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit).not.toHaveBeenCalled();
  });

  it('uiElements 필터는 정규화해 repository 필터로 전달한다', async () => {
    const mockRepository = createMockRepository();
    mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit.mockResolvedValue([]);
    mockRepository.countVisualPublishedByFilter.mockResolvedValue(0);
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    await useCase.execute({ uiElements: ['CARD', 'BUTTON', 'CARD'], first: 24 });

    const filter = mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit.mock
      .calls[0][0] as VisualScreenshotFilter;
    expect(filter.uiElements).toEqual(['CARD', 'BUTTON']);
  });

  it('잘못된 uiElements 필터는 DB 접근 없이 invalid-args로 거절한다', async () => {
    const mockRepository = createMockRepository();
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    await expect(useCase.execute({ uiElements: ['CARD', 'SIDEBAR'], first: 24 })).rejects.toMatchObject({
      code: 'product/invalid-args',
    });
    expect(mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit).not.toHaveBeenCalled();
    expect(mockRepository.countVisualPublishedByFilter).not.toHaveBeenCalled();
  });

  it('sort 미지정 시 LATEST로 keyset 조회를 유지한다', async () => {
    const mockRepository = createMockRepository();
    mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit.mockResolvedValue([]);
    mockRepository.countVisualPublishedByFilter.mockResolvedValue(0);
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    await useCase.execute({ first: 24 });

    expect(mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit).toHaveBeenCalledTimes(1);
    expect(mockRepository.findManyVisualPublishedByFilterAndPageAndLimit).not.toHaveBeenCalled();
  });

  it('POPULAR는 오프셋(page) 조회로 분기한다', async () => {
    const mockRepository = createMockRepository();
    mockRepository.findManyVisualPublishedByFilterAndPageAndLimit.mockResolvedValue([]);
    mockRepository.countVisualPublishedByFilter.mockResolvedValue(0);
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    await useCase.execute({ sort: 'POPULAR', first: 24, page: 2 });

    expect(mockRepository.findManyVisualPublishedByFilterAndPageAndLimit).toHaveBeenCalledWith(
      expect.anything(),
      2,
      25
    );
    expect(mockRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit).not.toHaveBeenCalled();
  });

  it('POPULAR에서 page가 1 미만이면 거절한다', async () => {
    const mockRepository = createMockRepository();
    const useCase = new GetVisualScreenshots(mockRepository as unknown as ProductScreenshotRepository);

    await expect(useCase.execute({ sort: 'POPULAR', first: 24, page: 0 })).rejects.toThrow(
      'pagination/invalid-connection-args'
    );
    expect(mockRepository.findManyVisualPublishedByFilterAndPageAndLimit).not.toHaveBeenCalled();
  });
});
