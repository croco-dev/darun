import {
  type ProductResearchDraftV1,
  type ProductResearchFeature,
  type ProductResearchJobEntity,
  type ResearchAnchor,
  type ResearchEvidenceType,
  type ResearchFeatureSourceComparison,
  type ResearchRelationToInput,
  type ResearchSource,
  type ResearchText,
} from '@darun/products-domain';
import { hasOnlyRepublishedExternalEvidence } from '@darun/products-domain/research';
import { Field, GraphQLISODateTime, ID, InputType, Int, ObjectType } from 'type-graphql';

@ObjectType('ResearchAnchorGraph')
export class ResearchAnchorGraph {
  @Field()
  sourceId: string;

  @Field()
  excerpt: string;

  @Field(() => String, { nullable: true })
  productScope?: ResearchAnchor['productScope'];
}

@ObjectType('ResearchTextGraph')
export class ResearchTextGraph {
  @Field()
  value: string;

  @Field(() => [ResearchAnchorGraph])
  anchors: ResearchAnchorGraph[];

  @Field()
  evidenceType: string;
}

@ObjectType('ResearchSourceGraph')
export class ResearchSourceGraph {
  @Field()
  id: string;

  @Field()
  title: string;

  @Field()
  url: string;

  @Field()
  hostname: string;

  @Field()
  snippet: string;

  @Field(() => [String])
  extraSnippets: string[];

  @Field()
  relationToInput: string;
}

@ObjectType('ResearchFeatureSourceComparisonGraph')
export class ResearchFeatureSourceComparisonGraph {
  @Field(() => String)
  kind: ResearchFeatureSourceComparison['kind'];

  @Field(() => [ResearchAnchorGraph])
  anchors: ResearchAnchorGraph[];
}

@ObjectType('ResearchFeatureAvailabilityGraph')
export class ResearchFeatureAvailabilityGraph {
  @Field()
  stage: string;

  @Field(() => ResearchAnchorGraph)
  anchor: ResearchAnchorGraph;

  @Field(() => [ResearchAnchorGraph], { nullable: true })
  historicalAnchors?: ResearchAnchorGraph[] | null;
}

@ObjectType('ResearchFeatureGraph')
export class ResearchFeatureGraph {
  @Field()
  name: string;

  @Field()
  summary: string;

  @Field()
  emoji: string;

  @Field(() => [ResearchAnchorGraph])
  anchors: ResearchAnchorGraph[];

  @Field(() => [ResearchAnchorGraph], { nullable: true })
  scopeAnchors?: ResearchAnchorGraph[] | null;

  @Field(() => [ResearchFeatureSourceComparisonGraph], { nullable: true })
  sourceComparisons?: ResearchFeatureSourceComparisonGraph[] | null;

  @Field(() => ResearchFeatureAvailabilityGraph, { nullable: true })
  availability?: ResearchFeatureAvailabilityGraph | null;

  @Field()
  evidenceType: string;
}

@ObjectType('ResearchCandidateGraph')
export class ResearchCandidateGraph {
  @Field()
  name: string;

  @Field(() => String, { nullable: true })
  website?: string | null;

  @Field(() => [ResearchAnchorGraph])
  anchors: ResearchAnchorGraph[];
}

@ObjectType('ResearchCategoryCandidateGraph')
export class ResearchCategoryCandidateGraph {
  @Field()
  categoryId: string;

  @Field()
  reason: string;
}

@ObjectType('ProductResearchDraftGraph')
export class ProductResearchDraftGraph {
  @Field(() => Int)
  version: number;

  @Field()
  originalUrl: string;

  @Field(() => ResearchTextGraph)
  name: ResearchTextGraph;

  @Field()
  suggestedSlug: string;

  @Field(() => ResearchTextGraph, { nullable: true })
  summary?: ResearchTextGraph | null;

  @Field(() => [ResearchFeatureGraph])
  features: ResearchFeatureGraph[];

  @Field(() => [ResearchFeatureGraph], { nullable: true })
  heldFeatures?: ResearchFeatureGraph[] | null;

  @Field(() => [String])
  tags: string[];

  @Field(() => [String])
  warnings: string[];

  @Field(() => [ResearchSourceGraph])
  sources: ResearchSourceGraph[];

  @Field(() => [ResearchCategoryCandidateGraph])
  categoryCandidates: ResearchCategoryCandidateGraph[];

  @Field(() => ResearchCandidateGraph, { nullable: true })
  companyCandidate?: ResearchCandidateGraph | null;

  @Field(() => [ResearchCandidateGraph])
  alternativeCandidates: ResearchCandidateGraph[];

  @Field()
  sourceSnapshotHash: string;

  @Field()
  promptVersion: string;

  @Field()
  model: string;
}

@ObjectType('ProductResearchJob')
export class ProductResearchJob {
  @Field(() => ID)
  id: string;

  @Field()
  requestKey: string;

  @Field()
  officialUrl: string;

