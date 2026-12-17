import { searchCandidateKey } from '@darun/products-domain/search-candidate';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Field, ID, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import { PostgresqlSearchCandidates } from '../../adapters/PostgresqlSearchCandidates';
import { searchCandidateProductIdLimit } from '../../adapters/SearchCandidatesSchema';

@ObjectType('AdminSearchCandidate')
class AdminSearchCandidate {
  @Field(() => String)
  term: string;

  @Field(() => [String])
  phrases: string[];

  @Field(() => ID, { nullable: true })
  productId: string | null;

  @Field(() => String, { nullable: true })
  productName: string | null;
}

const controlCharacters = /\p{Cc}/u;

function badInput(message: string) {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function normalizeProductId(value: string) {
  if (!value || value.length > searchCandidateProductIdLimit || controlCharacters.test(value)) {
    throw badInput('상품 식별자를 확인해 주세요.');
  }
  return value;
}

@Resolver()
@Service()
export class AdminSearchCandidatesResolver {
  constructor(private readonly candidates: PostgresqlSearchCandidates) {}

  @Authorized([AuthRole.Admin])
  @Query(() => [AdminSearchCandidate], { name: 'adminSearchCandidates' })
  list(): Promise<AdminSearchCandidate[]> {
    return this.candidates.list();
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => AdminSearchCandidate, { name: 'saveSearchCandidate' })
  async save(
    @Arg('term', () => String) term: string,
    @Arg('productId', () => ID, { nullable: true }) productId?: string | null,
    @Arg('phrases', () => [String], { nullable: true }) phrases?: string[] | null
  ): Promise<AdminSearchCandidate> {
    const key = searchCandidateKey(term);
    if (!key) throw badInput('검색어는 제어 문자 없이 1~200자로 입력해 주세요.');
    const originals = phrases ?? [term];
    if (
      !originals.length ||
      originals.length > 10000 ||
      originals.some(text => text.length > 800 || searchCandidateKey(text) !== key)
    ) {
      throw badInput('같은 검색어의 표기만 함께 저장할 수 있습니다.');
    }
    const saved = await this.candidates
      .save(key, productId == null ? null : normalizeProductId(productId), Array.from(new Set(originals)))
      .catch(() => {
        // DB 예외에는 요청 원문과 다른 정규화 키와 배열 매개변수도 포함된다.
        throw new Error('검색 후보를 저장하지 못했습니다.');
      });
    if (!saved) throw badInput('공개 상품만 검색어 보강 후보로 연결할 수 있습니다. 상품과 공개 상태를 확인해 주세요.');
    return saved;
  }
}
