import { GetProductFeature, GetProductFeatureScreenshots } from '@darun/products-domain';
import { AuthRole, hasAnyAuthRole, type GraphQLContext } from '@darun/utils-apollo-server';
import { Arg, Ctx, FieldResolver, ID, Query, Resolver, Root } from 'type-graphql';
import { Service } from 'typedi';
import { Feature } from './graphs/Feature';
import { FeatureScreenshot } from './graphs/FeatureScreenshot';

function canReadPausedFeature(context: GraphQLContext): Promise<boolean> {
  // Role lookup is optional for a public read. A failed lookup must never grant access to paused data.
  return hasAnyAuthRole(context, [AuthRole.Admin]).catch(() => false);
}

@Resolver(() => Feature)
@Service()
export class FeatureQueryResolver {
  constructor(
    private readonly getProductFeatureScreenshots: GetProductFeatureScreenshots,
    private readonly getProductFeature: GetProductFeature
  ) {}

  @FieldResolver(() => [FeatureScreenshot])
  public async screenshots(@Root() feature: Feature, @Ctx() context: GraphQLContext | undefined) {
    const featureId = feature.id;
    const screenshots = await this.getProductFeatureScreenshots.execute({ featureId });
    if (screenshots.length || !context?.authToken) return screenshots;

    // An active feature with no images remains public without a role lookup.
    const visible = await this.getProductFeature.execute({ id: featureId, excludePaused: true });
    if (visible || !(await canReadPausedFeature(context))) return screenshots;
    return this.getProductFeatureScreenshots.execute({ featureId, includePaused: true });
  }

  @Query(() => Feature, { nullable: true })
  public async feature(@Arg('id', () => ID) id: string, @Ctx() context: GraphQLContext | undefined) {
    const visible = await this.getProductFeature.execute({ id, excludePaused: true });
    if (visible || !context?.authToken || !(await canReadPausedFeature(context))) return visible;
    return this.getProductFeature.execute({ id });
  }
}
