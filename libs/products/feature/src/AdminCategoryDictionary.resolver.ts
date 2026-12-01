import { ManageCategoryDictionary } from '@darun/products-domain';
import { AuthRole } from '@darun/utils-apollo-server';
import { Arg, Authorized, Field, ID, InputType, Int, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import { Category } from './graphs/Category';

@ObjectType('AdminCategoryDictionaryEntry')
class AdminCategoryDictionaryEntry extends Category {
  @Field(() => Int)
  version: number;

  @Field(() => Int)
  productCount: number;
}

@InputType('AdminCreateCategoryInput')
class AdminCreateCategoryInput {
  @Field(() => String)
  slug: string;

  @Field(() => String)
  labelKo: string;

  @Field(() => String)
  labelEn: string;
}

@InputType('AdminRenameCategoryInput')
class AdminRenameCategoryInput {
  @Field(() => ID)
  id: string;

  @Field(() => Int)
  expectedVersion: number;

  @Field(() => String)
  labelKo: string;

  @Field(() => String)
  labelEn: string;
}

@Resolver()
@Service()
export class AdminCategoryDictionaryResolver {
  constructor(private readonly dictionary: ManageCategoryDictionary) {}

  @Authorized([AuthRole.Admin])
  @Query(() => [AdminCategoryDictionaryEntry])
  async adminCategoryDictionary(): Promise<AdminCategoryDictionaryEntry[]> {
    const rows = await this.dictionary.list();
    return rows.map(({ category, productCount }) => ({ ...category, productCount }));
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Category)
  adminCreateCategory(
    @Arg('input', () => AdminCreateCategoryInput) input: AdminCreateCategoryInput
  ): Promise<Category> {
    return this.dictionary.create(input);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Category)
  adminRenameCategory(
    @Arg('input', () => AdminRenameCategoryInput) input: AdminRenameCategoryInput
  ): Promise<Category> {
    return this.dictionary.rename(input);
  }
}
