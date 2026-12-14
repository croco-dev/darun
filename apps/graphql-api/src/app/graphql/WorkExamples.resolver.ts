import { PostgresqlWorkExamples, WorkExampleKind } from '@darun/products-datasource';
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

registerEnumType(WorkExampleKind, { name: 'WorkExampleKind' });

@ObjectType('PublicWorkExample')
class PublicWorkExample {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  titleKo: string;

  @Field(() => String)
  titleEn: string;

  @Field(() => String)
  descriptionKo: string;

  @Field(() => String)
  descriptionEn: string;

  @Field(() => String)
  exampleUrl: string;

  @Field(() => String, { nullable: true })
  templateUrl: string | null;

  @Field(() => String)
  productSlug: string;

  @Field(() => String)
  productName: string;
}

@ObjectType('AdminWorkExample')
class AdminWorkExample {
  @Field(() => ID)
  id: string;

  @Field(() => WorkExampleKind)
  kind: WorkExampleKind;

  @Field(() => String)
  titleKo: string;

  @Field(() => String)
  titleEn: string;

  @Field(() => String)
  descriptionKo: string;

  @Field(() => String)
  descriptionEn: string;

  @Field(() => String)
  exampleUrl: string;

  @Field(() => String, { nullable: true })
  templateUrl: string | null;

  @Field(() => Boolean)
  published: boolean;
}

@InputType('WorkExampleInput')
class WorkExampleInput {
  @Field(() => ID, { nullable: true })
  id?: string | null;

  @Field(() => ID)
  productId: string;

  @Field(() => WorkExampleKind)
  kind: WorkExampleKind;

  @Field(() => String)
  titleKo: string;

  @Field(() => String)
  titleEn: string;

  @Field(() => String)
  descriptionKo: string;

  @Field(() => String)
  descriptionEn: string;

  @Field(() => String)
  exampleUrl: string;

  @Field(() => String, { nullable: true })
  templateUrl?: string | null;

  @Field(() => Boolean)
  published: boolean;
}

function badInput(message: string) {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function validateId(id: string, label: string) {
  if (!/^[a-z\d_-]{1,26}$/i.test(id)) throw badInput(`${label} 식별자를 확인해 주세요.`);
  return id;
}

function requiredText(value: string, label: string) {
  const text = value.trim();
  if (!text || text.includes('\0')) throw badInput(`${label} 항목을 확인해 주세요.`);
  return text;
}

function httpsUrl(value: string, label: string) {
  const address = value.trim();
  const message = `${label}에 사용자 정보가 없는 HTTPS 주소를 입력해 주세요.`;
  const authority = /^https:\/\/([^/?#\\]+)/i.exec(address)?.[1];
  if (!authority || authority.includes('@') || address.includes('\0')) throw badInput(message);

  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw badInput(message);
  }
  if (url.protocol !== 'https:' || url.username || url.password) throw badInput(message);
  return url.href;
}

@Resolver()
@Service()
export class WorkExamplesResolver {
  constructor(private readonly examples: PostgresqlWorkExamples) {}

  @Query(() => [PublicWorkExample], { name: 'publicWorkExamples' })
  listPublic(@Arg('kind', () => WorkExampleKind) kind: WorkExampleKind): Promise<PublicWorkExample[]> {
    return this.examples.listPublic(kind);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => [AdminWorkExample], { name: 'adminWorkExamples' })
  async listAdmin(@Arg('productId', () => ID) productId: string): Promise<AdminWorkExample[]> {
    const examples = await this.examples.listAdmin(validateId(productId, '상품'));
    if (examples === null) throw new GraphQLError('상품을 찾을 수 없습니다.', { extensions: { code: 'NOT_FOUND' } });
    return examples;
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => AdminWorkExample, { name: 'saveWorkExample' })
  async save(@Arg('input', () => WorkExampleInput) input: WorkExampleInput): Promise<AdminWorkExample> {
    const id = input.id == null ? undefined : validateId(input.id, '예시');
    const saved = await this.examples.save({
      id,
      productId: validateId(input.productId, '상품'),
      kind: input.kind,
      titleKo: requiredText(input.titleKo, '한국어 제목'),
      titleEn: requiredText(input.titleEn, '영어 제목'),
      descriptionKo: requiredText(input.descriptionKo, '한국어 설명'),
      descriptionEn: requiredText(input.descriptionEn, '영어 설명'),
      exampleUrl: httpsUrl(input.exampleUrl, '예시 주소'),
      templateUrl: input.templateUrl == null ? null : httpsUrl(input.templateUrl, '공식 템플릿 주소'),
      published: input.published,
    });
    if (!saved) {
      throw new GraphQLError(id ? '상품에 등록된 예시를 찾을 수 없습니다.' : '상품을 찾을 수 없습니다.', {
        extensions: { code: 'NOT_FOUND' },
      });
    }
    return saved;
  }
}
