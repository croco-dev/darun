import { Token } from 'typedi';
import { ProductScreenshot, type ScreenshotCaptureSnapshot } from '../entities/ProductScreenshot';
import type { VisualPlatform, VisualScreenType } from '../entities/VisualClassification';
import type { VisualUiElement } from '../entities/VisualUiElement';
import type {
  ScreenshotWritingExample,
  VisualWritingExample,
  VisualWritingIntent,
} from '../entities/VisualWritingExample';
import type { VisualSaveCursor } from './VisualSaveCursor';

export type VisualScreenshotWithProduct = ProductScreenshot & {
  visibleText?: string | null;
  productName: string;
  productSlug: string;
  productSummary: string;
  productLogoUrl: string;
};

export type VisualCapturePeriod = 'LAST_30_DAYS' | 'LAST_YEAR' | 'UNKNOWN';

export type VisualScreenshotFilter = {
  query: string;
  platform?: VisualPlatform;
  screenType?: VisualScreenType;
  productSlug?: string;
  uiElements?: readonly VisualUiElement[];
  displayableOnly?: boolean;
  capturePeriod?: VisualCapturePeriod;
  screenLanguage?: string;
};

export type VisualSort = 'LATEST' | 'POPULAR';

export type ScreenshotImageReplacement = {
  id: string;
  productId: string;
  expectedImageRevision: number;
  imageUrl: string;
  imageAlt: string;
  actorId: string;
};

export interface ScreenshotImageAssets {
  identify(url: string): string | null;
  identifyUpload(url: string, product: { id: string; slug: string }): string | null;
}

export const ScreenshotImageAssetsToken = new Token<ScreenshotImageAssets>('ScreenshotImageAssets');

export type ScreenshotImageReplacementRecord = {
  imageRevision: number;
  previousImageUrl: string;
  imageUrl: string;
  actorId: string;
  replacedAt: Date;
};

export type ScreenshotImageReplacementReview = {
  screenshot: ProductScreenshot;
  flowSteps: { flowId: string; title: string; position: number; caption: string }[];
  history: ScreenshotImageReplacementRecord[];
};

export type ScreenshotVisibleText = {
  id: string;
  imageUrl: string;
  imageAlt: string;
  imageRevision: number;
  visibleText: string | null;
  basedOnImageRevision: number | null;
  textVersion: number;
  writingExamples: ScreenshotWritingExample[];
};

export type ScreenshotVisibleTextEdit = {
  id: string;
  productId: string;
  expectedImageRevision: number;
  expectedTextVersion: number;
  visibleText: string | null;
  writingExamples?: readonly ScreenshotWritingExample[];
};

