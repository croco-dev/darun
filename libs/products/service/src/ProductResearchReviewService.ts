import {
  ProductResearchJobRepositoryToken,
  ProductResearchMaterializationRepositoryToken,
  type ProductResearchJobRepository,
  type ProductResearchMaterializationRepository,
  type ReviewedResearchFeature,
  productInvalidArgs,
} from '@darun/products-domain';
import { getProductInfoLengthError } from '@darun/products-domain/info';
import {
  PRODUCT_RESEARCH_FEATURE_SUMMARY_MAX_LENGTH,
  PRODUCT_RESEARCH_MAX_TAGS,
  inspectReviewedResearchFeature,
  normalizeReviewedResearchText,
  normalizeReviewedResearchUrl,
  normalizeResearchTags,
} from '@darun/products-domain/research';
import { Inject, Service } from 'typedi';

export type ReviewedProductDraftInput = {
  researchJobId: string;
  supplementIds?: string[];
  name: string;
  slug: string;
  summary: string;
  logoUrl: string;
  officialUrl: string;
  officialUrlConfirmed: boolean;
  featureConditionsReviewed?: boolean;
  featureComparisonsReviewed?: boolean;
  categoryIds: string[];
  features: ReviewedResearchFeature[];
  tags: string[];
};

const MAX_SLUG_CHARS = 100;
const MAX_LOGO_URL_CHARS = 255;
const MAX_LINK_URL_CHARS = 255;
const MAX_LINK_TITLE_CHARS = 255;
const MAX_LINK_DISPLAY_CHARS = 100;
const MAX_TAG_NAME_CHARS = 100;
const MAX_FEATURES = 8;
const SAFE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

@Service()
export class ProductResearchReviewService {
  constructor(
    @Inject(ProductResearchJobRepositoryToken)
    private readonly jobRepository?: ProductResearchJobRepository,
    @Inject(ProductResearchMaterializationRepositoryToken)
    private readonly materializationRepository?: ProductResearchMaterializationRepository
  ) {}

  validateReviewedInput(input: ReviewedProductDraftInput): ReviewedProductDraftInput {
    const name = normalizeReviewedResearchText(input.name);
    const summary = normalizeReviewedResearchText(input.summary);
    const slug = input.slug.trim().toLowerCase();
    const logo = normalizeReviewedResearchUrl(input.logoUrl);
    const official = normalizeReviewedResearchUrl(input.officialUrl);
    if (!name) throw productInvalidArgs('서비스 이름을 확인해 주세요.');
    const nameLengthError = getProductInfoLengthError('name', name);
    if (nameLengthError) throw productInvalidArgs(nameLengthError);
    // The review form labels this field "요약", unlike the forms the shared message is written for.
    if (!summary) throw productInvalidArgs('요약을 입력해 주세요.');
    if (getProductInfoLengthError('summary', summary)) throw productInvalidArgs('요약은 255자 이내로 입력해 주세요.');
    if (!SAFE_SLUG.test(slug) || slug.length > MAX_SLUG_CHARS) {
      throw productInvalidArgs('slug 형식이 유효하지 않습니다.');
    }
    if (!logo || logo.length > MAX_LOGO_URL_CHARS) {
      throw productInvalidArgs('로고 URL이 유효하지 않습니다.');
    }
    if (!official || official.length > MAX_LINK_URL_CHARS) {
      throw productInvalidArgs('공식 URL이 유효하지 않습니다.');
    }
    const linkTitle = `${name} 공식 사이트`;
    if (Array.from(linkTitle).length > MAX_LINK_TITLE_CHARS) {
      throw productInvalidArgs('서비스 이름이 길어 공식 링크 제목을 만들 수 없습니다.');
    }
    const displayLink = new URL(official).hostname.toLowerCase();
    if (!displayLink || displayLink.length > MAX_LINK_DISPLAY_CHARS) {
      throw productInvalidArgs('공식 URL이 유효하지 않습니다.');
    }
    if (input.features.length > MAX_FEATURES) {
      throw productInvalidArgs('기능은 최대 8개까지 입력할 수 있습니다.');
    }
    const features = input.features.map((inputFeature, index) => {
      const { feature, invalidName, missingSummary, summaryTooLong, emojiTooLong } =
        inspectReviewedResearchFeature(inputFeature);
      if (invalidName || missingSummary || emojiTooLong) {
        throw productInvalidArgs(`features[${index}]를 확인해 주세요.`);
      }
      if (summaryTooLong) {
        const length = Array.from(feature.summary).length;
        throw productInvalidArgs(
          `기능 ${index + 1} 요약은 ${PRODUCT_RESEARCH_FEATURE_SUMMARY_MAX_LENGTH}자 이내로 입력해 주세요. 현재 ${length}자, ${length - PRODUCT_RESEARCH_FEATURE_SUMMARY_MAX_LENGTH}자 초과입니다.`
        );
      }
      return feature;
    });
    for (const tag of input.tags) {
      const normalized = normalizeReviewedResearchText(tag);
      if (!normalized || Array.from(normalized).length > MAX_TAG_NAME_CHARS || tag.includes('\0')) {
        throw productInvalidArgs('태그를 확인해 주세요.');
      }
    }
    const tags = normalizeResearchTags(input.tags);
    if (tags.length > PRODUCT_RESEARCH_MAX_TAGS) {
      throw productInvalidArgs(`태그는 최대 ${PRODUCT_RESEARCH_MAX_TAGS}개까지 입력할 수 있습니다.`);
    }
    return {
      researchJobId: input.researchJobId,
      ...(input.supplementIds ? { supplementIds: input.supplementIds } : {}),
      name,
      slug,
      summary,
      logoUrl: logo,
      officialUrl: official,
      officialUrlConfirmed: input.officialUrlConfirmed,
      ...(input.featureConditionsReviewed === true ? { featureConditionsReviewed: true } : {}),
      ...(input.featureComparisonsReviewed === true ? { featureComparisonsReviewed: true } : {}),
      categoryIds: [...new Set(input.categoryIds)],
      features,
      tags,
    };
  }

  async getJob(jobId: string): Promise<import('@darun/products-domain').ProductResearchJobEntity | null> {
    if (!this.jobRepository) {
      return null;
    }
    return this.jobRepository.findById(jobId);
  }

  async materializeReviewedProduct(input: ReviewedProductDraftInput) {
    if (!this.jobRepository || !this.materializationRepository) {
      throw productInvalidArgs('리서치 저장소가 설정되지 않았습니다.');
    }
    const validated = this.validateReviewedInput(input);
    return this.materializationRepository.materialize({ ...validated, originalTagNames: input.tags });
  }
}
