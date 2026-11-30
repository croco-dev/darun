import { Field, ID, Int, ObjectType } from 'type-graphql';

@ObjectType('Feature')
export class Feature {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  name: string;

  @Field(() => String)
  emoji: string;

  @Field(() => String, { nullable: true })
  summary?: string;

  @Field(() => Int)
  revision: number;

  @Field(() => Date, { nullable: true })
  archivedAt: Date | null;

  @Field(() => String, { nullable: true })
  archiveNote: string | null;
}
