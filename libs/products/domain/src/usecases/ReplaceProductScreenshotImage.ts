import { Inject, Service } from 'typedi';
import { productInvalidArgs } from '../errors/productError';
import {
  ProductScreenshotRepositoryToken,
  ScreenshotImageAssetsToken,
  type ProductScreenshotRepository,
  type ScreenshotImageAssets,
  type ScreenshotImageReplacement,
} from '../repositories/ProductScreenshotRepository';
import { normalizeScreenshotImageAlt } from './ProductScreenshotMetadata';

@Service()
export class ReplaceProductScreenshotImage {
  constructor(
    @Inject(ProductScreenshotRepositoryToken)
    private readonly screenshots: ProductScreenshotRepository,
    @Inject(ScreenshotImageAssetsToken)
    private readonly assets: ScreenshotImageAssets
  ) {}

  review(productId: string, id: string) {
    return this.screenshots.findImageReplacementReview(productId, id);
  }

  execute(input: ScreenshotImageReplacement) {
    const url = URL.parse(input.imageUrl);
    if (url?.protocol !== 'https:' || url.search || url.hash || !this.assets.identify(url.href)) {
      throw productInvalidArgs('업로드한 스크린샷의 Cloudinary 이미지 주소가 필요합니다.');
    }
    if (!Number.isInteger(input.expectedImageRevision) || input.expectedImageRevision < 1) {
      throw productInvalidArgs('확인한 스크린샷 이미지 버전이 필요합니다.');
    }
    return this.screenshots.replaceImage(
      {
        ...input,
        imageUrl: url.href,
        imageAlt: normalizeScreenshotImageAlt(input.imageAlt),
      },
      this.assets
    );
  }
}
