import { TranslationService } from '@darun/translation-domain';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import {
  Arg,
  Authorized,
  Field,
  ID,
  InputType,
  Mutation,
  ObjectType,
  Query,
  registerEnumType,
  Resolver,
} from 'type-graphql';
import { Service } from 'typedi';
import {
  HomeDiscoveryGoal,
  HomeDiscoveryResourceKind,
  homeGoalReasonLimit,
} from '../../adapters/HomeGoalResourcesSchema';
import { PostgresqlHomeGoalResources } from '../../adapters/PostgresqlHomeGoalResources';

registerEnumType(HomeDiscoveryGoal, { name: 'HomeDiscoveryGoal' });
registerEnumType(HomeDiscoveryResourceKind, { name: 'HomeDiscoveryResourceKind' });

@ObjectType('PublicHomeGoalResource')
class PublicHomeGoalResource {
  @Field(() => HomeDiscoveryResourceKind)
  kind: HomeDiscoveryResourceKind;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  title: string;

  @Field(() => String)
  reason: string;
}

@ObjectType('AdminHomeGoalResource')
class AdminHomeGoalResource {
  @Field(() => HomeDiscoveryResourceKind)
  kind: HomeDiscoveryResourceKind;

  @Field(() => ID)
  reference: string;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  reasonKo: string;

  @Field(() => String)
  reasonEn: string;
}

@InputType('HomeGoalResourceInput')
class HomeGoalResourceInput {
  @Field(() => ID, { nullable: true })
  reference?: string | null;
  @Field(() => HomeDiscoveryGoal)
  goal: HomeDiscoveryGoal;

  @Field(() => HomeDiscoveryResourceKind)
  kind: HomeDiscoveryResourceKind;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  reasonKo: string;

  @Field(() => String)
  reasonEn: string;
}

function badInput(message: string) {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function normalizeLine(value: string, max: number, message: string) {
  const text = value.trim();
  if (!text || text.includes('\0') || /[\r\n\u2028\u2029]/u.test(text)) throw badInput(message);
  let length = 0;
  for (const _ of text) {
    if (++length > max) throw badInput(message);
  }
  return text;
}

@Resolver()
@Service()
export class HomeGoalResourcesResolver {
  constructor(
    private readonly resources: PostgresqlHomeGoalResources,
    private readonly translations: TranslationService
  ) {}

  @Query(() => [PublicHomeGoalResource], { name: 'publicHomeGoalResources' })
  async listPublic(
    @Arg('goal', () => HomeDiscoveryGoal) goal: HomeDiscoveryGoal,
    @Arg('locale', () => String) locale: string
  ): Promise<PublicHomeGoalResource[]> {
    if (locale !== 'ko' && locale !== 'en') throw badInput('지원하지 않는 언어입니다.');
    const resources = await this.resources.listPublic(goal, locale);
    if (locale === 'ko') return resources;
    const services = resources.filter(({ kind }) => kind === HomeDiscoveryResourceKind.SERVICE);
    const names = await this.translations.getTranslations({
      entityType: 'Product',
      locale,
      entries: services.map(({ reference, title }) => ({ entityId: reference, field: 'name', koreanValue: title })),
    });
    for (const service of services) service.title = names.get(`${service.reference}:name`) ?? service.title;
    return resources;
  }

  @Authorized([AuthRole.Admin])
  @Query(() => [AdminHomeGoalResource], { name: 'adminHomeGoalResources' })
  listAdmin(@Arg('goal', () => HomeDiscoveryGoal) goal: HomeDiscoveryGoal): Promise<AdminHomeGoalResource[]> {
    return this.resources.listAdmin(goal);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => AdminHomeGoalResource, { name: 'saveHomeGoalResource' })
  async save(@Arg('input', () => HomeGoalResourceInput) input: HomeGoalResourceInput): Promise<AdminHomeGoalResource> {
    const saved = await this.resources.save({
      goal: input.goal,
      kind: input.kind,
      reference:
        input.reference == null ? undefined : normalizeLine(input.reference, 36, '자료 식별자를 확인해 주세요.'),
      slug: normalizeLine(input.slug, 150, '공개 상세 주소의 식별자를 확인해 주세요.'),
      reasonKo: normalizeLine(
        input.reasonKo,
        homeGoalReasonLimit,
        `한국어 추천 이유를 ${homeGoalReasonLimit}자 이내의 한 줄로 적어 주세요.`
      ),
      reasonEn: normalizeLine(
        input.reasonEn,
        homeGoalReasonLimit,
        `영어 추천 이유를 ${homeGoalReasonLimit}자 이내의 한 줄로 적어 주세요.`
      ),
    });
    if (!saved) throw badInput('해당 유형에서 공개된 자료를 찾을 수 없습니다. 상세 주소와 공개 상태를 확인해 주세요.');
    return saved;
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean, { name: 'removeHomeGoalResource' })
  remove(
    @Arg('goal', () => HomeDiscoveryGoal) goal: HomeDiscoveryGoal,
    @Arg('kind', () => HomeDiscoveryResourceKind) kind: HomeDiscoveryResourceKind,
    @Arg('reference', () => ID) reference: string
  ): Promise<boolean> {
    if (!reference || reference.length > 36 || reference.includes('\0')) throw badInput('자료 식별자를 확인해 주세요.');
    return this.resources.remove(goal, kind, reference);
  }
}
