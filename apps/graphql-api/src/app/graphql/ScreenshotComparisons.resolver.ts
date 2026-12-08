import { PostgresqlScreenshotComparisons, ScreenshotComparisonError } from '@darun/products-datasource';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Field, ID, InputType, Int, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';

@ObjectType('ScreenshotComparisonSummary')
class ComparisonSummary {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  title: string;

  @Field(() => String)
  purpose: string;
}

@ObjectType('ScreenshotComparisonItem')
class ComparisonItem {
  @Field(() => ID)
  screenshotId: string;

  @Field(() => String)
  label: string;

  @Field(() => String)
  imageUrl: string;

  @Field(() => String)
  imageAlt: string;
}

@ObjectType('ScreenshotComparison')
class Comparison extends ComparisonSummary {
  @Field(() => [ComparisonItem])
  items: ComparisonItem[];
}

@ObjectType('ScreenshotComparisonPage')
class ComparisonPage {
  @Field(() => [Comparison])
  nodes: Comparison[];

  @Field(() => ID, { nullable: true })
  next: string | null;
}

@ObjectType('AdminScreenshotComparisonSource')
class AdminSource {
  @Field(() => ID)
  id: string;

  @Field(() => String, { nullable: true })
  title: string | null;

  @Field(() => Int)
  imageRevision: number;

  @Field(() => String)
  imageUrl: string;

  @Field(() => String)
  imageAlt: string;
}

@ObjectType('AdminScreenshotComparisonItem')
class AdminItem {
  @Field(() => ID)
  screenshotId: string;

  @Field(() => Int)
  imageRevision: number;

  @Field(() => String)
  label: string;
}

@ObjectType('AdminScreenshotComparison')
class AdminComparison extends ComparisonSummary {
  @Field(() => Int)
  revision: number;

  @Field(() => [AdminItem])
  items: AdminItem[];
}

@ObjectType('AdminScreenshotComparisonEditor')
class AdminComparisonEditor {
  @Field(() => [AdminComparison])
  groups: AdminComparison[];

  @Field(() => [AdminSource])
  screenshots: AdminSource[];
}

@InputType('ScreenshotComparisonItemInput')
class ItemInput {
  @Field(() => ID)
  screenshotId: string;

  @Field(() => Int)
  imageRevision: number;

  @Field(() => String)
  label: string;
}

@InputType('ScreenshotComparisonDraftInput')
class DraftInput {
  @Field(() => ID)
  id: string;

  @Field(() => ID)
  productId: string;

  @Field(() => String)
  title: string;

  @Field(() => String)
  purpose: string;

  @Field(() => Int)
  expectedRevision: number;

  @Field(() => [ItemInput])
  items: ItemInput[];
}

async function displayInputErrors<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    if (error instanceof ScreenshotComparisonError)
      throw new GraphQLError(error.message, { extensions: { code: error.code } });
    throw error;
  }
}

@Resolver()
@Service()
export class ScreenshotComparisonsResolver {
  constructor(private readonly comparisons: PostgresqlScreenshotComparisons) {}

  @Query(() => [Comparison], { name: 'visualScreenshotComparisons' })
  publicComparisons(@Arg('screenshotId', () => ID) screenshotId: string): Promise<Comparison[]> {
    return this.comparisons.publicForScreenshot(screenshotId);
  }

  @Query(() => ComparisonPage, { name: 'visualScreenshotComparisonIndex' })
  publicIndex(@Arg('after', () => ID, { nullable: true }) after: string | null): Promise<ComparisonPage> {
    return displayInputErrors(this.comparisons.listPublic(after ?? null));
  }

  @Query(() => Comparison, { name: 'visualScreenshotComparison', nullable: true })
  publicComparison(@Arg('id', () => ID) id: string): Promise<Comparison | null> {
    return this.comparisons.publicById(id);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => AdminComparisonEditor, { name: 'adminScreenshotComparisonEditor' })
  adminEditor(@Arg('productId', () => ID) productId: string): Promise<AdminComparisonEditor> {
    return this.comparisons.admin(productId);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => [String], { name: 'adminScreenshotComparisonReferences' })
  adminReferences(@Arg('screenshotId', () => ID) screenshotId: string): Promise<string[]> {
    return this.comparisons.references(screenshotId);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => ID, { name: 'saveScreenshotComparison' })
  save(@Arg('draft', () => DraftInput) draft: DraftInput): Promise<string> {
    return displayInputErrors(this.comparisons.save(draft));
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean, { name: 'removeScreenshotComparison' })
  remove(
    @Arg('productId', () => ID) productId: string,
    @Arg('id', () => ID) id: string,
    @Arg('expectedRevision', () => Int) expectedRevision: number
  ): Promise<boolean> {
    return displayInputErrors(this.comparisons.remove(productId, id, expectedRevision));
  }
}
