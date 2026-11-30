import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Ctx, Field, ID, InputType, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import { PostgresqlProductVisibility } from '../../adapters/PostgresqlProductVisibility';
import type { GraphQLContext } from '../../functions/context';

const MAX_REVISION = BigInt('9223372036854775807');

@InputType('SetAdminProductVisibilityInput')
class SetVisibilityInput {
  @Field(() => ID)
  productId: string;

  @Field(() => String)
  requestId: string;

  @Field(() => String)
  expectedRevision: string;

  @Field(() => Boolean)
  visible: boolean;

  @Field(() => String, { nullable: true })
  reason?: string | null;
}

@ObjectType('AdminProductVisibility')
class Visibility {
  @Field(() => ID)
  productId: string;

  @Field(() => String)
  revision: string;

  @Field(() => Date, { nullable: true })
  publishedAt: Date | null;

  @Field(() => Boolean)
  paused: boolean;

  @Field(() => Boolean)
  canChange: boolean;

  @Field(() => String, { nullable: true })
  pauseReason: string | null;

  @Field(() => String, { nullable: true })
  searchStatus: string | null;
}

function writesEnabled(): boolean {
  return process.env['PRODUCT_VISIBILITY_WRITES_ENABLED'] === 'true';
}

@Resolver()
@Service()
export class AdminProductVisibilityResolver {
  constructor(private readonly visibility: PostgresqlProductVisibility) {}

  @Authorized([AuthRole.Admin])
  @Query(() => Visibility, { name: 'adminProductVisibility', nullable: true })
  async getVisibility(@Arg('slug', () => String) slug: string): Promise<Visibility | null> {
    const state = await this.visibility.findBySlug(slug);
    return state && { ...state, canChange: Boolean(state.publishedAt) && writesEnabled() };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Visibility, { name: 'setAdminProductVisibility' })
  async setVisibility(
    @Arg('input', () => SetVisibilityInput) input: SetVisibilityInput,
    @Ctx() context: GraphQLContext
  ) {
    if (!writesEnabled()) {
      throw new GraphQLError('공개 상태 변경이 아직 활성화되지 않았습니다.', {
        extensions: { code: 'PRODUCT_VISIBILITY_DISABLED' },
      });
    }
    const editorId = await context.getUserIdOrThrow();
    const reason = input.reason?.trim() || null;
    if (
      !input.productId ||
      input.productId.length > 26 ||
      input.productId.includes('\0') ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(input.requestId) ||
      !/^(0|[1-9][0-9]{0,18})$/.test(input.expectedRevision) ||
      BigInt(input.expectedRevision) > MAX_REVISION ||
      (reason && (reason.length > 500 || reason.includes('\0') || input.visible))
    ) {
      throw new GraphQLError('공개 상태, 변경 사유 또는 상품 정보가 올바르지 않습니다.', {
        extensions: { code: 'BAD_USER_INPUT' },
      });
    }
    try {
      const state = await this.visibility.change({
        productId: input.productId,
        requestId: input.requestId,
        visible: input.visible,
        reason,
        editorId,
        expectedRevision: BigInt(input.expectedRevision),
      });
      if (!state) throw new Error('Missing product after visibility change');
      return { ...state, canChange: true };
    } catch (error) {
      if (error instanceof GraphQLError) throw error;
      throw new GraphQLError('상품의 공개 상태를 저장하지 못했습니다.', {
        extensions: { code: 'PRODUCT_VISIBILITY_WRITE_FAILED' },
      });
    }
  }
}
