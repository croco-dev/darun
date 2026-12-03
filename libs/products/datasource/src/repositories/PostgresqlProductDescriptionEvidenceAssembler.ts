import {
  ProductDescriptionEvidenceAssemblerToken,
  projectProductDescriptionEvidence,
  prepareProductDescriptionEvidence,
  ProductError,
  type ProductDescriptionEvidenceSelection,
  productDescriptionEvidenceReadFailed,
  type IProductDescriptionEvidenceAssembler,
  type ProductDescriptionEvidenceSources,
  type ProductResearchDraftV1,
} from '@darun/products-domain';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { categories } from '../entities/CategorySchema';
import { activeProductFeature, productFeatures } from '../entities/ProductFeaturesSchema';
import { productFlows, productFlowSteps } from '../entities/ProductFlowsSchema';
import { productLinks } from '../entities/ProductLinksSchema';
import { productResearchJobs } from '../entities/ProductResearchJobSchema';
import { products } from '../entities/ProductSchema';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';
import { productTags } from '../entities/ProductTagsSchema';
import { tags } from '../entities/TagSchema';
import { readAdoptedFeatureResearchSources, readLatestAppliedFeatureResearch } from './productFeatureResearchEvidence';
import { lockProductSource } from './productSourceMutex';

type EvidenceTransaction = Parameters<Parameters<Drizzle['transaction']>[0]>[0];

export interface ProductDescriptionSourceRows {
  product: typeof products.$inferSelect;
  categories: Array<typeof categories.$inferSelect | null>;
  features: Array<typeof productFeatures.$inferSelect>;
  tags: string[];
  links: Array<typeof productLinks.$inferSelect>;
  screenshots: Array<typeof productScreenshots.$inferSelect>;
  flows: Array<typeof productFlows.$inferSelect & { steps: Array<{ caption: string; screenshotId: string }> }>;
  researchSources: ProductDescriptionEvidenceSources['researchSources'];
}

/** Fresh source rows, reusable inside Apply's Product-first transaction; never uses DataLoaders. */
export async function readProductDescriptionEvidenceSources(
  tx: EvidenceTransaction,
  productId: string
): Promise<ProductDescriptionSourceRows> {
  const product = await lockProductSource(tx, productId);
  const categoryRows = product.categoryIds.length
    ? await tx
        .select()
        .from(categories)
        .where(inArray(categories.id, product.categoryIds))
        .orderBy(asc(categories.id))
        .for('share')
    : [];
  const features = await tx
    .select()
    .from(productFeatures)
    .where(and(eq(productFeatures.productId, productId), activeProductFeature));
  const tagRows = await tx
    .select({ name: tags.name })
    .from(productTags)
    .innerJoin(tags, eq(productTags.tagId, tags.id))
    .where(eq(productTags.productId, productId));
  const links = await tx.select().from(productLinks).where(eq(productLinks.productId, productId));
  const screenshots = await tx.select().from(productScreenshots).where(eq(productScreenshots.productId, productId));
  const flows = await tx.select().from(productFlows).where(eq(productFlows.productId, productId));
  const steps = flows.length
    ? await tx
        .select()
        .from(productFlowSteps)
        .where(
          inArray(
            productFlowSteps.flowId,
            flows.map(flow => flow.id)
          )
        )
        .orderBy(asc(productFlowSteps.flowId), asc(productFlowSteps.position))
    : [];
  const appliedResearch = await readLatestAppliedFeatureResearch(tx, productId);
  const [research] = await tx
    .select({
      id: productResearchJobs.id,
      status: productResearchJobs.status,
      resultJson: productResearchJobs.resultJson,
      reviewedInput: productResearchJobs.reviewedInput,
      sourceSnapshotHash: productResearchJobs.sourceSnapshotHash,
    })
    .from(productResearchJobs)
    .where(eq(productResearchJobs.materializedProductId, productId))
    .limit(1);
  let researchSources: ProductDescriptionEvidenceSources['researchSources'] = [];
  if (appliedResearch) {
    researchSources = readAdoptedFeatureResearchSources(appliedResearch).map(source => ({
      ...source,
      id: `${appliedResearch.id}:${source.id}`,
    }));
  } else if (research?.status === 'completed' && research.resultJson !== null) {
    const draft = JSON.parse(research.resultJson) as ProductResearchDraftV1;
    if (draft.version !== 1 || !Array.isArray(draft.sources)) {
      throw new Error('Invalid persisted research evidence');
    }
    researchSources = [...draft.sources];
  }
  if (research?.status === 'completed') {
    const supplementIds = research.reviewedInput?.supplementIds ?? [];
    if (supplementIds.length) {
      const rows = await tx
        .select()
        .from(productResearchJobs)
        .where(
          and(
            eq(productResearchJobs.parentJobId, research.id),
            eq(productResearchJobs.status, 'supplement_completed'),
            eq(productResearchJobs.parentSourceSnapshotHash, research.sourceSnapshotHash ?? ''),
            inArray(productResearchJobs.id, supplementIds)
          )
        )
        .orderBy(asc(productResearchJobs.createdAt), asc(productResearchJobs.id));
      if (rows.length !== supplementIds.length) throw new Error('Missing persisted supplemental evidence');
      for (const row of rows) {
        const result = row.supplementResult;
        if (!result?.answer) throw new Error('Invalid persisted supplemental evidence');
        for (const source of result.sources) {
          const excerpts = result.anchors.filter(anchor => anchor.sourceId === source.id).map(anchor => anchor.excerpt);
          if (!excerpts.length) continue;
          researchSources.push({
            ...source,
            snippet: excerpts.join('\n'),
            extraSnippets: [],
            supplementId: row.id,
            supplementQuestion: row.supplementQuestion ?? '',
          });
        }
      }
    }
  }
  const categoryById = new Map(categoryRows.map(category => [category.id, category]));
  const stepsByFlow = new Map<string, Array<{ caption: string; screenshotId: string }>>();
  for (const step of steps) {
    const group = stepsByFlow.get(step.flowId) ?? [];
    group.push({ caption: step.caption, screenshotId: step.screenshotId });
    stepsByFlow.set(step.flowId, group);
  }
  return {
    product,
    categories: product.categoryIds.map(id => categoryById.get(id) ?? null),
    features,
    tags: tagRows.map(tag => tag.name),
    links,
    screenshots,
    flows: flows.map(flow => ({
      ...flow,
      steps: stepsByFlow.get(flow.id) ?? [],
    })),
    researchSources,
  } satisfies ProductDescriptionEvidenceSources;
}

@Service(ProductDescriptionEvidenceAssemblerToken)
export class PostgresqlProductDescriptionEvidenceAssembler implements IProductDescriptionEvidenceAssembler {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async assemble(productId: string, selection?: ProductDescriptionEvidenceSelection) {
    return this.read(productId, sources => projectProductDescriptionEvidence(sources, selection));
  }

  async prepare(productId: string) {
    return this.read(productId, prepareProductDescriptionEvidence);
  }

  private async read<T>(productId: string, project: (sources: ProductDescriptionEvidenceSources) => T): Promise<T> {
    try {
      return await this.db.transaction(async tx => project(await readProductDescriptionEvidenceSources(tx, productId)));
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        (error.code === ProductError.NotFound || error.code === ProductError.InvalidArgs)
      ) {
        throw error;
      }
      throw productDescriptionEvidenceReadFailed('snapshot', error);
    }
  }
}
