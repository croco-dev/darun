import { ProductSearchMatchField } from '@darun/search-domain';
import { Field, ObjectType, registerEnumType } from 'type-graphql';
import { Product } from './Product';

registerEnumType(ProductSearchMatchField, { name: 'ProductSearchMatchField' });

@ObjectType('ProductSearchMatch')
class ProductSearchMatch {
  @Field(() => ProductSearchMatchField)
  field: ProductSearchMatchField;

  @Field(() => String)
  excerpt: string;
}

@ObjectType('ProductSearchResult')
export class ProductSearchResult {
  @Field(() => Product)
  product: Product;

  @Field(() => ProductSearchMatch, { nullable: true })
  match: ProductSearchMatch | null;
}
