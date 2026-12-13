import { Field, InputType, ObjectType } from 'type-graphql';
import { Product } from './Product';

@ObjectType('EditProductPayload')
export class EditProductPayload {
  @Field(() => Product)
  product: Product;
}

@InputType('EditProductInput')
export class EditProductInput {
  @Field({ nullable: true })
  name?: string;

  @Field({ nullable: true })
  summary?: string;

  @Field({ nullable: true })
  logoUrl?: string;

  @Field(() => String, { nullable: true })
  description?: string | null;

  @Field(() => [String], {
    nullable: true,
    description:
      '리브랜딩 전 확인한 이전 이름 목록. 현재 이름으로 찾지 못하는 독자를 위해 검색에 함께 사용합니다. 생략하거나 null이면 기존 값을 유지하고, 모두 지우려면 빈 배열을 보냅니다.',
  })
  previousNames?: string[] | null;
}
