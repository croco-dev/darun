import {
  type ProductFeatureScreenshotRepository,
  ProductFeatureScreenshotRepositoryToken,
  ReplaceProductFeatureScreenshotReferences,
} from '@darun/products-domain';
import { AuthRole } from '@darun/utils-apollo-server';
import { Arg, Authorized, Field, ID, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Inject, Service } from 'typedi';
import { FeatureScreenshot } from './graphs/FeatureScreenshot';
import { Screenshot, withAdminScreenshotScope } from './graphs/Screenshot';

@ObjectType('AdminFeatureScreenshotEditor')
class AdminFeatureScreenshotEditor {
  @Field(() => [Screenshot])
  availableScreenshots: Screenshot[];

  @Field(() => [ID])
  selectedScreenshotIds: string[];

  @Field(() => [FeatureScreenshot])
  legacyScreenshots: FeatureScreenshot[];
}

@Resolver()
@Service()
export class AdminFeatureScreenshotsResolver {
  constructor(
    @Inject(ProductFeatureScreenshotRepositoryToken)
    private readonly screenshots: ProductFeatureScreenshotRepository,
    private readonly replaceReferences: ReplaceProductFeatureScreenshotReferences
  ) {}

  @Authorized([AuthRole.Admin])
  @Query(() => AdminFeatureScreenshotEditor)
  async adminFeatureScreenshotEditor(
    @Arg('featureId', () => ID) featureId: string
  ): Promise<AdminFeatureScreenshotEditor> {
    const editor = await this.screenshots.getEditor(featureId);
    return { ...editor, availableScreenshots: editor.availableScreenshots.map(withAdminScreenshotScope) };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean)
  async replaceFeatureScreenshotReferences(
    @Arg('featureId', () => ID) featureId: string,
    @Arg('screenshotIds', () => [ID]) screenshotIds: string[]
  ): Promise<boolean> {
    await this.replaceReferences.execute(featureId, screenshotIds);
    return true;
  }
}
