import { Field, GraphQLISODateTime, ID, ObjectType } from 'type-graphql';

@ObjectType('Product', { description: '서비스 정보와 관련 콘텐츠를 조회하는 Product.' })
export class Product {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  name: string;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  summary: string;

  @Field(() => String, { nullable: true })
  description?: string | null;

  @Field(() => [String], {
    description: '편집자가 확인해 등록한 이전 이름. 이 이름으로 검색해도 이 서비스를 찾을 수 있습니다.',
  })
  previousNames: string[];

  @Field(() => String)
  logoUrl: string;

  @Field(() => String, { nullable: true })
  ownedCompanyId?: string;

  @Field(() => GraphQLISODateTime, { nullable: true })
  updatedAt?: Date;

  @Field(() => GraphQLISODateTime, { nullable: true })
  publishedAt?: Date;

  locale?: string;
}
