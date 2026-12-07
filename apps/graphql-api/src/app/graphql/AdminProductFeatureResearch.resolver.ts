import { PostgresqlProductFeatureResearch } from '@darun/products-datasource';
import { productInvalidArgs } from '@darun/products-domain';
import {
  ProductResearchJob,
  ResearchAnchorGraph,
  ResearchSourceGraph,
  toProductResearchJobGraph,
} from '@darun/products-feature/server';
import { AuthRole } from '@darun/utils-apollo-server';
import {
  Arg,
  Authorized,
  Field,
  GraphQLISODateTime,
  ID,
  InputType,
  Int,
  Mutation,
  ObjectType,
  Query,
  Resolver,
} from 'type-graphql';
import { Service } from 'typedi';

@ObjectType('ProductFeatureResearchText')
class ProductFeatureResearchText {
  @Field(() => String)
  name: string;

  @Field(() => String, { nullable: true })
  summary: string | null;
}

@ObjectType('ProductFeatureResearchExistingFeature')
class ProductFeatureResearchExistingFeature extends ProductFeatureResearchText {
  @Field(() => ID)
  id: string;
}

@ObjectType('ProductFeatureResearchChange')
class ProductFeatureResearchChangeGraph {
  @Field(() => ID)
  featureId: string;

  @Field(() => ProductFeatureResearchText, { nullable: true })
  before: ProductFeatureResearchText | null;

  @Field(() => ProductFeatureResearchText)
  after: ProductFeatureResearchText;

  @Field(() => [ResearchAnchorGraph])
  anchors: ResearchAnchorGraph[];
}

@ObjectType('ProductFeatureResearchApplication')
class ProductFeatureResearchApplication {
  @Field(() => ID)
  jobId: string;

  @Field(() => String)
  officialUrl: string;

  @Field(() => String)
  revision: string;

  @Field(() => GraphQLISODateTime)
  appliedAt: Date;

  @Field(() => [ProductFeatureResearchChangeGraph])
  changes: ProductFeatureResearchChangeGraph[];

  @Field(() => [ResearchSourceGraph])
  sources: ResearchSourceGraph[];
}

@ObjectType('ProductFeatureResearchAdoptedEvidence')
class ProductFeatureResearchAdoptedEvidence {
  @Field(() => [ResearchAnchorGraph])
  anchors: ResearchAnchorGraph[];

  @Field(() => [ResearchSourceGraph])
  sources: ResearchSourceGraph[];
}

@ObjectType('ProductFeatureResearchWorkspace')
class ProductFeatureResearchWorkspace {
  @Field(() => ID)
  productId: string;

  @Field(() => String)
  revision: string;

  @Field(() => [ProductFeatureResearchExistingFeature])
  features: ProductFeatureResearchExistingFeature[];

  @Field(() => ProductResearchJob, { nullable: true })
  job: ProductResearchJob | null;

  @Field(() => Boolean)
  canApply: boolean;

  @Field(() => ProductFeatureResearchApplication, { nullable: true })
  latestApplied: ProductFeatureResearchApplication | null;
}

@InputType('ProductFeatureResearchSelectionInput')
class ProductFeatureResearchSelectionInput {
  @Field(() => Int)
  proposal: number;

  @Field(() => ID, { nullable: true })
  featureId?: string | null;
}

@InputType('ApplyProductFeatureResearchInput')
class ApplyProductFeatureResearchInput {
  @Field(() => ID)
  productId: string;

  @Field(() => ID)
  jobId: string;

  @Field(() => String)
  expectedRevision: string;

  @Field(() => [ProductFeatureResearchSelectionInput])
  selections: ProductFeatureResearchSelectionInput[];
}

@Service()
@Resolver()
export class AdminProductFeatureResearchResolver {
  constructor(private readonly research: PostgresqlProductFeatureResearch) {}

  @Authorized([AuthRole.Admin])
  @Query(() => ProductFeatureResearchWorkspace, { name: 'adminProductFeatureResearch', nullable: true })
  async workspace(
    @Arg('slug', () => String) slug: string,
    @Arg('jobId', () => ID, { nullable: true }) jobId?: string | null
  ): Promise<ProductFeatureResearchWorkspace | null> {
    if (!slug || slug.length > 100 || slug.includes('\0') || (jobId != null && !/^[\w-]{1,64}$/.test(jobId))) {
      throw productInvalidArgs('서비스와 조사 작업을 다시 확인해 주세요.');
    }
    const workspace = await this.research.read(slug, jobId);
    if (!workspace) return null;
    return {
      ...workspace,
      job: workspace.job ? toProductResearchJobGraph(workspace.job) : null,
    };
  }

  @Authorized([AuthRole.Admin])
  @Query(() => ProductFeatureResearchAdoptedEvidence, { name: 'adminProductFeatureAdoptedEvidence', nullable: true })
  adoptedEvidence(
    @Arg('slug', () => String) slug: string,
    @Arg('jobId', () => ID) jobId: string,
    @Arg('featureId', () => ID) featureId: string
  ): Promise<ProductFeatureResearchAdoptedEvidence | null> {
    if (
      !slug ||
      slug.length > 100 ||
      slug.includes('\0') ||
      !/^[\w-]{1,64}$/.test(jobId) ||
      !/^[\w-]{1,26}$/.test(featureId)
    ) {
      throw productInvalidArgs('서비스와 조사 작업을 다시 확인해 주세요.');
    }
    return this.research.readAdoptedEvidence(slug, jobId, featureId);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => ProductFeatureResearchApplication, { name: 'applyProductFeatureResearch' })
  apply(@Arg('input') input: ApplyProductFeatureResearchInput): Promise<ProductFeatureResearchApplication> {
    return this.research.apply(input);
  }
}
