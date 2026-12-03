import { ReplaceProductScreenshotImage } from '@darun/products-domain';
import { AuthRole, type GraphQLContext } from '@darun/utils-apollo-server';
import { Arg, Authorized, Ctx, Field, ID, InputType, Int, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import { Screenshot, withAdminScreenshotScope } from './graphs/Screenshot';

@InputType('ReplaceProductScreenshotImageInput')
export class ReplaceProductScreenshotImageInput {
  @Field(() => ID)
  id: string;

  @Field(() => ID)
  productId: string;

  @Field(() => Int)
  expectedImageRevision: number;

  @Field(() => String)
  imageUrl: string;

  @Field(() => String)
  imageAlt: string;
}

@ObjectType('ScreenshotImageReplacementFlowStep')
class ScreenshotImageReplacementFlowStep {
  @Field(() => ID)
  flowId: string;

  @Field(() => String)
  title: string;

  @Field(() => Int)
  position: number;

  @Field(() => String)
  caption: string;
}

@ObjectType('ScreenshotImageReplacementRecord')
class ScreenshotImageReplacementRecord {
  @Field(() => Int)
  imageRevision: number;

  @Field(() => String)
  previousImageUrl: string;

  @Field(() => String)
  imageUrl: string;

  @Field(() => ID)
  actorId: string;

  @Field(() => Date)
  replacedAt: Date;
}

@ObjectType('ScreenshotImageReplacementReview')
class ScreenshotImageReplacementReview {
  @Field(() => Screenshot)
  screenshot: Screenshot;

  @Field(() => Int)
  imageRevision: number;

  @Field(() => [ScreenshotImageReplacementFlowStep])
  flowSteps: ScreenshotImageReplacementFlowStep[];

  @Field(() => [ScreenshotImageReplacementRecord])
  history: ScreenshotImageReplacementRecord[];
}

@Resolver()
@Service()
export class ProductScreenshotImageReplacementResolver {
  constructor(private readonly replaceImage: ReplaceProductScreenshotImage) {}

  @Authorized([AuthRole.Admin])
  @Query(() => ScreenshotImageReplacementReview, { name: 'screenshotImageReplacementReview' })
  async screenshotImageReplacementReview(
    @Arg('productId', () => ID) productId: string,
    @Arg('id', () => ID) id: string
  ) {
    const review = await this.replaceImage.review(productId, id);
    return {
      ...review,
      screenshot: withAdminScreenshotScope(review.screenshot),
      imageRevision: review.screenshot.imageRevision,
    };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Screenshot, { name: 'replaceProductScreenshotImage' })
  async replaceProductScreenshotImage(
    @Arg('input', () => ReplaceProductScreenshotImageInput) input: ReplaceProductScreenshotImageInput,
    @Ctx() context: GraphQLContext
  ) {
    const { id, productId, expectedImageRevision, imageUrl, imageAlt } = input;
    const actorId = await context.getUserIdOrThrow();
    const screenshot = await this.replaceImage.execute({
      id,
      productId,
      expectedImageRevision,
      imageUrl,
      imageAlt,
      actorId,
    });
    return withAdminScreenshotScope(screenshot);
  }
}
