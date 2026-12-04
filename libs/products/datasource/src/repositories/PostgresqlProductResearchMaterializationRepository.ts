import {
  TagType,
  Product,
  type ProductResearchMaterializationRepository,
  ProductResearchMaterializationRepositoryToken,
  type ValidatedReviewedProductInput,
  productInvalidArgs,
  productSlugAlreadyExists,
} from '@darun/products-domain';
import {
  PRODUCT_RESEARCH_MAX_TAGS,
  isResearchFeatureOnHold,
  normalizeResearchTags,
} from '@darun/products-domain/research';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { categories } from '../entities/CategorySchema';
import { productFeatures } from '../entities/ProductFeaturesSchema';
import { productLinks } from '../entities/ProductLinksSchema';
import { productResearchJobs } from '../entities/ProductResearchJobSchema';
import { products } from '../entities/ProductSchema';
import { productTags } from '../entities/ProductTagsSchema';
import {
  findApprovedProductTagSpellings,
  lockProductTagIdentity,
  matchApprovedProductTagSpelling,
  resolveProductTags,
} from './canonicalProductTags';
import { parseProductResearchResult } from './PostgresqlProductResearchJobRepository';
import { beginProductContentWrite } from './productContentSync';
import { isProductSlugConflict } from './productSlugConflict';
import { lockCategoryMembership } from './productSourceMutex';

const researchTagLimitError = () =>
  productInvalidArgs(`태그는 최대 ${PRODUCT_RESEARCH_MAX_TAGS}개까지 입력할 수 있습니다.`);

