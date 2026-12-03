import { Company } from '@darun/companies-feature/server';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import {
  Arg,
  Authorized,
  Ctx,
  Field,
  GraphQLISODateTime,
  ID,
  InputType,
  Mutation,
  ObjectType,
  Query,
  Resolver,
} from 'type-graphql';
import { Service } from 'typedi';
import { CompanyMergeError, PostgresqlCompanyMerges } from '../../adapters/PostgresqlCompanyMerges';
import type { GraphQLContext } from '../../functions/context';

@ObjectType('AdminCompanyMergeProduct')
class MergeProduct {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  name: string;

  @Field(() => GraphQLISODateTime, { nullable: true })
  publishedAt: Date | null;

  @Field(() => Boolean)
  visibilityPaused: boolean;
}

@ObjectType('AdminCompanyMergeFacts')
class MergeFacts {
  @Field(() => String)
  name: string;

  @Field(() => String)
  type: string;

  @Field(() => String)
  address: string;

  @Field(() => String, { nullable: true })
  startAt: string | null;
}

@ObjectType('AdminCompanyMergeReceipt')
class CompanyMergeReceipt {
  @Field(() => ID)
  sourceId: string;

  @Field(() => ID)
  targetId: string;

  @Field(() => MergeFacts)
  sourceFacts: MergeFacts;

  @Field(() => [MergeProduct])
  movedProducts: MergeProduct[];

  @Field(() => ID)
  actorId: string;

  @Field(() => GraphQLISODateTime)
  mergedAt: Date;
}

@ObjectType('AdminCompanyMergePreview')
class MergePreview {
  @Field(() => Company)
  source: Company;

  @Field(() => Company)
  target: Company;

  @Field(() => [MergeProduct])
  sourceProducts: MergeProduct[];

  @Field(() => [MergeProduct])
  targetProducts: MergeProduct[];

  @Field(() => String)
  revision: string;
}

@InputType('MergeAdminCompaniesInput')
class MergeInput {
  @Field(() => ID)
  sourceId: string;

  @Field(() => ID)
  targetId: string;

  @Field(() => ID)
  requestId: string;

  @Field(() => String)
  expectedRevision: string;
}

function rethrow(error: unknown): never {
  if (error instanceof CompanyMergeError) throw new GraphQLError(error.message, { extensions: { code: error.code } });
  throw new Error('Company merge operation failed');
}

@Resolver()
@Service()
export class AdminCompanyMergesResolver {
  constructor(private readonly merges: PostgresqlCompanyMerges) {}

  @Authorized([AuthRole.Admin])
  @Query(() => CompanyMergeReceipt, { name: 'adminCompanyMergeReceipt', nullable: true })
  async receipt(@Arg('id', () => ID) id: string): Promise<CompanyMergeReceipt | null> {
    const receipt = await this.merges.findReceipt(id).catch(rethrow);
    return receipt ? toCompanyMergeReceipt(receipt) : null;
  }

  @Authorized([AuthRole.Admin])
  @Query(() => MergePreview, { name: 'adminCompanyMergePreview' })
  preview(@Arg('sourceId', () => ID) sourceId: string, @Arg('targetId', () => ID) targetId: string) {
    return this.merges.preview(sourceId, targetId).catch(rethrow);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => CompanyMergeReceipt, { name: 'mergeAdminCompanies' })
  async merge(@Arg('input', () => MergeInput) input: MergeInput, @Ctx() context: GraphQLContext) {
    const actorId = await context.getUserIdOrThrow();
    try {
      const receipt = await this.merges.merge(input, actorId);
      return toCompanyMergeReceipt(receipt);
    } catch (error) {
      rethrow(error);
    }
  }
}

function toCompanyMergeReceipt(receipt: Awaited<ReturnType<PostgresqlCompanyMerges['merge']>>): CompanyMergeReceipt {
  return {
    ...receipt,
    movedProducts: receipt.movedProducts.map(product => ({
      ...product,
      publishedAt: product.publishedAt ? new Date(product.publishedAt) : null,
    })),
  };
}
