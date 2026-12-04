import {
  type ProductFeatureResearchChange,
  productFeatureResearchChanged,
  productIdempotencyKeyConflict,
  productInvalidArgs,
} from '@darun/products-domain';
import { inspectReviewedResearchFeature } from '@darun/products-domain/research';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, desc, eq } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { activeProductFeature, productFeatures } from '../entities/ProductFeaturesSchema';
import { productResearchJobs, type ProductResearchJobRow } from '../entities/ProductResearchJobSchema';
import { products } from '../entities/ProductSchema';
import { parseProductResearchResult, toProductResearchJobEntity } from './PostgresqlProductResearchJobRepository';
import { beginProductContentWrite } from './productContentSync';
import { readAdoptedFeatureResearchSources, readLatestAppliedFeatureResearch } from './productFeatureResearchEvidence';
import { lockProductSource } from './productSourceMutex';

type Selection = { proposal: number; featureId?: string | null };
type ApplyInput = {
  productId: string;
  jobId: string;
  expectedRevision: string;
  selections: Selection[];
};

function application(row: ProductResearchJobRow) {
  if (row.refreshAppliedRevision === null || !row.refreshChanges || !row.appliedAt) {
    throw new Error('Invalid persisted feature research application');
  }
  return {
    jobId: row.id,
    officialUrl: row.officialUrl,
    revision: row.refreshAppliedRevision.toString(),
    appliedAt: row.appliedAt,
    changes: row.refreshChanges,
    sources: readAdoptedFeatureResearchSources(row),
  };
}

@Service()
export class PostgresqlProductFeatureResearch {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async read(slug: string, jobId?: string | null) {
    return this.db.transaction(
      async tx => {
        const [product] = await tx
          .select({ id: products.id, contentRevision: products.contentRevision })
          .from(products)
          .where(eq(products.slug, slug))
          .limit(1);
        if (!product) return null;

        const features = await tx
          .select({ id: productFeatures.id, name: productFeatures.name, summary: productFeatures.summary })
          .from(productFeatures)
          .where(and(eq(productFeatures.productId, product.id), activeProductFeature))
          .orderBy(asc(productFeatures.id));
        const [job] = await tx
          .select()
          .from(productResearchJobs)
          .where(
            and(
              eq(productResearchJobs.refreshProductId, product.id),
              jobId ? eq(productResearchJobs.id, jobId) : undefined
            )
          )
          .orderBy(desc(productResearchJobs.createdAt), desc(productResearchJobs.id))
          .limit(1);
        const latestApplied = await readLatestAppliedFeatureResearch(tx, product.id);
        return {
          productId: product.id,
          revision: product.contentRevision.toString(),
          features,
          job: job ? toProductResearchJobEntity(job) : null,
          canApply:
            job?.status === 'completed' &&
            job.resultJson !== null &&
            job.refreshAppliedRevision === null &&
            job.refreshContentRevision === product.contentRevision,
          latestApplied: latestApplied ? application(latestApplied) : null,
        };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' }
    );
  }

