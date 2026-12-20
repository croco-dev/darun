import { Field, Int, ObjectType } from 'type-graphql';
import { Screenshot } from './Screenshot';

@ObjectType('VisualFlowStep', { description: '플로의 한 단계. position은 0부터 시작한다' })
export class VisualFlowStep {
  @Field(() => Int)
  position: number;

  @Field(() => String)
  caption: string;

  @Field(() => String, { nullable: true })
  branchLabel?: string | null;

  @Field(() => String, { nullable: true })
  branchTargetScreenshotId?: string | null;

  @Field(() => String, { nullable: true })
  studyQuestion?: string | null;

  @Field(() => String, { nullable: true })
  studyExplanation?: string | null;

  @Field(() => String, { nullable: true })
  studyTargetScreenshotId?: string | null;

  @Field(() => Screenshot)
  screenshot: Screenshot;
}
