import { vi } from 'vitest';
import type { ProductRepository } from '../repositories/ProductRepository';

export function createMockRepository(): ProductRepository {
  return {
    publishById: vi.fn(),
    registerCompanyById: vi.fn(),
    updateById: vi.fn(),
    replaceCategoryIds: vi.fn(),
    findAllByBeforeIdAndLimit: vi.fn(),
    findAllByAfterIdAndLimit: vi.fn(),
    findAdminPage: vi.fn(),
    findPublishedByAfterIdAndLimit: vi.fn(),
    findTopNSortByPublishedAtDesc: vi.fn(),
    findRecentPublishedPage: vi.fn(),
    findPublishedByIds: vi.fn(),
    findPublishedOneById: vi.fn(),
    findOneBySlug: vi.fn(),
    findOneById: vi.fn(),
    findOneFreshById: vi.fn(),
    findPublishedOneBySlug: vi.fn(),
    findOtherPublishedByCompany: vi.fn(),
    findPublishedByCategoryId: vi.fn(),
    countPublishedByCategoryId: vi.fn(),
    findPublicProductTag: vi.fn(),
    findPublishedByTagId: vi.fn(),
    findVisualApps: vi.fn(),
    findVisualAppIds: vi.fn(),
    findVisualAppsByIds: vi.fn(),
    findVisualAppPreviews: vi.fn().mockResolvedValue([]),
    findVisualAppCover: vi.fn(),
    countVisualAppScreenshots: vi.fn(),
    hasPublishedAlternatives: vi.fn(),
    findPublishedByCategoryIdAndLimit: vi.fn(),
    countPublishedAll: vi.fn(),
    countAll: vi.fn(),
    insert: vi.fn(),
  };
}