  @Field()
  status: string;

  @Field(() => String, { nullable: true })
  dispatchStatus?: string;

  @Field(() => GraphQLISODateTime, { nullable: true })
  runNotBefore?: Date;

  @Field(() => GraphQLISODateTime, { nullable: true })
  nextDispatchAt?: Date;

  @Field(() => String, { nullable: true })
  retryOfJobId?: string | null;

  @Field(() => String, { nullable: true })
  stage?: string | null;

  @Field(() => String, { nullable: true })
  errorCode?: string | null;

  @Field(() => String, { nullable: true })
  errorMessage?: string | null;

  @Field(() => Boolean)
  canReuseSearch: boolean;

  @Field(() => ProductResearchDraftGraph, { nullable: true })
  result?: ProductResearchDraftGraph | null;

  @Field(() => String, { nullable: true })
  materializedProductId?: string | null;

  @Field(() => GraphQLISODateTime)
  createdAt: Date;

  @Field(() => GraphQLISODateTime)
  updatedAt: Date;
}

@ObjectType('AdminProductResearchJobSummary')
export class AdminProductResearchJobSummary {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  officialUrl: string;

  @Field(() => String)
  status: string;

  @Field(() => GraphQLISODateTime)
  createdAt: Date;
}

@ObjectType('AdminProductResearchJobPage')
export class AdminProductResearchJobPage {
  @Field(() => [AdminProductResearchJobSummary])
  jobs: AdminProductResearchJobSummary[];

  @Field(() => String, { nullable: true })
  nextCursor: string | null;
}

@InputType('RequestProductResearchInput')
export class RequestProductResearchInput {
  @Field()
  requestId: string;

  @Field()
  officialUrl: string;
}

@InputType('RequestProductFeatureResearchInput')
export class RequestProductFeatureResearchInput extends RequestProductResearchInput {
  @Field(() => ID)
  productId: string;
}

@ObjectType('ProductResearchSupplement')
export class ProductResearchSupplementGraph {
  @Field(() => ID)
  id: string;

  @Field(() => ID)
  parentJobId: string;

  @Field()
  question: string;

  @Field()
  status: string;

  @Field()
  accepted: boolean;

  @Field(() => String, { nullable: true })
  answer: string | null;

  @Field(() => String, { nullable: true })
  unresolvedReason: string | null;

  @Field(() => String, { nullable: true })
  errorMessage: string | null;

  @Field(() => [ResearchSourceGraph])
  sources: ResearchSourceGraph[];

  @Field(() => [ResearchAnchorGraph])
  anchors: ResearchAnchorGraph[];
}

@InputType('RequestProductResearchSupplementInput')
export class RequestProductResearchSupplementInput {
  @Field(() => ID)
  parentJobId: string;

  @Field()
  question: string;

  @Field()
  requestId: string;
}

@ObjectType('ProductResearchSupplementWorkspace')
export class ProductResearchSupplementWorkspace {
  @Field(() => ID)
  parentJobId: string;

  @Field(() => [ProductResearchSupplementGraph])
  jobs: ProductResearchSupplementGraph[];
}

export function toProductResearchSupplementGraph(job: ProductResearchJobEntity): ProductResearchSupplementGraph {
  const supplement = job.supplement;
  if (!supplement) throw new Error('Missing product research supplement');
  return {
    id: job.id,
    parentJobId: supplement.parentJobId,
    question: supplement.question,
    status: job.status,
    accepted: supplement.accepted,
    answer: supplement.result?.answer ?? null,
    unresolvedReason: supplement.result?.unresolvedReason ?? null,
    errorMessage: job.errorMessage,
    sources: supplement.result?.sources ?? [],
    anchors: supplement.result?.anchors ?? [],
  };
}

@InputType('RetryProductResearchInput')
export class RetryProductResearchInput {
  @Field({ nullable: true })
  requestId?: string;
}

@InputType('ReviewedResearchFeatureInput')
export class ReviewedResearchFeatureInput {
  @Field()
  name: string;

  @Field()
  summary: string;

  @Field({ nullable: true })
  emoji?: string;
}

@InputType('MaterializeResearchedProductInput')
export class MaterializeResearchedProductInput {
  @Field()
  researchJobId: string;

  @Field(() => [ID], { nullable: true })
  supplementIds?: string[] | null;

  @Field()
  name: string;

  @Field()
  slug: string;

  @Field()
  summary: string;

  @Field()
  logoUrl: string;

  @Field()
  officialUrl: string;

  @Field(() => Boolean)
  officialUrlConfirmed: boolean;

  @Field(() => Boolean, { nullable: true })
  featureConditionsReviewed?: boolean | null;

  @Field(() => Boolean, { nullable: true })
  featureComparisonsReviewed?: boolean | null;

  @Field(() => [String])
  categoryIds: string[];

  @Field(() => [ReviewedResearchFeatureInput])
  features: ReviewedResearchFeatureInput[];

