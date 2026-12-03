import { companies, companyMerges } from '@darun/companies-datasource';
import {
  findProductsForCompanyMerge,
  lockCompanyMembership,
  lockProductsForCompanyMerge,
  moveProductsToCompany,
  type ProductSourceTransaction,
} from '@darun/products-datasource';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { asc, eq, inArray, or } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { createHash } from 'node:crypto';

const maxProducts = 100;
type StoredCompany = typeof companies.$inferSelect;
type MergeInput = { sourceId: string; targetId: string; requestId: string; expectedRevision: string };

export class CompanyMergeError extends Error {
  constructor(
    readonly code:
      | 'BAD_USER_INPUT'
      | 'NOT_FOUND'
      | 'COMPANY_MERGE_LIMIT'
      | 'COMPANY_MERGE_STALE'
      | 'COMPANY_MERGE_CONFLICT',
    message: string
  ) {
    super(message);
  }
}

function invalidCompanyId(id: string) {
  return !id || id.length > 26 || id.includes('\0');
}

function validatePair(sourceId: string, targetId: string) {
  if (invalidCompanyId(sourceId) || invalidCompanyId(targetId) || sourceId === targetId) {
    throw new CompanyMergeError('BAD_USER_INPUT', '서로 다른 두 회사를 선택해 주세요.');
  }
}

function facts({ name, address, type, startAt }: StoredCompany) {
  return { name, address, type, startAt: startAt?.toISOString() ?? null };
}

async function readLinkedProducts(tx: ProductSourceTransaction, ids: string[]) {
  const linked = await findProductsForCompanyMerge(tx, ids, maxProducts + 1);
  if (linked.length > maxProducts) {
    throw new CompanyMergeError(
      'COMPANY_MERGE_LIMIT',
      `두 회사에 연결된 서비스가 ${maxProducts}개를 넘으면 통합할 수 없습니다.`
    );
  }
  return linked;
}

async function readPreview(tx: ProductSourceTransaction, sourceId: string, targetId: string, lock: boolean) {
  const ids = [sourceId, targetId];
  const companyQuery = tx.select().from(companies).where(inArray(companies.id, ids)).orderBy(asc(companies.id));
  const rows = await (lock ? companyQuery.for('update') : companyQuery);
  const source = rows.find(row => row.id === sourceId);
  const target = rows.find(row => row.id === targetId);
  if (!source || !target) throw new CompanyMergeError('NOT_FOUND', '회사를 찾을 수 없습니다.');

  const [existing] = await tx
    .select({ sourceId: companyMerges.sourceId })
    .from(companyMerges)
    .where(or(inArray(companyMerges.sourceId, ids), eq(companyMerges.targetId, sourceId)))
    .limit(1);
  if (existing) {
    throw new CompanyMergeError(
      'COMPANY_MERGE_CONFLICT',
      '이미 통합된 회사나 다른 회사의 대표 회사는 옮길 수 없습니다.'
    );
  }

  const linked = await readLinkedProducts(tx, ids);
  const sourceProducts = linked.filter(product => product.companyId === sourceId);
  const targetProducts = linked.filter(product => product.companyId === targetId);
  const revision = createHash('sha256')
    .update(JSON.stringify([sourceId, source.version, targetId, target.version, linked]))
    .digest('hex');
  return { source, target, sourceProducts, targetProducts, revision };
}

@Service()
export class PostgresqlCompanyMerges {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async findReceipt(id: string) {
    if (invalidCompanyId(id)) throw new CompanyMergeError('BAD_USER_INPUT', '올바른 회사 ID를 입력해 주세요.');
    const [receipt] = await this.db.select().from(companyMerges).where(eq(companyMerges.sourceId, id));
    return receipt ?? null;
  }

  async preview(sourceId: string, targetId: string) {
    validatePair(sourceId, targetId);
    return this.db.transaction(tx => readPreview(tx, sourceId, targetId, false), {
      isolationLevel: 'repeatable read',
      accessMode: 'read only',
    });
  }

  merge({ sourceId, targetId, requestId, expectedRevision }: MergeInput, actorId: string) {
    validatePair(sourceId, targetId);
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId) || !/^[\da-f]{64}$/.test(expectedRevision)) {
      throw new CompanyMergeError('BAD_USER_INPUT', '통합 내용을 다시 확인해 주세요.');
    }

    return this.db.transaction(async tx => {
      await lockCompanyMembership(tx, 'exclusive');
      const [receipt] = await tx.select().from(companyMerges).where(eq(companyMerges.requestId, requestId));
      if (receipt) {
        if (
          receipt.sourceId === sourceId &&
          receipt.targetId === targetId &&
          receipt.actorId === actorId &&
          receipt.previewRevision === expectedRevision
        ) {
          return receipt;
        }
        throw new CompanyMergeError(
          'COMPANY_MERGE_CONFLICT',
          '이미 사용한 통합 요청입니다. 통합 내용을 다시 확인해 주세요.'
        );
      }

      const linked = await readLinkedProducts(tx, [sourceId, targetId]);
      await lockProductsForCompanyMerge(
        tx,
        linked.map(product => product.id)
      );
      const current = await readPreview(tx, sourceId, targetId, true);
      if (current.revision !== expectedRevision) {
        throw new CompanyMergeError(
          'COMPANY_MERGE_STALE',
          '회사 정보 또는 연결된 서비스가 바뀌었습니다. 통합 내용을 다시 확인해 주세요.'
        );
      }

      await moveProductsToCompany(
        tx,
        sourceId,
        targetId,
        current.sourceProducts.map(product => product.id)
      );
      const [saved] = await tx
        .insert(companyMerges)
        .values({
          sourceId,
          targetId,
          requestId,
          previewRevision: expectedRevision,
          actorId,
          sourceFacts: facts(current.source),
          movedProducts: current.sourceProducts.map(({ id, slug, name, publishedAt, visibilityPaused }) => ({
            id,
            slug,
            name,
            publishedAt: publishedAt?.toISOString() ?? null,
            visibilityPaused,
          })),
        })
        .returning();
      if (!saved) throw new Error('Company merge receipt did not persist');
      return saved;
    });
  }
}
