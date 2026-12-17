import { createDomainError } from '@darun/utils-error';
import { Inject, Service } from 'typedi';
import type { AlternativeMigration, AlternativeProductDescriptionUpdate } from '../entities/AlternativeProduct';
import type { AlternativeProductRepository } from '../repositories/AlternativeProductRepository';
import { AlternativeProductRepositoryToken } from '../repositories/AlternativeProductRepository';

const seoulToday = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function validateMigration(migration: AlternativeMigration | null | undefined) {
  if (migration == null) return migration;
  const { exportFormat, importFormat, omissions, checkedOn } = migration;
  const { exportFormatEn, importFormatEn, omissionsEn } = migration;
  const english = [exportFormatEn, importFormatEn, omissionsEn];
  const hasEnglish = english.some(text => text?.trim());
  const texts = [exportFormat, importFormat, omissions];
  if (hasEnglish) texts.push(...english.map(text => text ?? ''));
  for (const text of texts) {
    if (!text.trim() || text.includes('\0') || Array.from(text).length > 500) {
      throw createDomainError(
        'alternative-product/invalid-args',
        '내보내기 형식, 가져오기 형식, 빠지는 데이터를 각각 500자 이내로 입력해 주세요.'
      );
    }
  }
  const sourceUrl = migration.sourceUrl.trim();
  const url =
    /^https:\/\/[^/\s]/i.test(sourceUrl) && !/[\s\\]/.test(sourceUrl) && URL.canParse(sourceUrl)
      ? new URL(sourceUrl)
      : null;
  if (!url || url.username || url.password || url.href.length > 2048) {
    throw createDomainError(
      'alternative-product/invalid-args',
      '공식 자료 주소는 로그인 정보가 없는 HTTPS 주소로 입력해 주세요.'
    );
  }
  const date = new Date(`${checkedOn}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(checkedOn) ||
    checkedOn.startsWith('0000') ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== checkedOn
  ) {
    throw createDomainError('alternative-product/invalid-args', '확인일을 연도-월-일 형식으로 입력해 주세요.');
  }
  if (checkedOn > seoulToday.format(new Date())) {
    throw createDomainError('alternative-product/invalid-args', '확인일은 한국 기준 오늘까지 입력할 수 있습니다.');
  }
  return {
    exportFormat,
    importFormat,
    omissions,
    checkedOn,
    sourceUrl: url.href,
    ...(hasEnglish && { exportFormatEn, importFormatEn, omissionsEn }),
  };
}

@Service()
export class UpdateAlternativeProduct {
  constructor(
    @Inject(AlternativeProductRepositoryToken)
    private readonly alternativeProductRepository: AlternativeProductRepository
  ) {}

  async execute({ productId, alternativeProductIds }: { productId: string; alternativeProductIds: string[] }) {
    if (alternativeProductIds.includes(productId)) {
      throw createDomainError('alternative-product/invalid-args', '자기 상품을 대안으로 선택할 수 없습니다.');
    }

    await this.alternativeProductRepository.replaceByProductId(productId, alternativeProductIds);
  }

  async exclude(productId: string, alternativeProductId: string, note: string | null) {
    if (productId === alternativeProductId) {
      throw createDomainError('alternative-product/invalid-args', '자기 상품은 자동 대안에서 제외할 수 없습니다.');
    }

    if (note && note.length > 500) {
      throw createDomainError('alternative-product/invalid-args', '제외 메모는 500자 이하로 입력해 주세요.');
    }

    await this.alternativeProductRepository.exclude({
      productId,
      alternativeProductId,
      note: note?.trim() ? note : null,
    });
  }

  async updateDescription(
    productId: string,
    relationId: string,
    expectedVersion: number,
    description: AlternativeProductDescriptionUpdate
  ) {
    const validateText = (value: string | null) => {
      if (value && (Array.from(value).length > 500 || value.includes('\0'))) {
        throw createDomainError(
          'alternative-product/invalid-args',
          '추천 이유와 차이점은 각각 500자 이하의 텍스트로 입력해 주세요.'
        );
      }
      return value?.trim() ? value : null;
    };
    await this.alternativeProductRepository.updateDescription(productId, relationId, expectedVersion, {
      reasonKo: validateText(description.reasonKo),
      differenceKo: validateText(description.differenceKo),
      reasonEn: validateText(description.reasonEn),
      differenceEn: validateText(description.differenceEn),
      migration: validateMigration(description.migration),
    });
  }

  async restore(productId: string, alternativeProductId: string) {
    await this.alternativeProductRepository.restore(productId, alternativeProductId);
  }
}
