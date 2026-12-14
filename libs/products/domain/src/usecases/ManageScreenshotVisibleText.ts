import { Inject, Service } from 'typedi';
import { VisualWritingIntent, type ScreenshotWritingExample } from '../entities/VisualWritingExample';
import { productInvalidArgs } from '../errors/productError';
import {
  ProductScreenshotRepositoryToken,
  type ProductScreenshotRepository,
  type ScreenshotVisibleTextEdit,
} from '../repositories/ProductScreenshotRepository';

const PAGE_SIZE = 24;
const CURSOR_PATTERN = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const writingIntents = new Set(Object.values(VisualWritingIntent));

function validateWritingExamples(examples: readonly ScreenshotWritingExample[], visibleText: string | null) {
  if (examples.length > 10) {
    throw productInvalidArgs('화면 하나에 문구 사례를 10개까지 저장할 수 있습니다.');
  }
  const seen = new Set<string>();
  for (const { intent, excerpt } of examples) {
    if (!writingIntents.has(intent) || !excerpt.trim() || Array.from(excerpt).length > 300) {
      throw productInvalidArgs('표현 의도를 고르고 300자 이내의 문구를 발췌해 주세요.');
    }
    if (!visibleText?.includes(excerpt)) {
      throw productInvalidArgs('화면에서 확인한 문구에 있는 내용만 발췌할 수 있습니다.');
    }
    const key = `${intent}\0${excerpt}`;
    if (seen.has(key)) throw productInvalidArgs('같은 의도에 같은 문구를 두 번 추가할 수 없습니다.');
    seen.add(key);
  }
}

@Service()
export class ManageScreenshotVisibleText {
  constructor(
    @Inject(ProductScreenshotRepositoryToken)
    private readonly screenshots: ProductScreenshotRepository
  ) {}

  read(productId: string, id: string) {
    return this.screenshots.findVisibleText(productId, id);
  }

  update(
    input: Omit<ScreenshotVisibleTextEdit, 'visibleText' | 'writingExamples'> & {
      visibleText?: string | null;
      writingExamples?: readonly ScreenshotWritingExample[] | null;
    }
  ) {
    const { visibleText, writingExamples, expectedImageRevision, expectedTextVersion } = input;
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
    if (writingExamples) validateWritingExamples(writingExamples, visibleText);
    return this.screenshots.updateVisibleText({ ...input, visibleText, writingExamples: writingExamples ?? undefined });
  }

  async listPublicExamples(intent: VisualWritingIntent, after?: string | null) {
    if (after != null && !CURSOR_PATTERN.test(after)) {
      throw productInvalidArgs('문구 사례 목록의 페이지 주소가 올바르지 않습니다.');
    }
    const nodes = await this.screenshots.findPublicWritingExamples(intent, PAGE_SIZE + 1, after ?? undefined);
    const hasNext = nodes.length > PAGE_SIZE;
    if (hasNext) nodes.pop();
    return { nodes, next: hasNext ? nodes[PAGE_SIZE - 1]!.id : null };
  }
}
