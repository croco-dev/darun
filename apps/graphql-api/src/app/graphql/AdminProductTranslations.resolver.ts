import { getProductInfoLengthError } from '@darun/products-domain/info';
import { productTranslationFields, TranslationSourceStoreToken } from '@darun/translation-domain';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Field, InputType, Int, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Inject, Service } from 'typedi';
import { PostgresqlTranslationSourceStore } from '../../adapters/PostgresqlTranslationSourceStore';

@ObjectType('AdminProductTranslationField')
class TranslationField {
  @Field(() => String)
  field!: string;

  @Field(() => String)
  source!: string;

  @Field(() => String)
  sourceHash!: string;

  @Field(() => String)
  sourceRevision!: string;

  @Field(() => String, { nullable: true })
  machineValue!: string | null;

  @Field(() => String)
  machineStatus!: string;

  @Field(() => String, { nullable: true })
  manualValue!: string | null;

  @Field(() => String)
  manualStatus!: string;

  @Field(() => Int, { nullable: true })
  revision!: number | null;

  @Field(() => String, { nullable: true })
  publishedValue!: string | null;

  @Field(() => String, { nullable: true })
  publishedOrigin!: string | null;

  @Field(() => String, { nullable: true })
  fallbackReason!: string | null;
}

@InputType('AdminProductTranslationOverrideInput')
class TranslationOverrideInput {
  @Field(() => String)
  productId!: string;

  @Field(() => String)
  field!: string;

  @Field(() => String)
  sourceHash!: string;

  @Field(() => String)
  sourceRevision!: string;

  @Field(() => Int, { nullable: true })
  expectedRevision?: number | null;
}

@InputType('SaveAdminProductTranslationOverrideInput')
class SaveTranslationOverrideInput extends TranslationOverrideInput {
  @Field(() => String)
  value!: string;
}

function badInput(message: string) {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function validateProductId(productId: string) {
  if (!productId || productId.length > 26 || productId.includes('\0')) {
    throw badInput('서비스 ID를 확인해 주세요.');
  }
}

@Service()
@Resolver()
export class AdminProductTranslationsResolver {
  constructor(@Inject(TranslationSourceStoreToken) private readonly sources: PostgresqlTranslationSourceStore) {}

  @Authorized([AuthRole.Admin])
  @Query(() => [TranslationField], { name: 'adminProductTranslationReview' })
  async review(@Arg('productId', () => String) productId: string): Promise<TranslationField[]> {
    validateProductId(productId);
    return this.sources.readProductTranslationReview(productId);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean, { name: 'saveAdminProductTranslationOverride' })
  save(@Arg('input', () => SaveTranslationOverrideInput) input: SaveTranslationOverrideInput): Promise<boolean> {
    return this.update(input, input.value);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean, { name: 'removeAdminProductTranslationOverride' })
  remove(@Arg('input', () => TranslationOverrideInput) input: TranslationOverrideInput): Promise<boolean> {
    return this.update(input, null);
  }

  private async update(input: TranslationOverrideInput, value: string | null) {
    validateProductId(input.productId);
    const field = productTranslationFields.find(field => field === input.field);
    if (
      !field ||
      !/^(document:v1:)?[0-9a-f]{64}$/.test(input.sourceHash) ||
      !/^(0|[1-9][0-9]{0,18})$/.test(input.sourceRevision) ||
      (input.expectedRevision != null && input.expectedRevision <= 0) ||
      (value !== null && (value.length > 100_000 || value.includes('\0')))
    ) {
      throw badInput('번역 입력을 확인해 주세요.');
    }
    if (value !== null && field !== 'description') {
      const lengthError = getProductInfoLengthError(field, value.trim());
      if (lengthError) throw badInput(lengthError);
    }

    const result = await this.sources.updateProductTranslationOverride({
      productId: input.productId,
      field,
      sourceHash: input.sourceHash,
      sourceRevision: input.sourceRevision,
      expectedRevision: input.expectedRevision ?? null,
      value,
    });
    if (result === 'conflict') {
      throw new GraphQLError('원문이나 교정본이 바뀌었습니다. 최신 내용을 확인한 뒤 다시 저장해 주세요.', {
        extensions: { code: 'PRODUCT_TRANSLATION_OVERRIDE_STALE' },
      });
    }
    if (result === 'invalid') {
      throw badInput('번역문을 입력하고 원문의 본문 서식과 링크를 유지해 주세요.');
    }
    return true;
  }
}
