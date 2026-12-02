import { Field, Int, ObjectType } from 'type-graphql';
import { ProductDescriptionReviewEvidenceItem } from './ProductDescriptionCandidateReview';

@ObjectType('ProductDescriptionEvidenceOption')
class ProductDescriptionEvidenceOption {
  @Field(() => String)
  id: string;

  @Field(() => String)
  label: string;

  @Field(() => Boolean)
  includedByDefault: boolean;

  @Field(() => ProductDescriptionReviewEvidenceItem, { nullable: true })
  evidence: ProductDescriptionReviewEvidenceItem | null;
}

@ObjectType('ProductDescriptionEvidenceGroup')
export class ProductDescriptionEvidenceGroup {
  @Field(() => String)
  kind: string;

  @Field(() => Int)
  limit: number;

  @Field(() => [ProductDescriptionEvidenceOption])
  options: ProductDescriptionEvidenceOption[];
}
