import { PostgresqlProductFeatureReleases } from '@darun/products-datasource';
import { normalizeFeatureReleaseInput } from '@darun/products-domain';
import { AuthRole } from '@darun/utils-apollo-server';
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
  @Field(() => String) sourceUrl: string;
}

@InputType('FeatureReleaseInput')
class FeatureReleaseInput {
  @Field(() => String) releasedOn: string;
  @Field(() => String) summary: string;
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
  constructor(private readonly releases: PostgresqlProductFeatureReleases) {}

  @Query(() => [FeatureRelease], { name: 'recentFeatureReleases' })
  recent() {
    return this.releases.recent();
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
    @Arg('input', () => FeatureReleaseInput, { nullable: true }) input?: FeatureReleaseInput | null
  ): Promise<boolean> {
    validateFeatureId(featureId);
    // 삭제는 input에 null을 명시한 요청만 허용한다. input이 아예 누락된 요청은 실수로 기록을 지우지 않도록 거절한다.
    if (input === undefined) {
      badInput('정식 출시를 삭제하려면 input을 null로 명시해 주세요. 저장할 때는 정식 출시 정보를 입력해 주세요.');
    }
    if (input === null) {
      return this.releases.remove(featureId);
    }
    const normalized = normalizeFeatureReleaseInput(input);
    if ('error' in normalized) badInput(normalized.error);
    const saved = await this.releases.save(featureId, normalized.entry);
    if (!saved) badInput('정식 출시는 활성 기능에만 저장할 수 있습니다.');
    return true;
  }
}