  async apply({ productId, jobId, expectedRevision, selections }: ApplyInput) {
    if (!/^[\w-]{1,26}$/.test(productId) || !/^[\w-]{1,64}$/.test(jobId) || !/^\d{1,19}$/.test(expectedRevision)) {
      throw productInvalidArgs('서비스와 조사 작업을 다시 확인해 주세요.');
    }
    if (!selections.length || selections.length > 8) throw productInvalidArgs('반영할 기능을 1~8개 선택해 주세요.');
    const ordered = [...selections].sort((a, b) => a.proposal - b.proposal);
    const targets = ordered.flatMap(({ featureId }) => (featureId == null ? [] : [featureId]));
    if (
      new Set(ordered.map(({ proposal }) => proposal)).size !== ordered.length ||
      new Set(targets).size !== targets.length ||
      targets.some(id => !/^[\w-]{1,26}$/.test(id))
    ) {
      throw productInvalidArgs('한 제안이나 기존 기능을 두 번 선택할 수 없습니다.');
    }

    return this.db.transaction(async tx => {
      const product = await lockProductSource(tx, productId);
      const [job] = await tx
        .select()
        .from(productResearchJobs)
        .where(and(eq(productResearchJobs.refreshProductId, product.id), eq(productResearchJobs.id, jobId)))
        .for('update');
      const draft = job?.status === 'completed' ? parseProductResearchResult(job.resultJson) : null;
      if (!job || !draft) throw productInvalidArgs('이 서비스에서 완료된 조사 결과를 선택해 주세요.');
      if (job.refreshContentRevision?.toString() !== expectedRevision) throw productFeatureResearchChanged();
      if (job.refreshAppliedRevision !== null) {
        const applied = application(job);
        if (
          applied.changes.length !== ordered.length ||
          applied.changes.some((change, index) => {
            const selection = ordered[index]!;
            return (
              change.proposal !== selection.proposal ||
              (change.before ? change.featureId : null) !== (selection.featureId ?? null)
            );
          })
        ) {
          throw productIdempotencyKeyConflict('이미 다른 선택으로 반영한 조사입니다. 다시 조사해 주세요.');
        }
        return applied;
      }
      if (job.refreshContentRevision !== product.contentRevision) throw productFeatureResearchChanged();

      const existing = await tx
        .select()
        .from(productFeatures)
        .where(and(eq(productFeatures.productId, product.id), activeProductFeature));
      const byId = new Map(existing.map(feature => [feature.id, feature]));
      const prepared = ordered.map(({ proposal, featureId }) => {
        const feature = Number.isInteger(proposal) && proposal >= 0 ? draft.features[proposal] : undefined;
        if (!feature) throw productInvalidArgs('조사 결과에 있는 기능을 선택해 주세요.');
        const text = inspectReviewedResearchFeature({ name: feature.name, summary: feature.summary, emoji: '✨' });
        if (text.invalidName || text.missingSummary || text.summaryTooLong) {
          throw productInvalidArgs('저장할 수 없는 기능 제안입니다.');
        }
        const current = featureId == null ? undefined : byId.get(featureId);
        if (featureId != null && !current) throw productInvalidArgs('이 서비스에서 사용 중인 기능을 선택해 주세요.');
        const release = feature.availability?.stage === 'RELEASED' ? feature.availability.anchor : undefined;
        // The draft retains earlier events for review. Adoption uses the release and its current conditions.
        const anchors = release
          ? [
              release,
              ...(feature.scopeAnchors ?? []).filter(
                scope => scope.sourceId !== release.sourceId || !release.excerpt.includes(scope.excerpt)
              ),
            ]
          : feature.anchors;
        return { proposal, current, text: text.feature, anchors };
      });

      const finish = await beginProductContentWrite(tx, product.id);
      const changes: ProductFeatureResearchChange[] = [];
      for (const { proposal, current, text, anchors } of prepared) {
        const after = { name: text.name, summary: text.summary };
        let featureId: string;
        if (current) {
          featureId = current.id;
          if (current.name !== after.name || current.summary !== after.summary) {
            await tx
              .update(productFeatures)
              .set({ ...after, revision: current.revision + 1 })
              .where(eq(productFeatures.id, featureId));
          }
        } else {
          const [inserted] = await tx
            .insert(productFeatures)
            .values({ ...after, productId, emoji: text.emoji })
            .returning({ id: productFeatures.id });
          if (!inserted) throw new Error('Could not create researched feature');
          featureId = inserted.id;
        }
        changes.push({
          proposal,
          featureId,
          before: current ? { name: current.name, summary: current.summary } : null,
          after,
          anchors,
        });
      }

      const appliedRevision = product.contentRevision + BigInt(1);
      const appliedAt = new Date();
      const [saved] = await tx
        .update(productResearchJobs)
        .set({ refreshAppliedRevision: appliedRevision, refreshChanges: changes, appliedAt, updatedAt: appliedAt })
        .where(eq(productResearchJobs.id, job.id))
        .returning();
      if (!saved) throw new Error('Could not record feature research application');
      const checkpoint = await finish();
      if (checkpoint?.contentRevision !== appliedRevision) {
        throw productInvalidArgs('반영할 기능 이름, 요약 또는 근거가 바뀌지 않았습니다.');
      }
      return application(saved);
    });
  }
}
