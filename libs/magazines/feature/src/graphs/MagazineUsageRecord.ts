import type { MagazineUsageRecord } from '@darun/magazines-domain';
import { Field, InputType, ObjectType } from 'type-graphql';

@ObjectType('MagazineUsageRecord')
@InputType('MagazineUsageRecordInput')
export class MagazineUsageRecordGraph implements MagazineUsageRecord {
  @Field(() => String) work: string;
  @Field(() => String) plan: string;
  @Field(() => String) environment: string;
  @Field(() => String) scope: string;
}
