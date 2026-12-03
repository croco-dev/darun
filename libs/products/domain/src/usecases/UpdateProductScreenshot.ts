import { Inject, Service } from 'typedi';
import { ProductScreenshot, type ScreenshotCaptureMetadata } from '../entities/ProductScreenshot';
import { normalizeVisualUiElements } from '../entities/VisualUiElement';
import { productInvalidArgs, productScreenshotImageChanged } from '../errors/productError';
import { productScreenshotInUse } from '../errors/productFlowError';
import type { ProductScreenshotRepository } from '../repositories/ProductScreenshotRepository';
import { ProductScreenshotRepositoryToken } from '../repositories/ProductScreenshotRepository';
import {
  normalizeScreenshotCaptureMetadata,
  normalizeScreenshotImageAlt,
  normalizeScreenshotTitle,
  normalizeVisualPlatform,
  normalizeVisualScreenType,
} from './ProductScreenshotMetadata';

@Service()
export class UpdateProductScreenshot {
  constructor(
    @Inject(ProductScreenshotRepositoryToken)
    private readonly productScreenshotRepository: ProductScreenshotRepository
  ) {}

  async execute({
    id,
    title,
    imageAlt,
    platform,
    screenType,
    uiElements,
    expectedImageUrl,
    ...captureMetadata
  }: {
    id: string;
    imageAlt?: string | null;
    title?: string | null;
    platform?: string | null;
    screenType?: string | null;
    uiElements?: readonly string[] | null;
    expectedImageUrl?: string | null;
  } & ScreenshotCaptureMetadata): Promise<ProductScreenshot> {
    const normalizedTitle = title === undefined ? undefined : normalizeScreenshotTitle(title);
    const normalizedPlatform = platform === undefined ? undefined : normalizeVisualPlatform(platform);
    const normalizedScreenType = screenType === undefined ? undefined : normalizeVisualScreenType(screenType);
    const normalizedUiElements = uiElements === undefined ? undefined : normalizeVisualUiElements(uiElements);
    const { capturedOn, appVersion, screenLocale } = normalizeScreenshotCaptureMetadata(captureMetadata);
    const changesCapture = capturedOn !== undefined || appVersion !== undefined || screenLocale !== undefined;
    if (expectedImageUrl == null && changesCapture) {
      throw productInvalidArgs('캡처 정보를 수정하려면 편집을 시작한 이미지 주소를 보내 주세요.');
    }
    const normalizedImageAlt =
      imageAlt === undefined && changesCapture ? undefined : normalizeScreenshotImageAlt(imageAlt);

    const screenshot = await this.productScreenshotRepository.updateById(
      id,
      current =>
        new ProductScreenshot({
          id: current.id,
          imageUrl: current.imageUrl,
          productId: current.productId,
          imageAlt: normalizedImageAlt ?? current.imageAlt,
          imageRevision: current.imageRevision,
          title: normalizedTitle === undefined ? current.title : normalizedTitle,
          platform: normalizedPlatform === undefined ? current.platform : normalizedPlatform,
          screenType: normalizedScreenType === undefined ? current.screenType : normalizedScreenType,
          capturedOn: capturedOn === undefined ? current.capturedOn : capturedOn,
          appVersion: appVersion === undefined ? current.appVersion : appVersion,
          screenLocale: screenLocale === undefined ? current.screenLocale : screenLocale,
        }),
      // 잠금 규약(접근 2): 참조 중인 화면의 플랫폼 변경은 screenshot row를
      // FOR UPDATE로 잠근 뒤 검증한다. 같은 플랫폼 유지 시 제목/alt/유형 수정은 허용한다.
      async (lockedCurrent, findReferencingFlowIds) => {
        if (expectedImageUrl != null && expectedImageUrl !== lockedCurrent.imageUrl) {
          throw productScreenshotImageChanged();
        }
        if (normalizedPlatform !== undefined && lockedCurrent.platform !== normalizedPlatform) {
          const lockedFlowIds = await findReferencingFlowIds();
          if (lockedFlowIds.length > 0) {
            throw productScreenshotInUse();
          }
        }
      },
      normalizedUiElements
    );

    return screenshot;
  }
}
