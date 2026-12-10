import { isVisualGuideSlug, PostgresqlVisualGuides, VisualGuideError } from '@darun/products-datasource';
import { GetVisualScreenshots, VISUAL_QUERY_MAX_LENGTH } from '@darun/products-domain';
import {
  AdminListSort,
  adminListPageSize,
  adminListQuery,
  adminListScope,
  AuthRole,
  createAdminListConnection,
  Cursor,
  decodeAdminListCursor,
  PageInfo,
} from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Field, ID, InputType, Int, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';

@ObjectType('VisualGuideSummary')
class Summary {
  @Field(() => String)
  slug: string;

  @Field(() => String)
  title: string;

  @Field(() => String)
  introduction: string;
}

@ObjectType('VisualGuideScreenshot')
class Screenshot {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  imageUrl: string;

  @Field(() => String)
  imageAlt: string;

  @Field(() => String, { nullable: true })
  title: string | null;

  @Field(() => String)
  productName: string;
}

@ObjectType('VisualGuideItem')
class Item {
  @Field(() => String)
  reason: string;

  @Field(() => Screenshot)
  screenshot: Screenshot;
}

@ObjectType('VisualGuide')
class Detail extends Summary {
  @Field(() => [Item])
  items: Item[];
}

@ObjectType('VisualGuidePage')
class GuidePage {
  @Field(() => [Summary])
  nodes: Summary[];

  @Field(() => String, { nullable: true })
  next: string | null;
}

@ObjectType('AdminVisualGuideSummary')
class AdminSummary extends Summary {
  @Field(() => Boolean)
  published: boolean;

  @Field(() => Int)
  revision: number;

  @Field(() => Date, {
    description: '자료집을 처음 저장한 시각. 시각 기록을 시작하기 전에 만든 자료집은 기록을 시작한 시각입니다.',
  })
  createdAt: Date;

  @Field(() => Date, { description: '제목·소개·화면 구성이나 공개 상태를 마지막으로 저장한 시각.' })
  updatedAt: Date;
}

@ObjectType('AdminVisualGuideEdge')
class AdminEdge {
  @Field(() => String)
  cursor: string;

  @Field(() => AdminSummary)
  node: AdminSummary;
}

@ObjectType('AdminVisualGuideConnection')
class AdminConnection {
  @Field(() => Int, { description: '검색어와 공개 상태 필터를 적용한 전체 자료집 수.' })
  totalCount: number;

  @Field(() => PageInfo)
  pageInfo: PageInfo;

  @Field(() => [AdminEdge])
  edges: AdminEdge[];
}

@ObjectType('AdminVisualGuideScreenshot')
class AdminScreenshot extends Screenshot {
  @Field(() => Int)
  imageRevision: number;
}

@ObjectType('AdminVisualGuideItem')
class AdminItem {
  @Field(() => ID)
  screenshotId: string;

  @Field(() => Int)
  imageRevision: number;

  @Field(() => String)
  reason: string;

  @Field(() => AdminScreenshot, { nullable: true })
  screenshot: AdminScreenshot | null;
}

@ObjectType('AdminVisualGuide')
class AdminDetail extends AdminSummary {
  @Field(() => [AdminItem])
  items: AdminItem[];
}

@ObjectType('AdminVisualGuidePage')
class AdminPage {
  @Field(() => [AdminSummary])
  nodes: AdminSummary[];

  @Field(() => String, { nullable: true })
  next: string | null;
}

@ObjectType('AdminVisualGuideScreenshotPage')
class AdminScreenshotPage {
  @Field(() => [AdminScreenshot])
  nodes: AdminScreenshot[];

  @Field(() => String, { nullable: true })
  next: string | null;
}

@InputType('VisualGuideItemInput')
class ItemInput {
  @Field(() => ID)
  screenshotId: string;

  @Field(() => Int)
  imageRevision: number;

  @Field(() => String)
  reason: string;
}

@InputType('VisualGuideDraftInput')
class DraftInput {
  @Field(() => String)
  slug: string;

  @Field(() => String)
  title: string;

  @Field(() => String)
  introduction: string;

  @Field(() => Int)
  expectedRevision: number;

  @Field(() => [ItemInput])
  items: ItemInput[];
}

