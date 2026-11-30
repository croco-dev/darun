import { Field, ID, InputType, Int, ObjectType } from 'type-graphql';
import { Feature } from './Feature';

@ObjectType('UpdateProductFeaturePayload')
export class UpdateProductFeaturePayload {
  @Field(() => Feature)
  feature: Feature;
}

@InputType('UpdateProductFeatureInput')
export class UpdateProductFeatureInput {
  @Field({ nullable: true })
  name?: string;

  @Field({ nullable: true })
  emoji?: string;

  @Field(() => String, { nullable: true })
  summary?: string | null;

  @Field(() => Int, { nullable: true })
  expectedRevision?: number | null;

  @Field(() => ID, { nullable: true })
  productId?: string | null;
}

@InputType('SetProductFeatureArchivedInput')
export class SetProductFeatureArchivedInput {
  @Field(() => ID)
  featureId: string;

  @Field(() => ID)
  productId: string;

  @Field(() => Boolean)
  archived: boolean;

  @Field(() => Int)
  expectedRevision: number;

  @Field(() => String, { nullable: true })
  note?: string | null;
}
