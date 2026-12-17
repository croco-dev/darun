import { productInvalidArgs } from '@darun/products-domain';
import { getProductInfoLengthError } from '@darun/products-domain/info';
import { parseProductCandidateUrl } from '@darun/products-domain/link';
import { AuthRole, type GraphQLContext } from '@darun/utils-apollo-server';
import { Arg, Authorized, Ctx, Field, ID, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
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

@ObjectType('OfficialUrlMatch')
class OfficialUrlMatch {
  @Field(() => String) name: string;
  @Field(() => String) slug: string;
  @Field(() => Boolean) exact: boolean;
}

@ObjectType('OfficialUrlResult')
class OfficialUrlResult {
  @Field(() => [OfficialUrlMatch]) matches: OfficialUrlMatch[];
  @Field(() => Boolean) canSuggest: boolean;
}

@ObjectType('AdminOfficialUrlSuggestion')
class AdminOfficialUrlSuggestion {
  @Field(() => ID) id: string;
  @Field(() => String) url: string;
}

const lookupCounts = new WeakMap<object, number>();

function lookupUrl(value: string, context: GraphQLContext) {
  const scope = context.requestScope ?? context;
  const count = lookupCounts.get(scope) ?? 0;
  if (count >= 4) throw productInvalidArgs('한 요청에서 공식 주소를 4개까지 확인할 수 있습니다.');
  lookupCounts.set(scope, count + 1);
  const parsed = parseProductCandidateUrl(value);
  if (!parsed || /\p{Cc}/u.test(parsed)) throw productInvalidArgs('공식 사이트 주소를 확인해 주세요.');
  const { hostname } = new URL(parsed);
  const labels = hostname.split('.');
  if (
    hostname.length > 253 ||
    labels.length < 2 ||
    isIP(hostname) ||
    labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  ) {
    throw productInvalidArgs('공개 도메인 주소를 입력해 주세요.');
  }
  return parsed;
}

@Resolver()
@Service()
export class ExistingProductCandidatesResolver {
  constructor(private readonly candidates: PostgresqlExistingProductCandidates) {}

  @Query(() => OfficialUrlResult)
  productsByOfficialUrl(@Arg('url', () => String) url: string, @Ctx() context: GraphQLContext) {
    return this.candidates.lookupOfficialUrl(lookupUrl(url, context));
  }

  @Mutation(() => OfficialUrlResult)
  suggestOfficialUrl(
    @Arg('url', () => String) url: string,
    @Ctx() context: GraphQLContext & { questionViewer?: string }
  ) {
    const sender = context.questionViewer ?? context.clientIp;
    const salt = process.env.VOTE_IP_SALT;
    if (!sender || !salt) throw new Error('제보 요청을 확인할 수 없습니다.');
    const senderHash = createHmac('sha256', salt).update(`official-url:${sender}`).digest('hex');
    return this.candidates.lookupOfficialUrl(lookupUrl(url, context), senderHash);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => [AdminOfficialUrlSuggestion])
  adminOfficialUrlSuggestions() {
    return this.candidates.pendingSuggestions();
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean)
  finishOfficialUrlSuggestion(@Arg('id', () => ID) id: string) {
    if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)) throw productInvalidArgs('제보 번호를 확인해 주세요.');
    return this.candidates.finishSuggestion(id);
  }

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