  @Field(() => [String])
  tags: string[];
}

function toAnchorGraph(anchor: ResearchAnchor): ResearchAnchorGraph {
  return { sourceId: anchor.sourceId, excerpt: anchor.excerpt, productScope: anchor.productScope };
}

function readEvidenceType(
  evidenceType: ResearchEvidenceType,
  anchors: ResearchAnchor[],
  sources: ReadonlyMap<string, ResearchSource>
): ResearchEvidenceType {
  // Older drafts classified matching excerpts by hostname alone.
  return evidenceType === 'MULTIPLE_EXTERNAL' &&
    hasOnlyRepublishedExternalEvidence(
      anchors.filter(anchor => anchor.productScope !== 'UNCONFIRMED'),
      sources
    )
    ? 'SINGLE_EXTERNAL'
    : evidenceType;
}

function toTextGraph(text: ResearchText, sources: ReadonlyMap<string, ResearchSource>): ResearchTextGraph {
  return {
    value: text.value,
    anchors: text.anchors.map(toAnchorGraph),
    evidenceType: readEvidenceType(text.evidenceType, text.anchors, sources),
  };
}

function toSourceGraph(source: ResearchSource): ResearchSourceGraph {
  return {
    id: source.id,
    title: source.title,
    url: source.url,
    hostname: source.hostname,
    snippet: source.snippet,
    extraSnippets: source.extraSnippets,
    relationToInput: source.relationToInput as ResearchRelationToInput as string,
  };
}

function toCandidateGraph(
  candidate: {
    name: string;
    website?: string;
    anchors: ResearchAnchor[];
  } | null
): ResearchCandidateGraph | null {
  if (!candidate) {
    return null;
  }
  return {
    name: candidate.name,
    website: candidate.website ?? null,
    anchors: candidate.anchors.map(toAnchorGraph),
  };
}

function toResearchFeatureGraph(
  feature: ProductResearchFeature,
  sources: ReadonlyMap<string, ResearchSource>
): ResearchFeatureGraph {
  return {
    name: feature.name,
    summary: feature.summary,
    emoji: feature.emoji,
    anchors: feature.anchors.map(toAnchorGraph),
    scopeAnchors: feature.scopeAnchors?.map(toAnchorGraph) ?? null,
    sourceComparisons:
      feature.sourceComparisons?.map(({ kind, anchors }) => ({
        kind,
        anchors: anchors.map(toAnchorGraph),
      })) ?? null,
    availability: feature.availability
      ? {
          stage: feature.availability.stage,
          anchor: toAnchorGraph(feature.availability.anchor),
          historicalAnchors: feature.availability.historicalAnchors?.map(toAnchorGraph) ?? null,
        }
      : null,
    evidenceType: readEvidenceType(feature.evidenceType, feature.anchors, sources),
  };
}

export function toProductResearchJobGraph(job: ProductResearchJobEntity): ProductResearchJob {
  let result: ProductResearchDraftGraph | null = null;
  const draft: ProductResearchDraftV1 | null = job.result;
  if (draft) {
    const sources = new Map(draft.sources.map(source => [source.id, source]));
    result = {
      version: draft.version,
      originalUrl: draft.originalUrl,
      name: toTextGraph(draft.identity.name, sources),
      suggestedSlug: draft.identity.suggestedSlug,
      summary: draft.summary ? toTextGraph(draft.summary, sources) : null,
      features: draft.features.map(feature => toResearchFeatureGraph(feature, sources)),
      heldFeatures: draft.heldFeatures?.map(feature => toResearchFeatureGraph(feature, sources)) ?? null,
      tags: draft.tags,
      warnings: draft.warnings,
      sources: draft.sources.map(toSourceGraph),
      categoryCandidates: draft.categoryCandidates.map(candidate => ({
        categoryId: candidate.categoryId,
        reason: candidate.reason,
      })),
      companyCandidate: toCandidateGraph(draft.companyCandidate),
      alternativeCandidates: (draft.alternativeCandidates ?? []).map(candidate => ({
        name: candidate.name,
        website: candidate.website ?? null,
        anchors: candidate.anchors.map(toAnchorGraph),
      })),
      sourceSnapshotHash: draft.sourceSnapshotHash,
      promptVersion: draft.promptVersion,
      model: draft.model,
    };
  }
  return {
    id: job.id,
    requestKey: job.requestKey,
    officialUrl: job.officialUrl,
    status: job.status,
    dispatchStatus: job.dispatchStatus,
    runNotBefore: job.runNotBefore,
    nextDispatchAt: job.nextDispatchAt,
    retryOfJobId: job.retryOfJobId,
    stage: job.stage,
    errorCode: job.errorCode,
    errorMessage: job.errorMessage,
    canReuseSearch: job.status === 'failed' && Boolean(job.searchSnapshot) && !job.refreshProductId && !job.supplement,
    result,
    materializedProductId: job.materializedProductId,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}
