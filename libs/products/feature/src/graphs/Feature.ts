import { Field, ID, ObjectType } from 'type-graphql';

export const adminFeatureRead = Symbol('adminFeatureRead');

@ObjectType('Feature')
export class Feature {
  [adminFeatureRead]?: true;

  @Field(() => ID)
  id: string;

  @Field(() => String)
  name: string;

  @Field(() => String)
  emoji: string;

  @Field(() => String, { nullable: true })
  summary?: string;
}