function badInput(message: string) {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function throwGuideError(error: unknown): never {
  if (error instanceof VisualGuideError) {
    throw new GraphQLError(error.message, { extensions: { code: error.code } });
  }
  throw error;
}

function checkAfter(after: string | null) {
  if (after !== null && !isVisualGuideSlug(after)) throw badInput('자료집 페이지 주소가 올바르지 않습니다.');
}

@Resolver()
@Service()
export class VisualGuidesResolver {
  constructor(
    private readonly guides: PostgresqlVisualGuides,
    private readonly screenshots: GetVisualScreenshots
  ) {}

  @Query(() => GuidePage, { name: 'visualGuides' })
  list(@Arg('after', () => String, { nullable: true }) after?: string | null): Promise<GuidePage> {
    checkAfter(after ?? null);
    return this.guides.listPublic(after ?? null);
  }

  @Query(() => Detail, { name: 'visualGuide', nullable: true })
  async read(@Arg('slug', () => String) slug: string): Promise<Detail | null> {
    return isVisualGuideSlug(slug) ? this.guides.readPublic(slug) : null;
  }

  @Authorized([AuthRole.Admin])
  @Query(() => AdminPage, { name: 'adminVisualGuides' })
  listAdmin(@Arg('after', () => String, { nullable: true }) after?: string | null): Promise<AdminPage> {
    checkAfter(after ?? null);
    return this.guides.listAdmin(after ?? null);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => AdminConnection, {
    name: 'adminVisualGuideSummaries',
    description:
      '관리자 화면 자료집 목록. 비공개 자료집을 포함합니다. 같은 시각이면 주소 내림차순으로 이어집니다. `totalCount`는 검색어와 공개 상태 필터를 적용한 전체 건수이고, 앞으로만 넘기는 목록이라 `hasPreviousPage`는 항상 false입니다. cursor는 같은 검색어·필터·정렬에서만 쓸 수 있습니다.',
  })
  async listAdminPage(
    @Arg('first', () => Int, { nullable: true, description: '한 번에 가져올 개수. 기본 50, 최대 100.' })
    first?: number,
    @Arg('after', () => String, { nullable: true, description: '이전 응답의 `pageInfo.endCursor`.' })
    after?: string,
    @Arg('query', () => String, {
      nullable: true,
      description: '제목 또는 주소 부분 일치 검색어. 앞뒤 공백을 지우고, 비어 있으면 검색하지 않습니다. 최대 100자.',
    })
    query?: string,
    @Arg('published', () => Boolean, {
      nullable: true,
      description: 'true면 공개, false면 비공개 자료집만. 없으면 모두.',
    })
    published?: boolean,
    @Arg('sort', () => AdminListSort, { defaultValue: AdminListSort.NEWEST })
    sort: AdminListSort = AdminListSort.NEWEST
  ): Promise<AdminConnection> {
    const filters = { query: adminListQuery(query), published: published ?? undefined, sort };
    const scope = adminListScope('adminVisualGuideSummaries', filters);
    const page = await this.guides.listAdminPage({
      ...filters,
      first: adminListPageSize(first),
      after: decodeAdminListCursor(scope, after),
    });
    return createAdminListConnection(scope, page);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => AdminDetail, { name: 'adminVisualGuide', nullable: true })
  async readAdmin(@Arg('slug', () => String) slug: string): Promise<AdminDetail | null> {
    return isVisualGuideSlug(slug) ? this.guides.readAdmin(slug) : null;
  }

  @Authorized([AuthRole.Admin])
  @Query(() => AdminScreenshotPage, { name: 'adminVisualGuideScreenshots' })
  async search(
    @Arg('query', () => String) query: string,
    @Arg('after', () => String, { nullable: true }) after?: string | null
  ): Promise<AdminScreenshotPage> {
    if (query.trim().length > VISUAL_QUERY_MAX_LENGTH) {
      throw badInput(`화면 검색어는 ${VISUAL_QUERY_MAX_LENGTH}자 이하로 입력해 주세요.`);
    }
    if (query.includes('\0')) throw badInput('화면 검색어를 확인해 주세요.');
    let afterId: string | undefined;
    if (after != null) {
      if (after.length > 512) throw badInput('화면 검색 페이지 주소가 올바르지 않습니다.');
      try {
        afterId = Cursor.decode(after, ['id']).id;
      } catch {
        throw badInput('화면 검색 페이지 주소가 올바르지 않습니다.');
      }
      if (!afterId || !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(afterId)) {
        throw badInput('화면 검색 페이지 주소가 올바르지 않습니다.');
      }
    }
    const { screenshots, hasNextPage } = await this.screenshots.executeLatestPage({
      query,
      first: 12,
      afterId,
    });
    const last = screenshots[screenshots.length - 1];
    return {
      nodes: screenshots.map(screenshot => ({ ...screenshot, title: screenshot.title ?? null })),
      next: hasNextPage && last ? Cursor.encode(last, ['id']) : null,
    };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Int, { name: 'saveVisualGuide' })
  async save(
    @Arg('draft', () => DraftInput) draft: DraftInput,
    @Arg('publish', () => Boolean) publish: boolean
  ): Promise<number> {
    try {
      return await this.guides.save(draft, publish);
    } catch (error) {
      throwGuideError(error);
    }
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Int, { name: 'unpublishVisualGuide' })
  async unpublish(
    @Arg('slug', () => String) slug: string,
    @Arg('expectedRevision', () => Int) expectedRevision: number
  ): Promise<number> {
    try {
      return await this.guides.unpublish(slug, expectedRevision);
    } catch (error) {
      throwGuideError(error);
    }
  }
}
