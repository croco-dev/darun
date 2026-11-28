import { productInvalidArgs } from '@darun/products-domain';
import { getProductInfoLengthError } from '@darun/products-domain/info';
import { parseProductCandidateUrl } from '@darun/products-domain/link';
import { AuthRole } from '@darun/utils-apollo-server';
import { Arg, Authorized, Field, ID, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import { PostgresqlExistingProductCandidates } from '../../adapters/PostgresqlExistingProductCandidates';

@ObjectType('ExistingProductCandidateLink')
class ExistingProductCandidateLink {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  title: string;

  @Field(() => String)
  url: string;
}

@ObjectType('ExistingProductCandidate')
class ExistingProductCandidate {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  name: string;

  @Field(() => Boolean)
  published: boolean;

  @Field(() => String, { nullable: true })
  companyName: string | null;

  @Field(() => Boolean)
  matchesName: boolean;

  @Field(() => Boolean)
  matchesUrl: boolean;

  @Field(() => [ExistingProductCandidateLink])
  links: ExistingProductCandidateLink[];
}

@ObjectType('ExistingProductCandidateResults')
class ExistingProductCandidateResults {
  @Field(() => [ExistingProductCandidate])
  items: ExistingProductCandidate[];

  @Field(() => Boolean)
  hasMore: boolean;
}

@Resolver()
@Service()
export class ExistingProductCandidatesResolver {
  constructor(private readonly candidates: PostgresqlExistingProductCandidates) {}

  @Authorized([AuthRole.Admin])
  @Query(() => ExistingProductCandidateResults, { name: 'existingProductCandidates' })
  async find(
    @Arg('name', () => String, { nullable: true }) name: string | null | undefined,
    @Arg('officialUrl', () => String, { nullable: true }) officialUrl: string | null | undefined
  ): Promise<ExistingProductCandidateResults> {
    const trimmedName = name?.trim() || null;
    const nameError = getProductInfoLengthError('name', trimmedName ?? undefined);
    if (nameError) throw productInvalidArgs(nameError);

    const lookupUrl = officialUrl?.trim() ? parseProductCandidateUrl(officialUrl) : null;
    if (officialUrl?.trim() && !lookupUrl) throw productInvalidArgs('유효한 공식 사이트 URL을 입력해주세요.');
    if (!trimmedName && !lookupUrl) return { items: [], hasMore: false };

    return this.candidates.find(trimmedName, lookupUrl);
  }
}
