import { Inject, Service } from 'typedi';
import { isVisualPlatform, isVisualScreenType } from '../entities/VisualClassification';
import type { VisualPlatform, VisualScreenType } from '../entities/VisualClassification';
import { normalizeVisualUiElements } from '../entities/VisualUiElement';
import type { VisualUiElement } from '../entities/VisualUiElement';
import { productInvalidArgs } from '../errors/productError';
import type {
  VisualCapturePeriod,
  VisualScreenshotFilter,
  VisualScreenshotWithProduct,
  VisualSort,
  ProductScreenshotRepository,
} from '../repositories/ProductScreenshotRepository';
import { ProductScreenshotRepositoryToken } from '../repositories/ProductScreenshotRepository';
import { normalizeScreenshotCaptureMetadata, normalizeVisualQuery } from './ProductScreenshotMetadata';

export const VISUAL_SCREENSHOTS_MAX_FIRST = 48;

type GetVisualScreenshotsArgs = {
  query?: string | null;
  platform?: string | null;
  screenType?: string | null;
  uiElements?: readonly string[] | null;
  productSlug?: string | null;
  displayableOnly?: boolean | null;
  capturePeriod?: VisualCapturePeriod | null;
  screenLanguage?: string | null;
  includeRelaxations?: boolean | null;
  sort?: VisualSort | null;
  first: number;
  afterId?: string;
  beforeId?: string;
  page?: number;
};

function resolvePlatformFilter(platform: string | null | undefined): VisualPlatform | undefined {
  if (platform === null || platform === undefined || platform === '') {
    return undefined;
  }
  if (!isVisualPlatform(platform)) {
    throw productInvalidArgs('지원하지 않는 플랫폼 값입니다.');
  }
  return platform;
}

function resolveUiElementsFilter(uiElements: readonly string[] | null | undefined): VisualUiElement[] | undefined {
  if (uiElements === null || uiElements === undefined) {
    return undefined;
  }
  return normalizeVisualUiElements(uiElements);
}

function resolveScreenTypeFilter(screenType: string | null | undefined): VisualScreenType | undefined {
  if (screenType === null || screenType === undefined || screenType === '') {
    return undefined;
  }
  if (!isVisualScreenType(screenType)) {
    throw productInvalidArgs('지원하지 않는 화면 유형 값입니다.');
  }
  return screenType;
}

function validateFirst(first: number) {
  if (!Number.isInteger(first) || first < 1 || first > VISUAL_SCREENSHOTS_MAX_FIRST) {
    throw new Error('pagination/invalid-connection-args');
  }
}

function resolveFilter({
  query,
  platform,
  screenType,
  uiElements,
  productSlug,
  displayableOnly,
  capturePeriod,
  screenLanguage,
}: GetVisualScreenshotsArgs): VisualScreenshotFilter {
  const normalizedQuery = normalizeVisualQuery(query);
  const trimmedProductSlug =
    typeof productSlug === 'string' && productSlug.trim().length > 0 ? productSlug.trim() : undefined;
  const platformFilter = resolvePlatformFilter(platform);
  const screenTypeFilter = resolveScreenTypeFilter(screenType);
  const uiElementsFilter = resolveUiElementsFilter(uiElements);
  const languageFilter = normalizeScreenshotCaptureMetadata({ screenLocale: screenLanguage }).screenLocale;

  return {
    query: normalizedQuery,
    ...(capturePeriod ? { capturePeriod } : {}),
    ...(languageFilter ? { screenLanguage: languageFilter.toLowerCase() } : {}),
    ...(platformFilter ? { platform: platformFilter } : {}),
    ...(screenTypeFilter ? { screenType: screenTypeFilter } : {}),
    ...(uiElementsFilter !== undefined ? { uiElements: uiElementsFilter } : {}),
    ...(displayableOnly ? { displayableOnly: true } : {}),
    ...(trimmedProductSlug ? { productSlug: trimmedProductSlug } : {}),
  };
}

const relaxableFilters = [
  ['QUERY', 'query'],
  ['PLATFORM', 'platform'],
  ['SCREEN_TYPE', 'screenType'],
  ['UI_ELEMENTS', 'uiElements'],
  ['PRODUCT', 'productSlug'],
  ['CAPTURE_PERIOD', 'capturePeriod'],
  ['SCREEN_LANGUAGE', 'screenLanguage'],
] as const satisfies readonly [string, keyof VisualScreenshotFilter][];

