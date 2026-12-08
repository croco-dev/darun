import { Field, ID, ObjectType } from 'type-graphql';

@ObjectType('ProductActionLink')
class ProductActionLink {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  productName: string;

  @Field(() => String)
  title: string;

  @Field(() => String)
  url: string;
}

@ObjectType('ProductActionLinkPage')
export class ProductActionLinkPage {
  @Field(() => [ProductActionLink])
  links: ProductActionLink[];

  @Field(() => ID, { nullable: true })
  nextAfter: string | null;
}
