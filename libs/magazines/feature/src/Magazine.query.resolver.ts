import { GetProfile, type Profile } from '@darun/accounts-domain';
import {
  GetAdminMagazinePage,
  GetMagazine,
  GetMagazineList,
  GetPublishedMagazine,
  GetPublishedMagazineList,
  magazineInvalidCursor,
  type PublishedMagazineCursor,
} from '@darun/magazines-domain';
import {
  adminListPageSize,
  adminListQuery,
  adminListScope,
  AuthRole,
  createAdminListConnection,
  Cursor,
  decodeAdminListCursor,
  selectsFieldPath,
  type GraphQLContext,
} from '@darun/utils-apollo-server';
import DataLoader from 'dataloader';
import type { GraphQLResolveInfo } from 'graphql';
import { Arg, Authorized, Ctx, FieldResolver, ID, Info, Int, Query, Resolver, Root } from 'type-graphql';
import { Inject, Service } from 'typedi';
import { createHash } from 'node:crypto';
import { Author } from './graphs/Author';
import { Magazine } from './graphs/Magazine';
import { AdminMagazineStatusGraph, MagazineConnection } from './graphs/MagazineConnection';
import { MagazinePagination } from './graphs/MagazinePagination';
import {
  MagazineCitation,
  MagazinePrerequisite,
  MagazineReading,
  MagazineSeriesSettings,
} from './graphs/MagazineReading';
import { PublishedMagazineConnection } from './graphs/PublishedMagazineConnection';

function decodePublishedCursor(cursor: string, expectedKind: string): PublishedMagazineCursor {
  try {
    const { kind, publishedAt, id } = Cursor.decode(cursor, ['kind', 'publishedAt', 'id'] as const);
    if (kind !== expectedKind) throw magazineInvalidCursor();
    return { publishedAt, id };
  } catch (error) {
    if (error instanceof Error && error.message === 'pagination/invalid-cursor') throw magazineInvalidCursor();
    throw error;
  }
}

@Resolver(() => Magazine)
@Service()
export class MagazineQueryResolver {
  constructor(
    private readonly getPublishedMagazineUseCase: GetPublishedMagazine,
    private readonly getMagazineUseCase: GetMagazine,
    private readonly getProfileUseCase: GetProfile,
    private readonly getMagazineListUseCase: GetMagazineList,
    private readonly getPublishedMagazineListUseCase: GetPublishedMagazineList
  ) {}

  @Inject(() => GetAdminMagazinePage)
  private readonly getAdminMagazinePageUseCase!: GetAdminMagazinePage;

  private readonly requestLoaders = new WeakMap<
    GraphQLContext,
    {
      citations: DataLoader<string, MagazineCitation[]>;
      prerequisites: DataLoader<string, MagazinePrerequisite[]>;
      content: DataLoader<string, string | null>;
      author: DataLoader<string, Profile | null>;
    }
  >();

  private loaders(context: GraphQLContext) {
    let loaders = this.requestLoaders.get(context);
    if (!loaders) {
      loaders = {
        citations: new DataLoader(ids => this.getPublishedMagazineUseCase.citations(ids), {
          maxBatchSize: 100,
          cache: false,
        }),
        prerequisites: new DataLoader(ids => this.getPublishedMagazineUseCase.prerequisites(ids), {
          maxBatchSize: 100,
          cache: false,
        }),
        content: new DataLoader(ids => this.getPublishedMagazineUseCase.contents(ids), { maxBatchSize: 100 }),
        author: new DataLoader(ids => this.getProfileUseCase.executeMany(ids), { maxBatchSize: 100 }),
      };
      this.requestLoaders.set(context, loaders);
    }
    return loaders;
  }

  @Query(() => [Magazine])
  public searchMagazineTitles(@Arg('query', () => String) query: string) {
    return this.getPublishedMagazineListUseCase.searchTitles(query);
  }

  @Query(() => PublishedMagazineConnection)
  public async publishedMagazines(
    @Arg('first', () => Int, { nullable: true }) first?: number,
    @Arg('after', () => String, { nullable: true }) after?: string,
    @Arg('featuredProductId', () => ID, { nullable: true }) featuredProductId?: string | null,
    @Arg('authorId', () => ID, { nullable: true }) authorId?: string | null,
    @Arg('changedOnly', () => Boolean, { nullable: true }) changedOnly?: boolean | null,
    @Arg('usageOnly', () => Boolean, { nullable: true }) usageOnly?: boolean | null
  ): Promise<PublishedMagazineConnection> {
    const kind = usageOnly
      ? `usage-magazines:${createHash('sha256')
          .update(JSON.stringify([authorId ?? null, featuredProductId ?? null, Boolean(changedOnly)]))
          .digest('hex')}`
      : changedOnly
        ? `changed-magazines:${createHash('sha256')
            .update(JSON.stringify([authorId ?? null, featuredProductId ?? null]))
            .digest('hex')}`
        : authorId != null
          ? `published-magazines-by-author:${createHash('sha256')
              .update(JSON.stringify([authorId, featuredProductId ?? null]))
              .digest('hex')}`
          : featuredProductId == null
            ? 'published-magazines'
            : `published-magazines:${featuredProductId}`;
    const position = after == null ? undefined : decodePublishedCursor(after, kind);
    const page = await this.getPublishedMagazineListUseCase.execute({
      first: first ?? 24,
      after: position,
      featuredProductId: featuredProductId ?? undefined,
      ...(changedOnly && { changedOnly }),
      ...(usageOnly && { usageOnly }),
      ...(authorId != null && { authorId }),
    });
    const edges = page.items.map(({ magazine, position }) => ({
      node: magazine,
      cursor: Cursor.encode({ kind, ...position }, ['kind', 'publishedAt', 'id']),
    }));
    return {
      edges,
      pageInfo: {
        hasNextPage: page.hasNextPage,
        hasPreviousPage: after != null,
        startCursor: edges[0]?.cursor,
        endCursor: edges[edges.length - 1]?.cursor,
      },
    };
  }

