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
  Int,
  Mutation,
  ObjectType,
  Query,
  Resolver,
} from 'type-graphql';
import { Service } from 'typedi';
import type { GraphQLContext } from '../../functions/context';
import { CompanyCorrectionError, CorrectCompany } from '../usecases/CorrectCompany';

@ObjectType('AdminCompanyLinkedProduct')
class LinkedProduct {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  name: string;

  @Field(() => GraphQLISODateTime, { nullable: true })
  publishedAt: Date | null;

  @Field(() => Boolean, { nullable: true })
  visibilityPaused: boolean | null;
}

@ObjectType('AdminCompanyCorrectionValues')
class CorrectionValues {
  @Field(() => String)
  name: string;

  @Field(() => String)
  type: string;

  @Field(() => String)
  address: string;

  @Field(() => String, { nullable: true })
  startAt: string | null;
}

@ObjectType('AdminCompanyCorrection')
class Correction {
  @Field(() => Int)
  version: number;

  @Field(() => CorrectionValues)
  previous: CorrectionValues;

  @Field(() => CorrectionValues)
  current: CorrectionValues;

  @Field(() => ID)
  actorId: string;

  @Field(() => String, { nullable: true })
  memo: string | null;

  @Field(() => String, { nullable: true })
  referenceUrl: string | null;

  @Field(() => GraphQLISODateTime)
  correctedAt: Date;
}

@ObjectType('AdminCompanyDetail')
class CompanyDetail {
  @Field(() => Company)
  company: Company;

  @Field(() => Int)
  version: number;

  @Field(() => String)
  linkedProductRevision: string;

  @Field(() => [LinkedProduct])
  linkedProducts: LinkedProduct[];

  @Field(() => [Correction])
  corrections: Correction[];
}

@ObjectType('AdminCompanyCorrectionPage')
class CorrectionPage {
  @Field(() => [Correction])
  corrections: Correction[];

  @Field(() => Boolean)
  hasMore: boolean;
}

@ObjectType('AdminCompanyCorrectionPayload')
class CorrectionPayload {
  @Field(() => Company)
  company: Company;

  @Field(() => Int)
  version: number;

  @Field(() => Correction)
  correction: Correction;
}

@InputType('CorrectAdminCompanyInput')
class CorrectionInput {
  @Field(() => ID)
  id: string;

  @Field(() => Int)
  expectedVersion: number;

  @Field(() => String)
  expectedLinkedProductRevision: string;

  @Field(() => Boolean, { nullable: true })
  confirmedLinkedProductVisibility?: boolean | null;

  @Field(() => String)
  name: string;

  @Field(() => String)
  type: string;

  @Field(() => String)
  address: string;

  @Field(() => GraphQLISODateTime, { nullable: true })
  startAt?: Date | null;

  @Field(() => String, { nullable: true })
  memo?: string | null;

  @Field(() => String, { nullable: true })
  referenceUrl?: string | null;
}

function rethrow(error: unknown): never {
  if (error instanceof CompanyCorrectionError) {
    throw new GraphQLError(error.message, { extensions: { code: error.code } });
  }
  throw error;
}

@Resolver()
@Service()
export class AdminCompanyCorrectionsResolver {
  constructor(private readonly correctCompanyUseCase: CorrectCompany) {}

  @Authorized([AuthRole.Admin])
  @Query(() => CompanyDetail, { name: 'adminCompanyDetail', nullable: true })
  async detail(@Arg('id', () => ID) id: string): Promise<CompanyDetail | null> {
    return this.correctCompanyUseCase.getDetail(id).catch(rethrow);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => CorrectionPage, { name: 'adminCompanyOlderCorrections' })
  async olderCorrections(
    @Arg('id', () => ID) id: string,
    @Arg('beforeVersion', () => Int) beforeVersion: number
  ): Promise<CorrectionPage> {
    return this.correctCompanyUseCase.getOlderCorrections(id, beforeVersion).catch(rethrow);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => CorrectionPayload, { name: 'correctAdminCompany' })
  async correct(@Arg('input', () => CorrectionInput) input: CorrectionInput, @Ctx() context: GraphQLContext) {
    const actorId = await context.getUserIdOrThrow();
    return this.correctCompanyUseCase.execute(input, actorId).catch(rethrow);
  }
}
