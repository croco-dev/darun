import {
  comparisonChanged,
  comparisonCriterionNotFound,
  productFeatureNotFound,
  ProductFeatureComparisonStoreToken,
  type ComparisonCriterionText,
  type ProductFeatureComparisonStore,
  type ProductForFeatureCriterion,
  type SetComparisonLink,
} from '@darun/products-domain';
import { DrizzleToken, type Drizzle } from '@darun/provider-database';
import { and, asc, eq, exists, gt, inArray, sql } from 'drizzle-orm';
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
const comparedFeatureFields = { id: features.id, name: features.name, summary: features.summary };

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
        feature: comparedFeatureFields,
      })
      .from(features)
      .innerJoin(products, eq(products.id, features.productId))
      .innerJoin(links, eq(links.featureId, features.id))
      .innerJoin(criteria, eq(criteria.id, links.criterionId))
      .where(and(eq(products.id, productId), publicProduct, activeProductFeature))
      .orderBy(asc(criteria.id), asc(features.id));
  }

  async listPublicCriteria() {
    const publicMatch = this.db
      .select({ id: links.featureId })
      .from(links)
      .innerJoin(features, eq(features.id, links.featureId))
      .innerJoin(products, eq(products.id, features.productId))
      .where(and(eq(links.criterionId, criteria.id), publicProduct, activeProductFeature));
    return this.db
      .select({
        id: criteria.id,
        labelKo: criteria.labelKo,
        labelEn: criteria.labelEn,
        definitionKo: criteria.definitionKo,
        definitionEn: criteria.definitionEn,
      })
      .from(criteria)
      .where(exists(publicMatch))
      .orderBy(asc(criteria.labelKo), asc(criteria.id));
  }

  async listPublicProductsForCriterion(criterionId: string, first: number, after?: string) {
    const matchingProducts = this.db.$with('matching_feature_products').as(
      this.db
        .selectDistinct({ id: products.id })
        .from(links)
        .innerJoin(features, eq(features.id, links.featureId))
        .innerJoin(products, eq(products.id, features.productId))
        .where(
          and(
            eq(links.criterionId, criterionId),
            publicProduct,
            activeProductFeature,
            after === undefined ? undefined : gt(products.id, after)
          )
        )
        .orderBy(asc(products.id))
        .limit(first + 1)
    );
    const rows = await this.db
      .with(matchingProducts)
      .select({
        product: { id: products.id, slug: products.slug, name: products.name },
        feature: comparedFeatureFields,
      })
      .from(matchingProducts)
      .innerJoin(products, eq(products.id, matchingProducts.id))
      .innerJoin(features, eq(features.productId, matchingProducts.id))
      .innerJoin(links, and(eq(links.featureId, features.id), eq(links.criterionId, criterionId)))
      .where(activeProductFeature)
      .orderBy(asc(products.id), asc(features.id));

    const byId = new Map<string, ProductForFeatureCriterion>();
    for (const { product, feature } of rows) {
      const entry = byId.get(product.id);
      if (entry) entry.features.push(feature);
      else byId.set(product.id, { ...product, features: [feature] });
    }
    const page = [...byId.values()].slice(0, first);
    const nextAfter = byId.size > first ? (page[first - 1]?.id ?? null) : null;
    return { products: page, nextAfter };
  }
}
