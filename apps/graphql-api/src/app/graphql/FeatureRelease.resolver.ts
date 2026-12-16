import { PostgresqlProductFeatureReleases } from '@darun/products-datasource';
import { normalizeFeatureReleaseInput } from '@darun/products-domain';
import { TranslationService } from '@darun/translation-domain';
import { AuthRole, Cursor } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Field, ID, InputType, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';

@ObjectType('FeatureRelease')
class FeatureRelease {
  @Field(() => ID) featureId: string;
  @Field(() => String) featureName: string;
  @Field(() => String) productName: string;
  @Field(() => String) productSlug: string;
  @Field(() => String) releasedOn: string;
  @Field(() => String) summary: string;
  @Field(() => String, { nullable: true }) summaryEn?: string | null;
  @Field(() => String) version: string;
  @Field(() => String) sourceUrl: string;
}

@ObjectType('FeatureReleasePage')
class FeatureReleasePage {
  @Field(() => [FeatureRelease]) items: FeatureRelease[];
  @Field(() => String, { nullable: true }) nextCursor: string | null;
}

const cursorKeys = ['releasedOn', 'featureId'] as const;
function readCursor(value: string) {
  if (value.length > 512) badInput('잘못된 출시 목록 위치입니다.');
  try {
    const cursor = Cursor.decode(value, cursorKeys, { allowLegacy: false });
    if (cursor.releasedOn && cursor.featureId) return cursor;
  } catch (error) {
    if (!(error instanceof Error && error.message === 'pagination/invalid-cursor')) throw error;
  }
  return badInput('잘못된 출시 목록 위치입니다.');
}

@InputType('FeatureReleaseInput')
class FeatureReleaseInput {
  @Field(() => String) releasedOn: string;
  @Field(() => String) summary: string;
  @Field(() => String, { nullable: true }) summaryEn?: string | null;
  @Field(() => String) sourceUrl: string;
  @Field(() => Boolean) confirmed: boolean;
}

function badInput(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function validateFeatureId(featureId: string) {
  if (!featureId || featureId.length > 26 || featureId.trim() !== featureId || featureId.includes('\0')) {
    badInput('기능을 확인해 주세요.');
  }
}

@Resolver()
@Service()
export class FeatureReleaseResolver {
  constructor(
    private readonly releases: PostgresqlProductFeatureReleases,
    private readonly translations: TranslationService
  ) {}

  @Query(() => FeatureReleasePage, { name: 'recentFeatureReleases' })
  async recent(
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Arg('after', () => String, { nullable: true }) after?: string | null
  ) {
    const limit = 50;
    const items = await this.releases.recent(limit + 1, after == null ? undefined : readCursor(after));
    const nextCursor = items.length > limit ? Cursor.encode(items[limit - 1]!, [...cursorKeys]) : null;
    if (nextCursor) items.pop();
    if (locale === 'en' && items.length) {
      const [products, features] = await Promise.all([
        this.translations.getTranslations({
          entityType: 'Product',
          locale,
          entries: items.map(row => ({ entityId: row.productId, field: 'name', koreanValue: row.productName })),
        }),
        this.translations.getTranslations({
          entityType: 'ProductFeature',
          locale,
          entries: items.map(row => ({ entityId: row.featureId, field: 'name', koreanValue: row.featureName })),
        }),
      ]);
      for (const row of items) {
        row.productName = products.get(`${row.productId}:name`) ?? row.productName;
        row.featureName = features.get(`${row.featureId}:name`) ?? row.featureName;
        row.summary = row.summaryEn ?? row.summary;
      }
    }
    return { items, nextCursor };
  }

  @Authorized([AuthRole.Admin])
  @Query(() => FeatureRelease, { name: 'featureRelease', nullable: true })
  find(@Arg('featureId', () => ID) featureId: string) {
    validateFeatureId(featureId);
    return this.releases.find(featureId);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean, { name: 'saveFeatureRelease' })
  async save(
    @Arg('featureId', () => ID) featureId: string,
    @Arg('input', () => FeatureReleaseInput, { nullable: true }) input?: FeatureReleaseInput | null,
    @Arg('expectedVersion', () => String, { nullable: true }) expectedVersion?: string | null
  ): Promise<boolean> {
    validateFeatureId(featureId);
    // 삭제는 input에 null을 명시한 요청만 허용한다. input이 아예 누락된 요청은 실수로 기록을 지우지 않도록 거절한다.
    if (input === undefined) {
      badInput('정식 출시를 삭제하려면 input을 null로 명시해 주세요. 저장할 때는 정식 출시 정보를 입력해 주세요.');
    }
    const normalized = input === null ? null : normalizeFeatureReleaseInput(input);
    if (normalized && 'error' in normalized) badInput(normalized.error);
    const saved = await this.releases.save(featureId, normalized?.entry ?? null, expectedVersion ?? null);
    if (saved === 'conflict') return false;
    if (saved === 'unavailable')
      badInput('기능이 없거나 보관되어 저장할 수 없습니다. 기능 목록을 새로고침하고 확인해 주세요.');
    return true;
  }
}
