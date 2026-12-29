import { TranslationService } from '@darun/translation-domain';
import type { GraphQLContext } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Ctx, Field, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import { createHmac } from 'node:crypto';
import { PostgresqlShortlists } from '../../adapters/PostgresqlShortlists';
import { shortlistItemReasonLimit } from '../../adapters/ShortlistsSchema';

@ObjectType('ShortlistItem')
class ShortlistItem {
  @Field(() => String)
  slug: string;

  @Field(() => String)
  name: string;

  @Field(() => String, { nullable: true })
  reason: string | null;
}

@ObjectType('Shortlist')
class Shortlist {
  @Field(() => String)
  viewToken: string;

  @Field(() => Boolean)
  canAdd: boolean;

  @Field(() => [ShortlistItem])
  items: ShortlistItem[];
}

const controlCharacters = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const validToken = /^[a-f0-9]{64}$/;
const productSlugLimit = 100;

function badInput(message: string) {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

/** Published services keep addresses that new ones could no longer take, so only text no address can hold is refused. */
function assertSearchableSlug(slug: string) {
  if (!slug || slug.length > productSlugLimit || controlCharacters.test(slug)) {
    throw badInput('서비스 주소를 확인해 주세요.');
  }
}

function normalizeReason(value: string) {
  const reason = value.trim();
  // PostgreSQL char_length은 코드 포인트를 센다.
  if (!reason || Array.from(reason).length > shortlistItemReasonLimit || controlCharacters.test(reason)) {
    throw badInput('비교 이유는 제어 문자 없이 한 줄로 1~160자 입력해 주세요.');
  }
  return reason;
}

@Resolver()
@Service()
export class ShortlistsResolver {
  constructor(
    private readonly shortlists: PostgresqlShortlists,
    private readonly translations: TranslationService
  ) {}

  @Mutation(() => String, { name: 'createShortlist' })
  async createShortlist(
    @Arg('slugs', () => [String]) slugs: string[],
    @Ctx() context: GraphQLContext & { questionViewer?: string }
  ): Promise<string> {
    const sender = context.questionViewer ?? context.clientIp;
    const salt = process.env.VOTE_IP_SALT;
    if (!sender || !salt) throw new Error('목록 생성 요청을 확인하지 못했습니다.');
    const creatorHash = createHmac('sha256', salt).update(`shortlist:${sender}`).digest('hex');
    if (slugs.length !== 2) throw badInput('비교할 공개 상품 두 개를 선택해 주세요.');
    slugs.forEach(assertSearchableSlug);
    const [first, second] = slugs;
    if (first === second) throw badInput('서로 다른 공개 상품 두 개를 선택해 주세요.');
    const addToken = await this.shortlists.create([first, second], creatorHash).catch(() => {
      // DB 예외에는 요청 원문과 토큰 해시가 포함된다.
      throw new Error('비교 목록을 만들지 못했습니다.');
    });
    if (!addToken) throw badInput('두 서비스의 공개 상태와 시간당 목록 생성 한도를 확인해 주세요.');
    return addToken;
  }

  @Query(() => Shortlist, { name: 'shortlist', nullable: true })
  async shortlist(
    @Arg('shareToken', () => String) shareToken: string,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string
  ): Promise<Shortlist | null> {
    if (!validToken.test(shareToken)) return null;
    const list = await this.shortlists.read(shareToken).catch(() => {
      throw new Error('비교 목록을 불러오지 못했습니다.');
    });
    if (list && locale === 'en' && list.items.length) {
      const names = await this.translations.getTranslations({
        entityType: 'Product',
        locale,
        entries: list.items.map(item => ({ entityId: item.productId, field: 'name', koreanValue: item.name })),
      });
      for (const item of list.items) item.name = names.get(`${item.productId}:name`) ?? item.name;
    }
    return list;
  }

  @Mutation(() => Boolean, { name: 'addShortlistItem' })
  async addShortlistItem(
    @Arg('shareToken', () => String) shareToken: string,
    @Arg('slug', () => String) slug: string,
    @Arg('shortlistReason', () => String) shortlistReason: string
  ): Promise<boolean> {
    if (!validToken.test(shareToken)) throw badInput('공유 링크를 확인해 주세요.');
    assertSearchableSlug(slug);
    const added = await this.shortlists.addItem(shareToken, slug, normalizeReason(shortlistReason)).catch(() => {
      // DB 예외에는 요청 원문과 토큰 해시가 포함된다.
      throw new Error('비교 후보를 추가하지 못했습니다.');
    });
    if (added === null) {
      throw badInput('비교 후보를 추가하지 못했습니다. 추가 토큰과 공개 상품, 후보 한도를 확인해 주세요.');
    }
    return added;
  }
}
