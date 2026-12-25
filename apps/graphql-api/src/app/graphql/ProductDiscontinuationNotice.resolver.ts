import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Field, ID, InputType, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import {
  PostgresqlProductDiscontinuationNotices,
  type DiscontinuationNoticeDetails,
} from '../../adapters/PostgresqlProductDiscontinuationNotices';

@ObjectType('DiscontinuationProductLink')
class DiscontinuationProductLink {
  @Field(() => String)
  slug: string;

  @Field(() => String)
  name: string;
}

@ObjectType('ProductDiscontinuationNotice')
class ProductDiscontinuationNotice extends DiscontinuationProductLink {
  @Field(() => String)
  endedOn: string;

  @Field(() => String)
  officialUrl: string;

  @Field(() => DiscontinuationProductLink, { nullable: true })
  successor: DiscontinuationProductLink | null;

  @Field(() => [DiscontinuationProductLink])
  alternatives: DiscontinuationProductLink[];
}

@ObjectType('AdminDiscontinuationNoticeDetails')
class AdminDiscontinuationNoticeDetails {
  @Field(() => String)
  name: string;

  @Field(() => String)
  endedOn: string;

  @Field(() => String)
  officialUrl: string;

  @Field(() => String, { nullable: true })
  successorSlug: string | null;
}

@ObjectType('AdminProductDiscontinuationNotice')
class AdminProductDiscontinuationNotice {
  @Field(() => ID)
  productId: string;

  @Field(() => String)
  productName: string;

  @Field(() => String)
  version: string;

  @Field(() => Boolean)
  published: boolean;

  @Field(() => Boolean)
  canPublish: boolean;

  @Field(() => Boolean)
  canWithdraw: boolean;

  @Field(() => AdminDiscontinuationNoticeDetails, { nullable: true })
  notice: AdminDiscontinuationNoticeDetails | null;
}

@InputType('PublishDiscontinuationNoticeInput')
class PublishDiscontinuationNoticeInput {
  @Field(() => String)
  name: string;

  @Field(() => String)
  endedOn: string;

  @Field(() => String)
  officialUrl: string;

  @Field(() => String, { nullable: true })
  successorSlug?: string | null;
}

function writesEnabled() {
  return process.env['PRODUCT_VISIBILITY_WRITES_ENABLED'] === 'true';
}

function validText(value: string, max: number) {
  return value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value);
}

function officialUrl(value: string) {
  if (!validText(value, 2048)) return null;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') &&
      !url.username &&
      !url.password &&
      url.href.length <= 2048
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

@Resolver()
@Service()
export class ProductDiscontinuationNoticeResolver {
  constructor(private readonly notices: PostgresqlProductDiscontinuationNotices) {}

  @Query(() => ProductDiscontinuationNotice, { nullable: true })
  productDiscontinuationNotice(@Arg('slug', () => String) slug: string) {
    return validText(slug, 100) ? this.notices.findBySlug(slug) : null;
  }

  @Query(() => [DiscontinuationProductLink])
  searchProductDiscontinuationNotices(@Arg('query', () => String) query: string) {
    const name = query.normalize('NFC').trim();
    return validText(name, 255) ? this.notices.search(name) : [];
  }

  @Authorized([AuthRole.Admin])
  @Query(() => AdminProductDiscontinuationNotice, { nullable: true })
  async adminProductDiscontinuationNotice(@Arg('slug', () => String) slug: string) {
    const state = validText(slug, 100) ? await this.notices.findAdminBySlug(slug) : null;
    return state && this.adminView(state);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => AdminProductDiscontinuationNotice)
  publishAdminProductDiscontinuationNotice(
    @Arg('productId', () => ID) productId: string,
    @Arg('expectedVersion', () => String) expectedVersion: string,
    @Arg('notice', () => PublishDiscontinuationNoticeInput) notice: PublishDiscontinuationNoticeInput
  ) {
    const name = notice.name.trim();
    const successorSlug = notice.successorSlug?.trim() || null;
    const url = officialUrl(notice.officialUrl.trim());
    if (
      !validText(name, 255) ||
      !validDate(notice.endedOn) ||
      !url ||
      (successorSlug && !validText(successorSlug, 100))
    ) {
      this.invalidInput();
    }
    return this.change(productId, expectedVersion, { name, endedOn: notice.endedOn, officialUrl: url, successorSlug });
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => AdminProductDiscontinuationNotice)
  withdrawAdminProductDiscontinuationNotice(
    @Arg('productId', () => ID) productId: string,
    @Arg('expectedVersion', () => String) expectedVersion: string
  ) {
    return this.change(productId, expectedVersion, null);
  }

  private async change(productId: string, expectedVersion: string, details: DiscontinuationNoticeDetails | null) {
    if (!writesEnabled()) {
      throw new GraphQLError('종료 안내 변경이 아직 활성화되지 않았습니다.', {
        extensions: { code: 'PRODUCT_VISIBILITY_DISABLED' },
      });
    }
    if (!validText(productId, 26) || !/^\d{1,19}:\d{1,19}$/.test(expectedVersion)) this.invalidInput();
    try {
      const state = await this.notices.change(productId, expectedVersion, details);
      if (!state) throw new Error('Missing product after discontinuation notice change');
      return this.adminView(state);
    } catch (error) {
      if (error instanceof GraphQLError) throw error;
      throw new GraphQLError('종료 안내를 저장하지 못했습니다.', {
        extensions: { code: 'DISCONTINUATION_NOTICE_WRITE_FAILED' },
      });
    }
  }

  private invalidInput(): never {
    throw new GraphQLError('공개 이름, 종료일, 공식 공지 주소를 확인해 주세요.', {
      extensions: { code: 'BAD_USER_INPUT' },
    });
  }

  private adminView({
    pauseRevision,
    productId,
    productName,
    version,
    published,
    notice,
  }: {
    pauseRevision: bigint | null;
    productId: string;
    productName: string;
    version: string;
    published: boolean;
    notice: AdminDiscontinuationNoticeDetails | null;
  }): AdminProductDiscontinuationNotice {
    const enabled = writesEnabled();
    return {
      productId,
      productName,
      version,
      published,
      notice,
      canPublish: enabled && pauseRevision !== null,
      canWithdraw: enabled && published,
    };
  }
}
