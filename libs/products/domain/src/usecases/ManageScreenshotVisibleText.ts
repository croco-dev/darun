import { Inject, Service } from 'typedi';
import { productInvalidArgs } from '../errors/productError';
import {
  ProductScreenshotRepositoryToken,
  type ProductScreenshotRepository,
  type ScreenshotVisibleTextEdit,
} from '../repositories/ProductScreenshotRepository';

@Service()
export class ManageScreenshotVisibleText {
  constructor(
    @Inject(ProductScreenshotRepositoryToken)
    private readonly screenshots: ProductScreenshotRepository
  ) {}

  read(productId: string, id: string) {
    return this.screenshots.findVisibleText(productId, id);
  }

  update(input: Omit<ScreenshotVisibleTextEdit, 'visibleText'> & { visibleText?: string | null }) {
    const { visibleText, expectedImageRevision, expectedTextVersion } = input;
    if (
      !Number.isInteger(expectedImageRevision) ||
      expectedImageRevision < 1 ||
      !Number.isInteger(expectedTextVersion) ||
      expectedTextVersion < 0
    ) {
      throw productInvalidArgs('확인한 이미지와 화면 문구의 버전이 필요합니다.');
    }
    if (visibleText === undefined) {
      throw productInvalidArgs('화면 문구를 입력하거나 지울 문구를 명시해 주세요.');
    }
    if (
      visibleText !== null &&
      (!visibleText.trim() || visibleText.includes('\0') || Array.from(visibleText).length > 5000)
    ) {
      throw productInvalidArgs('화면 문구를 5,000자 이내의 텍스트로 입력해 주세요.');
    }
    return this.screenshots.updateVisibleText({ ...input, visibleText });
  }
}
