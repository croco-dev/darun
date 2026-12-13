import { Inject, Service } from 'typedi';
import { Magazine } from '../entities/Magazine';
import { magazineInvalidArgs } from '../errors/magazineError';
import { getMagazineLengthErrors } from '../fields/magazineFieldLengths';
import type { MagazineRepository, PrerequisiteInput } from '../repositories/MagazineRepository';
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
    backgroundImageUrl,
    logoImageUrl,
    productIds,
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
    backgroundImageUrl?: string;
    logoImageUrl?: string;
    prerequisites?: PrerequisiteInput[] | null;
    productIds?: string[] | null;
    changeReason?: string | null;
    series?: { name: string; position: number } | null;
  }): Promise<Magazine> {
    const [lengthError] = Object.values(getMagazineLengthErrors({ title, summary, slug }));
    if (lengthError) throw magazineInvalidArgs(lengthError);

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
    const links = prerequisites?.map(({ concept, slug, articleId }) => ({ concept: concept.trim(), slug, articleId }));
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

        if (series !== undefined) {
          magazine.seriesName = seriesName ?? null;
          magazine.seriesPosition = series?.position ?? null;
        }

        return magazine;
      },
      expectedRevision,
      productIds ?? undefined,
      links
    );
  }
}
