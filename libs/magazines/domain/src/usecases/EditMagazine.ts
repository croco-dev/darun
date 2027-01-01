import { Inject, Service } from 'typedi';
import { Magazine } from '../entities/Magazine';
import { magazineInvalidArgs } from '../errors/magazineError';
import { normalizeMagazineCitations } from '../fields/magazineCitations';
import { getMagazineLengthErrors } from '../fields/magazineFieldLengths';
import { getMagazineUsageRecordError, type MagazineUsageRecord } from '../fields/magazineUsageRecord';
import type { MagazineRepository, CitationInput, PrerequisiteInput } from '../repositories/MagazineRepository';
import { MagazineRepositoryToken } from '../repositories/MagazineRepository';
import { isValidMagazineSlug } from '../slug/isValidMagazineSlug';

@Service()
export class EditMagazine {
  constructor(
    @Inject(MagazineRepositoryToken)
    private readonly magazineRepository: MagazineRepository
  ) {}

  async execute({
    id,
    expectedRevision,
    slug,
    title,
    summary,
    content,
    usageRecord,
    backgroundImageUrl,
    logoImageUrl,
    productIds,
    citations,
    prerequisites,
    series,
    changeReason,
  }: {
    id: string;
    expectedRevision: number;
    slug?: string;
    title?: string;
    summary?: string;
    content?: string;
    usageRecord?: MagazineUsageRecord | null;
    backgroundImageUrl?: string;
    logoImageUrl?: string;
    citations?: CitationInput[] | null;
    prerequisites?: PrerequisiteInput[] | null;
    productIds?: string[] | null;
    changeReason?: string | null;
    series?: { name: string; position: number } | null;
  }): Promise<Magazine> {
    const [lengthError] = Object.values(getMagazineLengthErrors({ title, summary, slug }));
    if (lengthError) throw magazineInvalidArgs(lengthError);
    const usageError = usageRecord && getMagazineUsageRecordError(usageRecord);
    if (usageError) throw magazineInvalidArgs(usageError);

    if (slug !== undefined && !isValidMagazineSlug(slug)) {
      throw magazineInvalidArgs('상세 주소로 사용할 수 없는 슬러그입니다.');
    }
    if (
      productIds != null &&
      (productIds.some(productId => !productId.trim() || productId.length > 26) ||
        new Set(productIds).size !== productIds.length)
    ) {
      throw magazineInvalidArgs('소개할 서비스를 중복 없이 선택해주세요.');
    }
    const sources = citations == null ? undefined : normalizeMagazineCitations(citations);
    if (sources === null)
      throw magazineInvalidArgs('참고문헌 제목과 원문 주소를 확인해주세요. 같은 주소는 한 번만 입력할 수 있습니다.');
    const links = prerequisites?.map(({ concept, slug, articleId }) => ({
      concept: concept.trim(),
      slug: slug.trim(),
      articleId,
    }));
    if (
      links &&
      (links.some(
        link =>
          !link.concept ||
          link.concept.length > 120 ||
          !isValidMagazineSlug(link.slug) ||
          getMagazineLengthErrors({ slug: link.slug }).slug
      ) ||
        new Set(links.map(link => link.concept)).size !== links.length)
    ) {
      throw magazineInvalidArgs('개념을 120자 이내로 중복 없이 입력하고 보충 글 주소를 확인해주세요.');
    }
    const seriesName = series?.name.trim();
    if (
      series &&
      (!seriesName ||
        seriesName.length > 120 ||
        !Number.isInteger(series.position) ||
        series.position < 1 ||
        series.position > 2147483647)
    ) {
      throw magazineInvalidArgs('연재 이름은 120자 이내로, 회차 순서는 1 이상의 정수로 입력해주세요.');
    }

    return this.magazineRepository.updateById(
      id,
      magazine => {
        if (!isValidMagazineSlug(slug ?? magazine.slug)) {
          throw magazineInvalidArgs('상세 주소로 사용할 수 없는 슬러그입니다.');
        }
        const reason = changeReason?.trim();
        if (reason) {
          if (!magazine.publishedAt || reason.length > 200 || /[\r\n\u2028\u2029]/u.test(reason)) {
            throw magazineInvalidArgs('발행한 글의 변경 이유를 200자 이내 한 줄로 입력해 주세요.');
          }
          magazine.changeReason = reason;
          magazine.changedAt = new Date();
        }
        magazine.update({
          slug,
          title,
          summary,
          content,
          backgroundImageUrl,
          logoImageUrl,
        });

        if (usageRecord !== undefined) magazine.usageRecord = usageRecord;

        if (series !== undefined) {
          magazine.seriesName = seriesName ?? null;
          magazine.seriesPosition = series?.position ?? null;
        }

        return magazine;
      },
      expectedRevision,
      productIds ?? undefined,
      links,
      sources
    );
  }
}
