import { Field, ID, InputType, Int, ObjectType } from 'type-graphql';
import { Product } from './Product';

@ObjectType('ProductAlternative')
export class ProductAlternative {
  @Field(() => Product)
  product: Product;

  @Field(() => String, { nullable: true })
  reason: string | null;

  @Field(() => String, { nullable: true })
  difference: string | null;
}

@ObjectType('ManualAlternativeDescription')
export class ManualAlternativeDescription {
  @Field(() => ID)
  id: string;

  @Field(() => Int)
  version: number;

  @Field(() => String, { nullable: true })
  reasonKo: string | null;

  @Field(() => String, { nullable: true })
  differenceKo: string | null;

  @Field(() => String, { nullable: true })
  reasonEn: string | null;

  @Field(() => String, { nullable: true })
  differenceEn: string | null;
}

@InputType('UpdateManualAlternativeDescriptionInput')
export class UpdateManualAlternativeDescriptionInput {
  @Field(() => ID)
  relationId: string;

  @Field(() => Int)
  expectedVersion: number;

  @Field(() => String, { nullable: true })
  reasonKo?: string | null;

  @Field(() => String, { nullable: true })
  differenceKo?: string | null;

  @Field(() => String, { nullable: true })
  reasonEn?: string | null;

  @Field(() => String, { nullable: true })
  differenceEn?: string | null;
}
