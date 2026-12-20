import { Field, ID, Int, InputType, ObjectType } from 'type-graphql';
import { Magazine } from './Magazine';
import { MagazineUsageRecordGraph } from './MagazineUsageRecord';

@ObjectType('EditMagazinePayload')
export class EditMagazinePayload {
  @Field(() => Magazine)
  magazine: Magazine;
}

@InputType('MagazineSeriesInput')
class MagazineSeriesInput {
  @Field(() => String)
  name: string;

  @Field(() => Int)
  position: number;
}

@InputType('MagazinePrerequisiteInput')
class MagazinePrerequisiteInput {
  @Field(() => ID, { nullable: true }) articleId?: string | null;
  @Field(() => String) concept: string;
  @Field(() => String) slug: string;
}
@InputType('MagazineCitationInput')
class MagazineCitationInput {
  @Field(() => String) title: string;
  @Field(() => String) url: string;
}

@InputType('EditMagazineInput')
export class EditMagazineInput {
  @Field(() => Int)
  expectedRevision: number;

  @Field({ nullable: true })
  slug?: string;

  @Field({ nullable: true })
  title?: string;

  @Field({ nullable: true })
  backgroundImageUrl?: string;

  @Field({ nullable: true })
  logoImageUrl?: string;

  @Field({ nullable: true })
  summary?: string;

  @Field({ nullable: true })
  content?: string;

  @Field(() => MagazineUsageRecordGraph, { nullable: true })
  usageRecord?: MagazineUsageRecordGraph | null;

  @Field(() => [ID], { nullable: true })
  productIds?: string[] | null;

  @Field(() => [MagazineCitationInput], { nullable: true }) citations?: MagazineCitationInput[] | null;
  @Field(() => [MagazinePrerequisiteInput], { nullable: true }) prerequisites?: MagazinePrerequisiteInput[] | null;
  @Field(() => MagazineSeriesInput, { nullable: true })
  series?: MagazineSeriesInput | null;
  @Field(() => String, { nullable: true })
  changeReason?: string | null;
}