type VisualScreenshotRelaxation = { filter: (typeof relaxableFilters)[number][0]; totalCount: number };

type VisualScreenshotPage = {
  screenshots: VisualScreenshotWithProduct[];
  hasNextPage: boolean;
};

function toPage(screenshots: VisualScreenshotWithProduct[], first: number): VisualScreenshotPage {
  const hasNextPage = screenshots.length > first;
  return { screenshots: hasNextPage ? screenshots.slice(0, first) : screenshots, hasNextPage };
}

@Service()
export class GetVisualScreenshots {
  constructor(
    @Inject(ProductScreenshotRepositoryToken)
    private readonly productScreenshotRepository: ProductScreenshotRepository
  ) {}

  async execute(
    args: GetVisualScreenshotsArgs
  ): Promise<
    VisualScreenshotPage & { totalCount: number; hasPreviousPage: boolean; relaxations?: VisualScreenshotRelaxation[] }
  > {
    const { first, afterId, beforeId, page } = args;
    validateFirst(first);
    const sort = args.sort ?? 'LATEST';
    if (sort !== 'LATEST' && sort !== 'POPULAR') {
      throw new Error('pagination/invalid-connection-args');
    }
    if (beforeId !== undefined && (sort !== 'LATEST' || afterId !== undefined || page !== undefined)) {
      throw new Error('pagination/invalid-connection-args');
    }
    const filter = resolveFilter(args);

    if (sort === 'POPULAR') {
      const resolvedPage = page ?? 1;
      if (!Number.isInteger(resolvedPage) || resolvedPage < 1) {
        throw new Error('pagination/invalid-connection-args');
      }
      const rows = await this.productScreenshotRepository.findManyVisualPublishedByFilterAndPageAndLimit(
        filter,
        resolvedPage,
        first + 1
      );
      const totalCount = await this.productScreenshotRepository.countVisualPublishedByFilter(filter);
      return { ...toPage(rows, first), totalCount, hasPreviousPage: resolvedPage > 1 };
    }

    if (beforeId !== undefined) {
      const [rows, totalCount] = await Promise.all([
        this.productScreenshotRepository.findNearestVisualPublishedBeforeId(filter, beforeId, first + 1),
        this.productScreenshotRepository.countVisualPublishedByFilter(filter),
      ]);
      const nearest = rows[0];
      const following = nearest
        ? await this.productScreenshotRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit(
            filter,
            1,
            nearest.id
          )
        : [];
      return {
        screenshots: rows.slice(0, first).reverse(),
        hasNextPage: following.length > 0,
        hasPreviousPage: rows.length > first,
        totalCount,
      };
    }

    const [rows, totalCount] = await Promise.all([
      this.readLatestRows(filter, first, afterId),
      this.productScreenshotRepository.countVisualPublishedByFilter(filter),
    ]);
    const relaxations =
      args.includeRelaxations && afterId === undefined && rows.length === 0 && totalCount === 0
        ? await this.countRelaxations(filter)
        : undefined;
    return {
      ...toPage(rows, first),
      totalCount,
      hasPreviousPage: afterId !== undefined,
      ...(relaxations && { relaxations }),
    };
  }

  private async countRelaxations(filter: VisualScreenshotFilter): Promise<VisualScreenshotRelaxation[]> {
    const candidates = relaxableFilters.filter(([, key]) =>
      key === 'uiElements' ? filter.uiElements?.length : filter[key]
    );
    if (candidates.length === 0) return [];

    // Keep the same public and displayable restrictions as the original search.
    const filters = candidates.map(([, key]) => ({ ...filter, [key]: key === 'query' ? '' : undefined }));
    const counts = await this.productScreenshotRepository.countVisualPublishedByFilters(filters);
    return candidates.flatMap(([name], index) => {
      const totalCount = counts[index] ?? 0;
      return totalCount > 0 ? [{ filter: name, totalCount }] : [];
    });
  }

  async executeLatestPage(
    args: Omit<GetVisualScreenshotsArgs, 'sort' | 'page' | 'beforeId'>
  ): Promise<VisualScreenshotPage> {
    const { first, afterId } = args;
    validateFirst(first);
    const rows = await this.readLatestRows(resolveFilter(args), first, afterId);
    return toPage(rows, first);
  }

  private readLatestRows(filter: VisualScreenshotFilter, first: number, afterId?: string) {
    return this.productScreenshotRepository.findManyVisualPublishedByFilterAndAfterIdAndLimit(
      filter,
      first + 1,
      afterId
    );
  }
}
