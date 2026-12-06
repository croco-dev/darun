import { getCompanyInfoLengthError } from '@darun/companies-domain/info';
import { Service } from 'typedi';
import { createHash } from 'node:crypto';
import { PostgresqlCompanyCorrections } from '../../adapters/PostgresqlCompanyCorrections';

type CompanyCorrectionInput = {
  id: string;
  expectedVersion: number;
  expectedLinkedProductRevision: string;
  confirmedLinkedProductVisibility?: boolean | null;
  name: string;
  type: string;
  address: string;
  startAt?: Date | null;
  memo?: string | null;
  referenceUrl?: string | null;
};

export class CompanyCorrectionError extends Error {
  constructor(
    readonly code:
      | 'BAD_USER_INPUT'
      | 'NOT_FOUND'
      | 'COMPANY_CORRECTION_STALE'
      | 'COMPANY_CORRECTION_IMPACT_CHANGED'
      | 'COMPANY_CORRECTION_VISIBILITY_REVIEW_REQUIRED',
    message: string
  ) {
    super(message);
  }
}

function badInput(message: string) {
  return new CompanyCorrectionError('BAD_USER_INPUT', message);
}

function companyId(value: string) {
  if (!value || value.length > 26 || value.includes('\0')) throw badInput('올바른 회사 ID를 입력해 주세요.');
  return value;
}

function linkedProductRevision(
  products: { id: string; name: string; slug: string; publishedAt: Date | null; visibilityPaused: boolean }[]
) {
  const impact = products.map(({ id, name, slug, publishedAt, visibilityPaused }) => [
    id,
    name,
    slug,
    publishedAt !== null,
    visibilityPaused,
  ]);
  return createHash('sha256').update(JSON.stringify(impact)).digest('hex');
}

@Service()
export class CorrectCompany {
  constructor(private readonly companies: PostgresqlCompanyCorrections) {}

  async getDetail(id: string) {
    const detail = await this.companies.findDetail(companyId(id));
    if (!detail) return null;
    return {
      ...detail,
      company: { ...detail.company, startAt: detail.company.startAt ?? undefined },
      version: detail.company.version,
      linkedProductRevision: linkedProductRevision(detail.linkedProducts),
    };
  }

  async getOlderCorrections(id: string, beforeVersion: number) {
    if (beforeVersion < 1) throw badInput('올바른 정정 이력 버전을 입력해 주세요.');
    return this.companies.findOlderCorrections(companyId(id), beforeVersion);
  }

  async execute(input: CompanyCorrectionInput, actorId: string) {
    const id = companyId(input.id);
    const { expectedVersion, expectedLinkedProductRevision } = input;
    if (expectedVersion < 0) throw badInput('올바른 회사 정보 버전을 입력해 주세요.');
    if (!/^[a-f0-9]{64}$/.test(expectedLinkedProductRevision)) throw badInput('연결된 서비스를 다시 확인해 주세요.');
    const memo = input.memo?.trim() || null;
    if (memo && (memo.length > 1000 || memo.includes('\0'))) throw badInput('메모는 1,000자 이내로 입력해 주세요.');
    const submittedUrl = input.referenceUrl?.trim();
    let referenceUrl: string | null = null;
    if (submittedUrl) {
      const url = URL.parse(submittedUrl);
      if (
        submittedUrl.length > 2048 ||
        /[\u0000-\u0020\u007f]/.test(submittedUrl) ||
        !url ||
        (url.protocol !== 'https:' && url.protocol !== 'http:') ||
        url.username ||
        url.password
      ) {
        throw badInput('근거는 올바른 HTTP 또는 HTTPS 주소를 입력해 주세요.');
      }
      referenceUrl = url.href;
    }

    const result = await this.companies
      .correct(id, async (before, readLinkedProducts, merged) => {
        if (merged)
          throw new CompanyCorrectionError(
            'COMPANY_CORRECTION_STALE',
            '이미 통합된 회사입니다. 대표 회사에서 정보를 정정해 주세요.'
          );
        if (before.version !== expectedVersion) {
          throw new CompanyCorrectionError(
            'COMPANY_CORRECTION_STALE',
            '다른 관리자가 먼저 수정했습니다. 최신 회사 정보를 확인한 뒤 다시 저장해 주세요.'
          );
        }
        const linkedProducts = await readLinkedProducts();
        if (linkedProductRevision(linkedProducts) !== expectedLinkedProductRevision) {
          throw new CompanyCorrectionError(
            'COMPANY_CORRECTION_IMPACT_CHANGED',
            '연결된 서비스 목록이나 공개 상태가 바뀌었습니다. 목록을 다시 확인해 주세요.'
          );
        }
        if (!input.confirmedLinkedProductVisibility && linkedProducts.some(product => product.visibilityPaused)) {
          throw new CompanyCorrectionError(
            'COMPANY_CORRECTION_VISIBILITY_REVIEW_REQUIRED',
            '연결된 서비스의 공개 상태를 확인해 주세요. 페이지를 새로고침한 뒤 다시 시도해 주세요.'
          );
        }
        const values = { name: input.name, type: input.type, address: input.address };
        for (const field of ['name', 'type', 'address'] as const) {
          if (values[field] === before[field]) continue;
          const value = values[field].trim();
          if (!value || value.includes('\0')) throw badInput('회사 이름, 유형, 주소를 확인해 주세요.');
          const error = getCompanyInfoLengthError(field, value);
          if (error) throw badInput(error);
          values[field] = value;
        }
        const startAt = input.startAt === undefined ? before.startAt : input.startAt;
        const previous = {
          name: before.name,
          type: before.type,
          address: before.address,
          startAt: before.startAt?.toISOString() ?? null,
        };
        const current = { ...values, startAt: startAt?.toISOString() ?? null };
        if (
          previous.name === current.name &&
          previous.type === current.type &&
          previous.address === current.address &&
          previous.startAt === current.startAt
        ) {
          throw badInput('변경할 회사 정보를 입력해 주세요.');
        }
        return { startAt, previous, current, actorId, memo, referenceUrl };
      })
      .catch((error: unknown) => {
        if (error instanceof CompanyCorrectionError) throw error;
        throw new Error('Company correction could not be saved');
      });

    if (!result) throw new CompanyCorrectionError('NOT_FOUND', '회사를 찾을 수 없습니다.');
    return result;
  }
}
