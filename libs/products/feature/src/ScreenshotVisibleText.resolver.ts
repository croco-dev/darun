import { ManageScreenshotVisibleText, type ScreenshotVisibleText } from '@darun/products-domain';
import { AuthRole } from '@darun/utils-apollo-server';
import { Arg, Authorized, Field, ID, InputType, Int, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';

@InputType('UpdateScreenshotVisibleTextInput')
class UpdateScreenshotVisibleTextInput {
  @Field(() => ID)
  id: string;

  @Field(() => ID)
  productId: string;

  @Field(() => Int)
  expectedImageRevision: number;

  @Field(() => Int)
  expectedTextVersion: number;

  @Field(() => String, { nullable: true })
  visibleText?: string | null;
}

@ObjectType('AdminScreenshotVisibleText')
class AdminScreenshotVisibleText implements ScreenshotVisibleText {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  imageUrl: string;

  @Field(() => String)
  imageAlt: string;

  @Field(() => Int)
  imageRevision: number;

  @Field(() => String, { nullable: true })
  visibleText: string | null;

  @Field(() => Int, { nullable: true })
  basedOnImageRevision: number | null;

  @Field(() => Int)
  textVersion: number;
}

@Service()
@Resolver()
export class ScreenshotVisibleTextResolver {
  constructor(private readonly screenshotText: ManageScreenshotVisibleText) {}

  @Authorized([AuthRole.Admin])
  @Query(() => AdminScreenshotVisibleText, { name: 'adminScreenshotVisibleText' })
  adminScreenshotVisibleText(@Arg('productId', () => ID) productId: string, @Arg('id', () => ID) id: string) {
    return this.screenshotText.read(productId, id);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => AdminScreenshotVisibleText, { name: 'updateScreenshotVisibleText' })
  updateScreenshotVisibleText(
    @Arg('input', () => UpdateScreenshotVisibleTextInput) input: UpdateScreenshotVisibleTextInput
  ) {
    return this.screenshotText.update(input);
  }
}
