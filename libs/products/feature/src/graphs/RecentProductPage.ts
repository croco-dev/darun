import { Field, ObjectType } from 'type-graphql';
import { Product } from './Product';

@ObjectType('RecentProductPage')
export class RecentProductPage {
  @Field(() => [Product])
  products: Product[];

  @Field(() => String, { nullable: true })
  nextCursor?: string;
}
