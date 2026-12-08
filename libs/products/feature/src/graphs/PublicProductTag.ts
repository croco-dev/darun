import { Field, ID, ObjectType } from 'type-graphql';

@ObjectType('PublicProductTag')
export class PublicProductTag {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  name: string;
}
