import { PostgresqlCompanionProducts } from '@darun/products-datasource';
import { COMPANION_PRODUCT_TEXT_LIMITS } from '@darun/products-domain/companion-text';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Field, ID, InputType, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';

@ObjectType('CompanionProduct')
class CompanionProduct {
  @Field(() => ID) productId: string;
  @Field(() => String) name: string;
  @Field(() => String) slug: string;
  @Field(() => String) context: string;
  @Field(() => String, { nullable: true }) integrationDetails: string | null;
  @Field(() => Boolean) isPublished: boolean;
}

@ObjectType('AdminCompanionProductList')
class AdminCompanionProductList {
  @Field(() => ID) productId: string;
  @Field(() => [CompanionProduct]) items: CompanionProduct[];
}

@InputType('AddCompanionProductInput')
class AddCompanionProductInput {
  @Field(() => ID) productId: string;
  @Field(() => ID) companionProductId: string;
  @Field(() => String) context: string;
  @Field(() => String, { nullable: true }) integrationDetails?: string | null;
}

function badInput(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function validateId(id: string) {
  if (!id || id.length > 26 || id.trim() !== id || id.includes('\0')) badInput('Invalid product ID');
}

function validateSlug(slug: string) {
  if (!slug || slug.length > 100 || slug.trim() !== slug || slug.includes('\0')) badInput('Invalid product slug');
}

@Resolver()
@Service()
export class CompanionProductsResolver {
  constructor(private readonly companions: PostgresqlCompanionProducts) {}

  @Authorized([AuthRole.Admin])
  @Query(() => AdminCompanionProductList, { name: 'adminCompanionProducts', nullable: true })
  admin(@Arg('slug') slug: string) {
    validateSlug(slug);
    return this.companions.adminBySlug(slug);
  }

  @Query(() => [CompanionProduct], { name: 'companionProducts' })
  publicList(@Arg('slug') slug: string) {
    validateSlug(slug);
    return this.companions.publicBySlug(slug);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean, { name: 'addCompanionProduct' })
  async add(@Arg('input') input: AddCompanionProductInput) {
    validateId(input.productId);
    validateId(input.companionProductId);
    if (input.productId === input.companionProductId) badInput('A product cannot be its own companion');
    const context = input.context.trim();
    if (!context || context.length > COMPANION_PRODUCT_TEXT_LIMITS.context || /[\r\n\0]/.test(context))
      badInput('Invalid context');
    const integrationDetails = input.integrationDetails?.trim() || null;
    if (
      integrationDetails &&
      (integrationDetails.length > COMPANION_PRODUCT_TEXT_LIMITS.integrationDetails ||
        integrationDetails.includes('\0'))
    ) {
      badInput('Invalid integration details');
    }
    const { productId, companionProductId } = input;
    try {
      const added = await this.companions.add({ productId, companionProductId, context, integrationDetails });
      if (!added) throw new GraphQLError('Companion product already exists', { extensions: { code: 'CONFLICT' } });
      return true;
    } catch (error) {
      const cause = error instanceof Error && 'cause' in error ? error.cause : error;
      if (typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === '23503')
        badInput('Product not found');
      throw error;
    }
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean, { name: 'removeCompanionProduct' })
  remove(
    @Arg('productId', () => ID) productId: string,
    @Arg('companionProductId', () => ID) companionProductId: string
  ) {
    validateId(productId);
    validateId(companionProductId);
    return this.companions.remove(productId, companionProductId);
  }
}
