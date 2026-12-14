import {
  ManageScreenshotVisibleText,
  type ScreenshotVisibleText,
  type ScreenshotWritingExample,
  type VisualWritingExample,
  VisualWritingIntent,
} from '@darun/products-domain';
import { AuthRole } from '@darun/utils-apollo-server';
import {
  Arg,
  Authorized,
  Field,
  ID,
  InputType,
  Int,
  Mutation,
  ObjectType,
  Query,
  registerEnumType,
  Resolver,
} from 'type-graphql';
import { Service } from 'typedi';

registerEnumType(VisualWritingIntent, { name: 'VisualWritingIntent' });

@InputType('VisualWritingExampleInput')
class VisualWritingExampleInput implements ScreenshotWritingExample {
  @Field(() => VisualWritingIntent)
  intent: VisualWritingIntent;

  @Field(() => String)
  excerpt: string;
}

@ObjectType('ScreenshotWritingExample')
class ScreenshotWritingExampleGraph implements ScreenshotWritingExample {
  @Field(() => VisualWritingIntent)
  intent: VisualWritingIntent;

  @Field(() => String)
  excerpt: string;
}

@ObjectType('VisualWritingExample')
class VisualWritingExampleGraph implements VisualWritingExample {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  excerpt: string;

  @Field(() => String)
  productName: string;

  @Field(() => ID)
  screenshotId: string;

  @Field(() => String, { nullable: true })
  screenshotTitle: string | null;

  @Field(() => String)
  imageAlt: string;
}

@ObjectType('VisualWritingExamplePage')
class VisualWritingExamplePage {
  @Field(() => [VisualWritingExampleGraph])
  nodes: VisualWritingExampleGraph[];

  @Field(() => String, { nullable: true })
  next: string | null;
}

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

  @Field(() => [VisualWritingExampleInput], { nullable: true })
  writingExamples?: VisualWritingExampleInput[] | null;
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

  @Field(() => [ScreenshotWritingExampleGraph])
  writingExamples: ScreenshotWritingExampleGraph[];
}

@Service()
@Resolver()
export class ScreenshotVisibleTextResolver {
  constructor(private readonly screenshotText: ManageScreenshotVisibleText) {}

  @Query(() => VisualWritingExamplePage, { name: 'visualWritingExamples' })
  visualWritingExamples(
    @Arg('intent', () => VisualWritingIntent) intent: VisualWritingIntent,
    @Arg('after', () => String, { nullable: true }) after?: string | null
  ) {
    return this.screenshotText.listPublicExamples(intent, after);
  }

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
