import { Field, ID, InputType, Int, ObjectType } from 'type-graphql';
import { Product } from './Product';

@ObjectType('AlternativeMigration')
export class AlternativeMigration {
  @Field(() => String)
  exportFormat: string;

  @Field(() => String)
  importFormat: string;

  @Field(() => String)
  omissions: string;

  @Field(() => String, { nullable: true })
  exportFormatEn?: string | null;

  @Field(() => String, { nullable: true })
  importFormatEn?: string | null;

  @Field(() => String, { nullable: true })
  omissionsEn?: string | null;

  @Field(() => String)
  sourceUrl: string;

  @Field(() => String)
  checkedOn: string;
}

@InputType('AlternativeMigrationInput')
export class AlternativeMigrationInput {
  @Field(() => String)
  exportFormat: string;

  @Field(() => String)
  importFormat: string;

  @Field(() => String)
  omissions: string;

  @Field(() => String, { nullable: true })
  exportFormatEn?: string | null;

  @Field(() => String, { nullable: true })
  importFormatEn?: string | null;

  @Field(() => String, { nullable: true })
  omissionsEn?: string | null;

  @Field(() => String)
  sourceUrl: string;

  @Field(() => String)
  checkedOn: string;
}

@ObjectType('ProductAlternative')
export class ProductAlternative {
  @Field(() => Product)
  product: Product;

  @Field(() => String, { nullable: true })
  reason: string | null;

  @Field(() => String, { nullable: true })
  difference: string | null;

  @Field(() => AlternativeMigration, { nullable: true })
  migration: AlternativeMigration | null;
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

  @Field(() => AlternativeMigration, { nullable: true })
  migration: AlternativeMigration | null;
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

  @Field(() => AlternativeMigrationInput, {
    nullable: true,
    description: '이전 정보. 생략하면 기존 값을 유지하고 null이면 삭제합니다.',
  })
  migration?: AlternativeMigrationInput | null;
}
