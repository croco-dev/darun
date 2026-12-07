import {
  comparisonChanged,
  comparisonCriterionNotFound,
  productFeatureNotFound,
  ProductFeatureComparisonStoreToken,
  type ComparisonCriterionText,
  type ProductFeatureComparisonStore,
  type SetComparisonLink,
} from '@darun/products-domain';
import { DrizzleToken, type Drizzle } from '@darun/provider-database';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import {
  productComparisonCriteria as criteria,
  productFeatureComparisonLinks as links,
} from '../entities/ProductFeatureComparisonSchema';
import { activeProductFeature, productFeatures as features } from '../entities/ProductFeaturesSchema';
import { products } from '../entities/ProductSchema';
import { lockProductSource } from './productSourceMutex';
import { publicProduct } from './publicProduct';

const emptyLink = { criterionId: null, version: 0 };
const linkFields = { criterionId: links.criterionId, version: links.version };

@Service(ProductFeatureComparisonStoreToken)
export class PostgresqlProductFeatureComparison implements ProductFeatureComparisonStore {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async listCriteria() {
    return this.db.select().from(criteria).orderBy(asc(criteria.labelKo), asc(criteria.id));
  }

  async createCriterion(text: ComparisonCriterionText) {
    const [result] = await this.db.insert(criteria).values(text).returning();
    if (!result) throw new Error('Could not create comparison criterion');
    return result;
  }

  async updateCriterion(id: string, version: number, text: ComparisonCriterionText) {
    const [result] = await this.db
      .update(criteria)
      .set({ ...text, version: sql`${criteria.version} + 1` })
      .where(and(eq(criteria.id, id), eq(criteria.version, version)))
      .returning();
    if (!result) throw comparisonChanged();
    return result;
  }

  async getLink(productId: string, featureId: string) {
    const [result] = await this.db
      .select(linkFields)
      .from(features)
      .leftJoin(links, eq(links.featureId, features.id))
      .where(and(eq(features.id, featureId), eq(features.productId, productId), activeProductFeature));
    if (!result) throw productFeatureNotFound();
    return result.version === null ? emptyLink : { criterionId: result.criterionId, version: result.version };
  }

  setLink({
    productId,
    featureId,
    expectedFeatureRevision,
    expectedVersion,
    criterionId,
    expectedCriterionVersion,
  }: SetComparisonLink) {
    return this.db.transaction(async tx => {
      await lockProductSource(tx, productId);
      const [feature] = await tx
        .select({ revision: features.revision })
        .from(features)
        .where(and(eq(features.id, featureId), eq(features.productId, productId), activeProductFeature));
      if (!feature) throw productFeatureNotFound();
      if (feature.revision !== expectedFeatureRevision) throw comparisonChanged();

      const [current] = await tx.select(linkFields).from(links).where(eq(links.featureId, featureId));
      const link = current ?? emptyLink;
      if (link.version !== expectedVersion) throw comparisonChanged();
      if (criterionId !== null) {
        const [criterion] = await tx
          .select({ version: criteria.version })
          .from(criteria)
          .where(eq(criteria.id, criterionId))
          .for('share');
        if (!criterion) throw comparisonCriterionNotFound();
        if (criterion.version !== expectedCriterionVersion) throw comparisonChanged();
      }
      if (link.criterionId === criterionId) return link;

      const next = { criterionId, version: link.version + 1 };
      await tx
        .insert(links)
        .values({ featureId, ...next })
        .onConflictDoUpdate({ target: links.featureId, set: next });
      return next;
    });
  }

  async listPublicProductsWithSharedCriteria(productId: string, candidateIds: string[]) {
    if (!candidateIds.length) return [];

    const rows = await this.db
      .selectDistinct({ productId: features.productId, criterionId: criteria.id })
      .from(features)
      .innerJoin(products, eq(products.id, features.productId))
      .innerJoin(links, eq(links.featureId, features.id))
      .innerJoin(criteria, eq(criteria.id, links.criterionId))
      .where(and(inArray(products.id, [productId, ...candidateIds]), publicProduct, activeProductFeature));
    const sourceCriteria = new Set(rows.filter(row => row.productId === productId).map(row => row.criterionId));
    const comparable = new Set(rows.filter(row => sourceCriteria.has(row.criterionId)).map(row => row.productId));
    return candidateIds.filter(id => id !== productId && comparable.has(id));
  }

  async listPublicFeatures(productId: string) {
    return this.db
      .select({
        criterion: criteria,
        feature: { id: features.id, name: features.name, summary: features.summary },
      })
      .from(features)
      .innerJoin(products, eq(products.id, features.productId))
      .innerJoin(links, eq(links.featureId, features.id))
      .innerJoin(criteria, eq(criteria.id, links.criterionId))
      .where(and(eq(products.id, productId), publicProduct, activeProductFeature))
      .orderBy(asc(criteria.id), asc(features.id));
  }
}