@Service(ProductResearchMaterializationRepositoryToken)
export class PostgresqlProductResearchMaterializationRepository implements ProductResearchMaterializationRepository {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async materialize(input: ValidatedReviewedProductInput): Promise<{
    product: Product;
    alreadyCreated: boolean;
  }> {
    try {
      return await this.db.transaction(async tx => {
        // 잠금 순서: research job row(FOR UPDATE) → product/source rows.
        const jobRows = await tx
          .select()
          .from(productResearchJobs)
          .where(eq(productResearchJobs.id, input.researchJobId))
          .for('update')
          .limit(1);
        const jobRow = jobRows[0];
        if (!jobRow) {
          throw productInvalidArgs('존재하지 않는 조사 작업입니다.');
        }
        if (jobRow.refreshProductId) throw productInvalidArgs('기능 재조사 결과는 서비스 상세에서 반영해 주세요.');
        if (jobRow.status !== 'completed') {
          throw productInvalidArgs('완료된 조사 작업만 적용할 수 있습니다.');
        }
        const submittedIds = input.supplementIds ?? [];
        if (
          new Set(submittedIds).size !== submittedIds.length ||
          submittedIds.some(id => id.length > 128 || !id || id.includes('\0'))
        ) {
          throw productInvalidArgs('선택한 보충 조사 ID가 유효하지 않습니다.');
        }
        const accepted = jobRow.materializedProductId
          ? (jobRow.reviewedInput?.supplementIds ?? [])
          : (
              await tx
                .select({ id: productResearchJobs.id })
                .from(productResearchJobs)
                .where(
                  and(
                    eq(productResearchJobs.parentJobId, jobRow.id),
                    eq(productResearchJobs.status, 'supplement_completed'),
                    eq(productResearchJobs.parentSourceSnapshotHash, jobRow.sourceSnapshotHash ?? ''),
                    eq(productResearchJobs.supplementAccepted, true)
                  )
                )
            ).map(row => row.id);
        const acceptedIds = new Set(accepted);
        // A recovery request can return the existing product without resubmitting its accepted IDs.
        const verifySelection = !jobRow.materializedProductId || input.supplementIds !== undefined;
        if (
          verifySelection &&
          (acceptedIds.size !== submittedIds.length || submittedIds.some(id => !acceptedIds.has(id)))
        ) {
          throw productInvalidArgs('채택한 보충 근거가 변경되었습니다. 보충 조사를 새로고침하고 다시 확인해 주세요.');
        }
        if (jobRow.materializedProductId) {
          const existingRows = await tx
            .select()
            .from(products)
            .where(eq(products.id, jobRow.materializedProductId))
            .limit(1);
          const existing = existingRows[0];
          if (!existing) {
            throw productInvalidArgs('조사 작업과 연결된 서비스를 찾을 수 없습니다.');
          }
          return {
            product: new Product({
              ...existing,
              ownedCompanyId: existing.ownedCompanyId ?? undefined,
              description: existing.description ?? undefined,
              publishedAt: existing.publishedAt ?? undefined,
              updatedAt: existing.updatedAt ?? undefined,
              categoryIds: existing.categoryIds ?? [],
            }),
            alreadyCreated: true,
          };
        }

        if (!jobRow.resultJson) {
          throw productInvalidArgs('완료된 조사 결과가 없습니다.');
        }
        const proposals = parseProductResearchResult(jobRow.resultJson)?.features ?? [];
        const heldProposals = proposals.map(feature => isResearchFeatureOnHold(feature.availability?.stage));
        if (heldProposals.some(Boolean)) {
          for (const { proposal } of input.features) {
            if (proposal == null || !Number.isInteger(proposal) || heldProposals[proposal] !== false) {
              throw productInvalidArgs('조사 결과를 새로고침하고 정식 출시를 확인한 기능만 등록해 주세요.');
            }
          }
        }
        if (
          input.features.length > 0 &&
          input.featureComparisonsReviewed !== true &&
          proposals.some(feature => feature.sourceComparisons?.length)
        ) {
          throw productInvalidArgs('화면을 새로고침하고 출처를 비교한 기능의 등록 여부를 확인해 주세요.');
        }
        if (
          input.features.length > 0 &&
          input.featureConditionsReviewed !== true &&
          proposals.some(feature => feature.scopeAnchors?.length)
        ) {
          throw productInvalidArgs('화면을 새로고침하고 등록할 기능의 요금제·플랫폼 조건을 확인해 주세요.');
        }
        if (new URL(jobRow.officialUrl).toString() !== input.officialUrl && input.officialUrlConfirmed !== true) {
          throw productInvalidArgs('변경한 공식 URL을 명시적으로 확인해 주세요.');
        }
        // Keep job-first locking, but enter membership before Category shares or new Product rows.
        await lockCategoryMembership(tx, 'shared');
        const categoryRows =
          input.categoryIds.length > 0
            ? await tx
                .select()
                .from(categories)
                .where(inArray(categories.id, [...input.categoryIds]))
                .for('share')
            : [];
        if (categoryRows.length !== input.categoryIds.length) {
          throw productInvalidArgs('카테고리를 다시 선택해 주세요.');
        }

        const insertedProducts = await tx
          .insert(products)
          .values({
            name: input.name,
            slug: input.slug,
            summary: input.summary,
            logoUrl: input.logoUrl,
            description: null,
            categoryIds: [...input.categoryIds],
            publishedAt: null,
          })
          .returning();
        const inserted = insertedProducts[0];
        if (!inserted) {
          throw productInvalidArgs('서비스 저장에 실패했습니다.');
        }
        const productId = inserted.id;
        const finishContentWrite = await beginProductContentWrite(tx, productId);

        const hostname = new URL(input.officialUrl).hostname.toLowerCase();
        await tx.insert(productLinks).values({
          productId,
          title: `${input.name} 공식 사이트`,
          iconUrl: input.logoUrl,
          link: input.officialUrl,
          displayLink: hostname,
        });

        if (input.features.length > 0) {
          await tx.insert(productFeatures).values(
            input.features.map(feature => ({
              productId,
              name: feature.name,
              emoji: feature.emoji,
              summary: feature.summary,
            }))
          );
        }

        if (input.tags.length > 0) {
          let names = input.tags;
          if (input.originalTagNames?.length) {
            await lockProductTagIdentity(tx, 'shared');
            const originalNames = [...new Set(input.originalTagNames)];
            const candidates = [...new Set(originalNames.flatMap(name => [name, name.trim()]))];
            const representativeByName = await findApprovedProductTagSpellings(tx, candidates);
            const recognized = new Set<string>();
            const unmatched: string[] = [];
            for (const name of originalNames) {
              const match = matchApprovedProductTagSpelling(representativeByName, name);
              if (match) recognized.add(match.representativeName);
              else unmatched.push(name);
            }
            if (recognized.size > PRODUCT_RESEARCH_MAX_TAGS) throw researchTagLimitError();
            names = [...recognized, ...normalizeResearchTags(unmatched)];
          }
          const tagRows = await resolveProductTags(
            tx,
            names.map(name => ({ name, type: TagType.Simple }))
          );
          if (tagRows.length > PRODUCT_RESEARCH_MAX_TAGS) throw researchTagLimitError();
          await tx
            .insert(productTags)
            .values(tagRows.map(tag => ({ productId, tagId: tag.id })))
            .onConflictDoNothing({
              target: [productTags.productId, productTags.tagId],
            });
        }

        const claimedRows = await tx
          .update(productResearchJobs)
          .set({
            materializedProductId: productId,
            appliedAt: new Date(),
            reviewedInput: {
              ...(accepted.length ? { supplementIds: accepted.sort() } : {}),
              name: input.name,
              slug: input.slug,
              summary: input.summary,
              logoUrl: input.logoUrl,
              officialUrl: input.officialUrl,
              categoryIds: input.categoryIds,
              features: input.features,
              tags: input.tags,
            },
            updatedAt: new Date(),
          })
          .where(
            and(eq(productResearchJobs.id, input.researchJobId), isNull(productResearchJobs.materializedProductId))
          )
          .returning({ id: productResearchJobs.id });
        const claimed = claimedRows[0];
        if (!claimed) {
          throw productInvalidArgs('조사 작업 적용 상태가 변경되었습니다.');
        }

        const checkpoint = await finishContentWrite();
        return {
          product: new Product({
            ...inserted,
            ownedCompanyId: inserted.ownedCompanyId ?? undefined,
            description: inserted.description ?? undefined,
            publishedAt: inserted.publishedAt ?? undefined,
            updatedAt: checkpoint?.updatedAt ?? inserted.updatedAt ?? undefined,
            categoryIds: inserted.categoryIds ?? [],
          }),
          alreadyCreated: false,
        };
      });
    } catch (error) {
      if (isProductSlugConflict(error)) {
        throw productSlugAlreadyExists();
      }
      throw error;
    }
  }
}
