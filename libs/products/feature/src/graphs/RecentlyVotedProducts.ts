import { Field, Int, ObjectType } from 'type-graphql';
import { Product } from './Product';

@ObjectType('RecentlyVotedProduct')
class RecentlyVotedProduct {
  @Field(() => Product)
  product: Product;

  @Field(() => Int)
  voteCount: number;
}

@ObjectType('RecentlyVotedProducts')
export class RecentlyVotedProducts {
  @Field(() => Date)
  startsAt: Date;

  @Field(() => Date)
  endsAt: Date;

  @Field(() => [RecentlyVotedProduct])
  entries: RecentlyVotedProduct[];
}
