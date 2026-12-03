import { PostgresqlProductContentHistory } from '@darun/products-datasource';
import { Product } from '@darun/products-feature/server';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import {
  Arg,
  Authorized,
  Ctx,
  Field,
  ID,
  InputType,
  Mutation,
  ObjectType,
  Query,
  Resolver,
  registerEnumType,
} from 'type-graphql';
import { Service } from 'typedi';
import type { GraphQLContext } from '../../functions/context';

const MAX_REVISION = BigInt('9223372036854775807');
const ChangeReason = { MANUAL: 'MANUAL', CANDIDATE: 'CANDIDATE', RESTORE: 'RESTORE' } as const;
registerEnumType(ChangeReason, { name: 'AdminProductContentChangeReason' });

@ObjectType('AdminProductContentSnapshot')
class ContentSnapshot {
  @Field(() => String)
  revision: string;

  @Field(() => String)
  name: string;

  @Field(() => String)
  summary: string;

  @Field(() => String, { nullable: true })
  description: string | null;
}

@ObjectType('AdminProductContentHistoryEntry')
class HistoryEntry {
  @Field(() => String)
  revision: string;

  @Field(() => String)
  previousRevision: string;

  @Field(() => ChangeReason)
  reason: keyof typeof ChangeReason;

  @Field(() => ID, { nullable: true })
  editorId: string | null;

  @Field(() => Date)
  changedAt: Date;
}

@ObjectType('AdminProductContentHistoryPage')
class HistoryPage {
  @Field(() => ID)
  productId: string;

  @Field(() => [HistoryEntry])
  entries: HistoryEntry[];

  @Field(() => String, { nullable: true })
  nextBefore?: string;
}

@InputType('RestoreAdminProductContentInput')
class RestoreContentInput {
  @Field(() => ID)
  productId: string;

  @Field(() => String)
  expectedRevision: string;

  @Field(() => String)
  sourceRevision: string;

  @Field(() => Boolean)
  restoreBefore: boolean;
}

function revision(value: string): bigint {
  if (!/^(0|[1-9][0-9]{0,18})$/.test(value) || BigInt(value) > MAX_REVISION) {
    throw new GraphQLError('유효한 상품 콘텐츠 버전을 입력해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
  }
  return BigInt(value);
}

function validateProductId(productId: string) {
  if (!productId || productId.length > 26 || productId.includes('\0')) {
    throw new GraphQLError('유효한 상품을 선택해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
  }
}

function unrestorableSnapshot() {
  return new GraphQLError('현재 공개 사용 조건을 보존할 수 없는 본문입니다. 다른 버전을 선택해 주세요.', {
    extensions: { code: 'PRODUCT_CONTENT_HISTORY_UNRESTORABLE' },
  });
}

@Resolver()
@Service()
export class AdminProductContentHistoryResolver {
  constructor(private readonly history: PostgresqlProductContentHistory) {}

  @Authorized([AuthRole.Admin])
  @Query(() => HistoryPage, { name: 'adminProductContentHistory', nullable: true })
  async getHistory(
    @Arg('slug', () => String) slug: string,
    @Arg('before', () => String, { nullable: true }) before?: string | null
  ): Promise<HistoryPage | null> {
    const page = await this.history.page(slug, before == null ? undefined : revision(before));
    if (!page) return null;
    return {
      ...page,
      entries: page.entries.map(entry => ({
        ...entry,
        revision: entry.revision.toString(),
        previousRevision: entry.previousRevision.toString(),
      })),
      nextBefore: page.nextBefore?.toString(),
    };
  }

  @Authorized([AuthRole.Admin])
  @Query(() => ContentSnapshot, { name: 'adminProductContentSnapshot', nullable: true })
  async getSnapshot(
    @Arg('productId', () => ID) productId: string,
    @Arg('sourceRevision', () => String, { nullable: true }) sourceRevision?: string | null,
    @Arg('before', () => Boolean, { defaultValue: false }) before = false
  ): Promise<ContentSnapshot | null> {
    validateProductId(productId);
    const snapshot = await this.history.snapshot(
      productId,
      sourceRevision == null ? undefined : revision(sourceRevision),
      before
    );
    return snapshot && { ...snapshot, revision: snapshot.revision.toString() };
  }

  @Authorized([AuthRole.Admin])
  @Query(() => ContentSnapshot, { name: 'adminProductContentRestorePreview', nullable: true })
  async preview(
    @Arg('productId', () => ID) productId: string,
    @Arg('sourceRevision', () => String) sourceRevision: string,
    @Arg('before', () => Boolean) before: boolean
  ): Promise<ContentSnapshot | null> {
    validateProductId(productId);
    const result = await this.history.preview(productId, revision(sourceRevision), before);
    if (!result) return null;
    if (result.status === 'unrestorable') throw unrestorableSnapshot();
    const { snapshot } = result;
    return { ...snapshot, revision: snapshot.revision.toString() };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Product, { name: 'restoreAdminProductContent' })
  async restore(@Arg('input', () => RestoreContentInput) input: RestoreContentInput, @Ctx() context: GraphQLContext) {
    const editorId = await context.getUserIdOrThrow();
    validateProductId(input.productId);
    const result = await this.history.restore({
      productId: input.productId,
      restoreBefore: input.restoreBefore,
      editorId,
      expectedRevision: revision(input.expectedRevision),
      sourceRevision: revision(input.sourceRevision),
    });
    if (result.status === 'saved') return result.product;
    if (result.status === 'unrestorable') throw unrestorableSnapshot();
    if (result.status === 'conflict') {
      throw new GraphQLError('상품 소개가 변경되었습니다. 최신 내용과 복원할 내용을 다시 비교해 주세요.', {
        extensions: { code: 'PRODUCT_CONTENT_HISTORY_CONFLICT' },
      });
    }
    throw new GraphQLError('이 상품에서 선택한 변경 이력을 찾을 수 없습니다.', {
      extensions: { code: 'PRODUCT_CONTENT_HISTORY_NOT_FOUND' },
    });
  }
}