  @FieldResolver(() => String, { nullable: true })
  public content(@Root() magazine: Magazine, @Ctx() context: GraphQLContext): Promise<string | null> | string | null {
    if (Object.prototype.hasOwnProperty.call(magazine, 'content')) return magazine.content ?? null;
    return this.loaders(context).content.load(magazine.id);
  }

  @Query(() => Magazine, { nullable: true })
  public magazine(@Arg('id', () => ID) id: string) {
    return this.getPublishedMagazineUseCase.execute({ id });
  }

  @Query(() => Magazine, { nullable: true })
  public magazineBySlug(@Arg('slug', () => String) slug: string) {
    return this.getPublishedMagazineUseCase.execute({ slug });
  }

  @Query(() => MagazineReading, { nullable: true })
  public magazineReading(@Arg('slug', () => String) slug: string) {
    return this.getPublishedMagazineUseCase.reading(slug);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => Magazine, { nullable: true })
  public tempMagazineBySlug(@Arg('slug', () => String) slug: string) {
    return this.getMagazineUseCase.execute({ slug });
  }

  @Authorized([AuthRole.Admin])
  @Query(() => MagazineConnection, {
    description:
      '관리자 매거진 목록. 최근 작성순이며 초안을 포함합니다. `totalCount`는 검색어와 상태 필터를 적용한 전체 건수이고, 앞으로만 넘기는 목록이라 `hasPreviousPage`는 항상 false입니다. 본문 `content`는 요청했을 때만 읽습니다. cursor는 같은 검색어·필터에서만 쓸 수 있습니다.',
  })
  public async adminMagazines(
    @Info() info: GraphQLResolveInfo,
    @Arg('first', () => Int, { nullable: true, description: '한 번에 가져올 개수. 기본 50, 최대 100.' })
    first?: number,
    @Arg('after', () => String, { nullable: true, description: '이전 응답의 `pageInfo.endCursor`.' })
    after?: string,
    @Arg('query', () => String, {
      nullable: true,
      description: '제목 부분 일치 검색어. 앞뒤 공백을 지우고, 비어 있으면 검색하지 않습니다. 최대 100자.',
    })
    query?: string,
    @Arg('status', () => AdminMagazineStatusGraph, { nullable: true, description: '없으면 모든 상태를 조회합니다.' })
    status?: AdminMagazineStatusGraph
  ): Promise<MagazineConnection> {
    const filters = { query: adminListQuery(query), status: status ?? undefined };
    const scope = adminListScope('adminMagazines', filters);
    const page = await this.getAdminMagazinePageUseCase.execute({
      ...filters,
      first: adminListPageSize(first),
      after: decodeAdminListCursor(scope, after),
      includeContent: selectsFieldPath(info, ['edges', 'node', 'content']),
    });
    return createAdminListConnection(scope, page);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => MagazinePagination)
  public async tempAllMagazines(
    @Arg('page', () => Int) page: number,
    @Info() info: GraphQLResolveInfo
  ): Promise<MagazinePagination> {
    const limit = 50;
    const { data, total } = await this.getMagazineListUseCase.execute({
      page,
      limit,
      includeContent: selectsFieldPath(info, ['magazines', 'content']),
    });

    return {
      totalCount: total,
      totalPages: Math.ceil(total / limit),
      magazines: data,
    };
  }

  @Authorized([AuthRole.Admin])
  @FieldResolver(() => MagazineSeriesSettings, { nullable: true })
  public seriesSettings(@Root() magazine: Magazine): MagazineSeriesSettings {
    return { name: magazine.seriesName ?? null, position: magazine.seriesPosition ?? null };
  }

  @FieldResolver(() => [MagazineCitation], { nullable: true })
  public citations(@Root() magazine: Magazine, @Ctx() context: GraphQLContext) {
    return this.loaders(context).citations.load(magazine.id);
  }

  @FieldResolver(() => [MagazinePrerequisite], { nullable: true })
  public prerequisites(@Root() magazine: Magazine, @Ctx() context: GraphQLContext) {
    return this.loaders(context).prerequisites.load(magazine.id);
  }
  @FieldResolver(() => Author, { nullable: true })
  public async author(@Root() magazine: Magazine, @Ctx() context: GraphQLContext): Promise<Author | null> {
    const profile = await this.loaders(context).author.load(magazine.authorId);

    return profile
      ? {
          id: profile.id,
          name: profile.displayName,
        }
      : null;
  }
}
