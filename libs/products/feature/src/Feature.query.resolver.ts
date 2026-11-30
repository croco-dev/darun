import { GetProductFeature, GetProductFeatureScreenshots } from '@darun/products-domain';
import { AuthRole, type GraphQLContext } from '@darun/utils-apollo-server';
import { Arg, Ctx, FieldResolver, ID, Query, Resolver, Root } from 'type-graphql';
import { Service } from 'typedi';
import { adminFeatureRead, Feature } from './graphs/Feature';
import { FeatureScreenshot } from './graphs/FeatureScreenshot';

@Resolver(() => Feature)
@Service()
export class FeatureQueryResolver {
  constructor(
    private readonly getProductFeatureScreenshots: GetProductFeatureScreenshots,
    private readonly getProductFeature: GetProductFeature
  ) {}

  @FieldResolver(() => [FeatureScreenshot])
  public screenshots(@Root() feature: Feature) {
    return this.getProductFeatureScreenshots.execute({
      featureId: feature.id,
      includePaused: feature[adminFeatureRead],
    });
  }

  @Query(() => Feature, { nullable: true })
  public async feature(@Arg('id', () => ID) id: string, @Ctx() context: GraphQLContext) {
    const visible = await this.getProductFeature.execute({ id, excludePaused: true });
    if (visible || !context.authToken || !(await context.getRoles()).includes(AuthRole.Admin)) return visible;
    const feature = await this.getProductFeature.execute({ id });
    return feature && ({ ...feature, [adminFeatureRead]: true } satisfies Feature);
  }
}
