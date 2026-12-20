import { Field, GraphQLISODateTime, ID, Int, ObjectType } from 'type-graphql';
import { MagazineUsageRecordGraph } from './MagazineUsageRecord';

@ObjectType('Magazine')
export class Magazine {
  @Field(() => Int)
  revision: number;

  @Field(() => ID)
  id: string;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  title: string;

  @Field(() => String)
  authorId: string;

  @Field(() => String, { nullable: true })
  changeReason?: string | null;
  @Field(() => GraphQLISODateTime, { nullable: true })
  changedAt?: Date | null;
  seriesName?: string | null;
  seriesPosition?: number | null;

  @Field(() => String, { nullable: true })
  summary?: string;

  @Field(() => String, { nullable: true })
  content?: string;

  @Field(() => MagazineUsageRecordGraph, { nullable: true })
  usageRecord?: MagazineUsageRecordGraph | null;

  @Field(() => String)
  backgroundImageUrl: string;

  @Field(() => GraphQLISODateTime, { nullable: true })
  updatedAt?: Date;

  @Field(() => GraphQLISODateTime, { nullable: true })
  publishedAt?: Date;
}