export interface ProductScreenshotRepository {
  findManyByProductIdSortByPriorityDesc(productId: string): Promise<ProductScreenshot[]>;
  reorder(
    productId: string,
    orderedIds: readonly string[],
    expectedOrderIds: readonly string[],
    expectedCoverId: string | null
  ): Promise<void>;
  findById(id: string): Promise<ProductScreenshot | null>;
  findCaptureMetadataByScreenshotIds(
    ids: readonly string[],
    scope: 'public' | 'admin'
  ): Promise<Record<string, ScreenshotCaptureSnapshot>>;
  insert(productScreenshot: ProductScreenshot, requestId?: string): Promise<ProductScreenshot>;
  findImageReplacementReview(productId: string, id: string): Promise<ScreenshotImageReplacementReview>;
  replaceImage(replacement: ScreenshotImageReplacement, assets: ScreenshotImageAssets): Promise<ProductScreenshot>;
  findVisibleText(productId: string, id: string): Promise<ScreenshotVisibleText>;
  updateVisibleText(edit: ScreenshotVisibleTextEdit): Promise<ScreenshotVisibleText>;
  findPublicWritingExamples(
    intent: VisualWritingIntent,
    limit: number,
    after?: string
  ): Promise<VisualWritingExample[]>;
  deleteById(id: string): Promise<void>;
  /** Locked validation reads references through the supplied transaction-scoped reader. */
  updateById(
    id: string,
    modifier: (screenshot: ProductScreenshot) => ProductScreenshot,
    validateLocked?: (locked: ProductScreenshot, findReferencingFlowTitles: () => Promise<string[]>) => Promise<void>,
    /** Same transaction as metadata; undefined preserves tags, null/[] clears them. */
    uiElements?: readonly string[] | null
  ): Promise<ProductScreenshot>;
  /** Reference validation, row deletion, content checkpoint and media cleanup intent commit together.
   * Remote cleanup runs after commit in a recoverable worker, outside Product/screenshot locks.
   */
  deleteWithLock(
    id: string,
    validateLocked: (locked: ProductScreenshot, findReferencingFlowTitles: () => Promise<string[]>) => Promise<void>
  ): Promise<void>;
  findManyVisualPublishedByFilterAndAfterIdAndLimit(
    filter: VisualScreenshotFilter,
    limit: number,
    afterId?: string
  ): Promise<VisualScreenshotWithProduct[]>;
  findNearestVisualPublishedBeforeId(
    filter: VisualScreenshotFilter,
    beforeId: string,
    limit: number
  ): Promise<VisualScreenshotWithProduct[]>;
  /**
   * M1 인기순 오프셋 조회. 배치 테이블 없이 집계 테이블
   * (visual_view_events/visual_saves) 서브쿼리로 실시간 SQL ORDER BY 계산한다.
   * 느려지면 배치 도입을 검토한다.
   */
  findManyVisualPublishedByFilterAndPageAndLimit(
    filter: VisualScreenshotFilter,
    page: number,
    limit: number
  ): Promise<VisualScreenshotWithProduct[]>;
  findVisualPublishedById(id: string): Promise<VisualScreenshotWithProduct | null>;
  findVisualPublishedPatternExamples(
    source: { productId: string; platform: VisualPlatform; screenType: VisualScreenType },
    limit: number
  ): Promise<VisualScreenshotWithProduct[]>;
  countVisualPublishedByFilter(filter: VisualScreenshotFilter): Promise<number>;
  countVisualPublishedByFilters(filters: readonly VisualScreenshotFilter[]): Promise<number[]>;
  /**
   * M2 조회 기록. 같은 viewerHash+target의 24시간 내 중복은 무시한다.
   * true면 신규 기록, false면 중복 무시(24시간 내 기존 기록 존재).
   */
  insertVisualViewEvent(params: { screenshotId?: string; flowId?: string; viewerHash: string }): Promise<boolean>;
  /**
   * M3 저장 토글. 로그인 필수.
   * 이미 저장했으면 삭제하고 saved:false, 아니면 생성하고 saved:true.
   */
  toggleVisualSave(params: { screenshotId?: string; flowId?: string; userId: string }): Promise<{ saved: boolean }>;
  /** 원하는 저장 상태로 수렴한다. 같은 목표의 재전송은 저장 시각도 보존한다. */
  setVisualSave(params: {
    screenshotId?: string;
    flowId?: string;
    userId: string;
    saved: boolean;
  }): Promise<{ saved: boolean }>;
  /** M3 저장 여부 조회. 로그인 필수. */
  isVisualSaved(params: { screenshotId?: string; flowId?: string; userId: string }): Promise<boolean>;
  /** M3 내 저장 목록. 로그인 필수. 화면·플로 중 하나 지정. */
  findVisualSavesByUser(params: {
    userId: string;
    kind: 'screenshot' | 'flow';
    limit: number;
    offset: number;
  }): Promise<{ screenshotIds: string[]; flowIds: string[]; totalCount: number }>;
  /**
   * M4 내 저장 화면 카드 목록. 로그인 필수.
   * 저장 시각 내림차순(LATEST) + id 내림차순 tiebreak, 공개 제품만.
   */
  findManyVisualSavedScreenshotsByUser(params: {
    userId: string;
    limit: number;
    offset: number;
    after?: VisualSaveCursor;
  }): Promise<{
    screenshots: (VisualScreenshotWithProduct & {
      saveCursor: VisualSaveCursor;
    })[];
    totalCount: number;
  }>;
  /**
   * 스크린샷 UI 요소 태그 전체 교체 저장.
   * 닫힌 집합 밖 값은 거절한다. 반환값은 정규화된 현재 태그다.
   */
  replaceScreenshotUiElements(
    screenshotId: string,
    elements: readonly string[] | null | undefined
  ): Promise<VisualUiElement[]>;
  /**
   * 스크린샷별 UI 요소 태그 일괄 조회. 요청 id마다 목록을 묶어 반환한다.
   */
  findScreenshotUiElementsByScreenshotIds(screenshotIds: readonly string[]): Promise<Record<string, VisualUiElement[]>>;
}

export const ProductScreenshotRepositoryToken = new Token<ProductScreenshotRepository>('ProductScreenshotRepository');
