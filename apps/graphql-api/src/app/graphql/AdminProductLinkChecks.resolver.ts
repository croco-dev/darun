import { PostgresqlProductLinkChecks, ProductLinkCheckState, ProductLinkCheckStatus } from '@darun/products-datasource';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Field, ID, Int, Mutation, ObjectType, Query, registerEnumType, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import { checkProductLink } from '../../adapters/checkProductLink';

registerEnumType(ProductLinkCheckState, { name: 'AdminProductLinkCheckState' });
registerEnumType(ProductLinkCheckStatus, { name: 'AdminProductLinkCheckStatus' });

@ObjectType('AdminProductLinkObservation')
class Observation {
  @Field(() => String)
  checkedAt: string;

  @Field(() => String)
  checkedUrl: string;

  @Field(() => ProductLinkCheckStatus)
  status: ProductLinkCheckStatus;

  @Field(() => Int, { nullable: true })
  httpStatus?: number;

  @Field(() => String, { nullable: true })
  redirectHost?: string;
}

@ObjectType('AdminProductLinkCheck')
class LinkCheck {
  @Field(() => ID)
  linkId: string;

  @Field(() => ProductLinkCheckState)
  state: ProductLinkCheckState;

  @Field(() => Observation, { nullable: true })
  observation: Observation | null;

  @Field(() => Observation, { nullable: true })
  previousObservation: Observation | null;
}

const rowId = /^[a-z\d_-]{1,26}$/i;
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

@Resolver()
@Service()
export class AdminProductLinkChecksResolver {
  constructor(private readonly checks: PostgresqlProductLinkChecks) {}

  @Authorized([AuthRole.Admin])
  @Query(() => [LinkCheck], { name: 'adminProductLinkChecks' })
  async list(@Arg('productId', () => ID) productId: string): Promise<LinkCheck[]> {
    if (!rowId.test(productId))
      throw new GraphQLError('상품 식별자를 확인해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
    return this.checks.list(productId);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean, { name: 'checkAdminProductLink' })
  async check(
    @Arg('productId', () => ID) productId: string,
    @Arg('linkId', () => ID) linkId: string,
    @Arg('requestId', () => ID) requestId: string
  ): Promise<boolean> {
    if (!rowId.test(productId) || !rowId.test(linkId) || !uuid.test(requestId)) {
      throw new GraphQLError('점검할 링크를 확인해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
    }

    const deadline = performance.now() + 10_000;
    const lease = await this.checks.claim(productId, linkId, requestId.toLowerCase()).catch(() => {
      throw new GraphQLError('링크 점검을 시작하지 못했습니다.', { extensions: { code: 'LINK_CHECK_START_FAILED' } });
    });
    if (lease.kind === 'missing') {
      throw new GraphQLError('상품에 등록된 링크를 찾을 수 없습니다.', { extensions: { code: 'NOT_FOUND' } });
    }
    if (lease.kind === 'claimed') {
      const outcome = await checkProductLink(lease.url, deadline);
      try {
        await this.checks.complete(linkId, lease.leaseToken, lease.url, outcome);
      } catch {
        throw new GraphQLError('링크 점검 결과를 저장하지 못했습니다.', {
          extensions: { code: 'LINK_CHECK_SAVE_FAILED' },
        });
      }
    }
    return true;
  }
}
