import { GetPublishedProduct } from '@darun/products-domain';
import {
  activeSearchSynonymSnapshot,
  changeSearchSynonymDictionary,
  SearchProduct,
  type SearchSynonymChange,
  SearchSynonymDictionaryError,
  type SearchSynonymDictionaryRepository,
  SearchSynonymDictionaryRepositoryToken,
  type SearchSynonymSnapshot,
} from '@darun/search-domain';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Field, ID, InputType, Int, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Inject, Service } from 'typedi';
import { randomUUID } from 'node:crypto';

@ObjectType('AdminSearchSynonymGroup')
class Group {
  @Field(() => ID)
  id: string;

  @Field(() => Int)
  version: number;

  @Field(() => [String])
  terms: string[];

  @Field(() => [String], { nullable: true })
  previousTerms: string[] | null;
}

@ObjectType('AdminSearchSynonymDictionary')
class Dictionary {
  @Field(() => Int)
  revision: number;

  @Field(() => [Group])
  groups: Group[];
}

@InputType('SaveAdminSearchSynonymGroupInput')
class Draft {
  @Field(() => ID, { nullable: true })
  id?: string | null;

  @Field(() => Int, { nullable: true })
  expectedVersion?: number | null;

  @Field(() => [String])
  terms: string[];
}

@ObjectType('AdminSearchSynonymPreviewProduct')
class PreviewProduct {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  slug: string;

  @Field(() => String)
  name: string;
}

@ObjectType('AdminSearchSynonymPreviewResult')
class PreviewResult {
  @Field(() => String)
  expandedQuery: string;

  @Field(() => [PreviewProduct])
  products: PreviewProduct[];
}

@ObjectType('AdminSearchSynonymPreviewComparison')
class PreviewComparison {
  @Field(() => String)
  query: string;

  @Field(() => PreviewResult)
  current: PreviewResult;

  @Field(() => PreviewResult)
  proposed: PreviewResult;
}

@ObjectType('AdminSearchSynonymPreview')
class Preview {
  @Field(() => Int)
  baseRevision: number;

  @Field(() => [PreviewComparison])
  comparisons: PreviewComparison[];
}

function draftChange({ id, expectedVersion, terms }: Draft): SearchSynonymChange {
  if (id == null && expectedVersion == null) return { kind: 'create', id: randomUUID(), terms };
  if (!id || expectedVersion == null) {
    throw new SearchSynonymDictionaryError('편집하려면 그룹과 버전이 필요합니다.', 'BAD_USER_INPUT');
  }
  return { kind: 'edit', id, expectedVersion, terms };
}

function rethrow(error: unknown): never {
  if (error instanceof SearchSynonymDictionaryError) {
    throw new GraphQLError(error.message, { extensions: { code: error.code } });
  }
  throw error;
}

@Resolver()
@Service()
export class AdminSearchSynonymsResolver {
  constructor(
    @Inject(SearchSynonymDictionaryRepositoryToken)
    private readonly dictionary: SearchSynonymDictionaryRepository,
    private readonly search: SearchProduct,
    private readonly getPublishedProduct: GetPublishedProduct
  ) {}

  @Authorized([AuthRole.Admin])
  @Query(() => Dictionary, { name: 'adminSearchSynonymDictionary' })
  read(): Promise<Dictionary> {
    return this.dictionary.read();
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Dictionary, { name: 'saveAdminSearchSynonymGroup' })
  async save(@Arg('draft', () => Draft) draft: Draft): Promise<Dictionary> {
    try {
      return await this.update(draftChange(draft));
    } catch (error) {
      rethrow(error);
    }
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Dictionary, { name: 'deleteAdminSearchSynonymGroup' })
  delete(
    @Arg('id', () => ID) id: string,
    @Arg('expectedVersion', () => Int) expectedVersion: number
  ): Promise<Dictionary> {
    return this.update({ kind: 'delete', id, expectedVersion });
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Dictionary, { name: 'restoreAdminSearchSynonymGroup' })
  restore(
    @Arg('id', () => ID) id: string,
    @Arg('expectedVersion', () => Int) expectedVersion: number
  ): Promise<Dictionary> {
    return this.update({ kind: 'restore', id, expectedVersion });
  }

  @Authorized([AuthRole.Admin])
  @Query(() => Preview, { name: 'adminSearchSynonymPreview' })
  async preview(
    @Arg('draft', () => Draft) draft: Draft,
    @Arg('queries', () => [String]) queries: string[]
  ): Promise<Preview> {
    if (
      !queries.length ||
      queries.length > 5 ||
      queries.some(query => !query.trim() || Array.from(query.trim()).length > 200)
    ) {
      throw new GraphQLError('검색어는 1~5개, 각각 200자 이하여야 합니다.', { extensions: { code: 'BAD_USER_INPUT' } });
    }

    try {
      const current = await this.dictionary.read();
      const savedSnapshot = activeSearchSynonymSnapshot(current);
      const draftSnapshot = activeSearchSynonymSnapshot(changeSearchSynonymDictionary(current, draftChange(draft)));
      const comparisons: PreviewComparison[] = [];
      for (const input of queries) {
        const query = input.trim();
        const [saved, proposed] = await Promise.all([
          this.previewResult(query, savedSnapshot),
          this.previewResult(query, draftSnapshot),
        ]);
        comparisons.push({ query, current: saved, proposed });
      }
      return { baseRevision: current.revision, comparisons };
    } catch (error) {
      rethrow(error);
    }
  }

  private async update(change: SearchSynonymChange): Promise<Dictionary> {
    try {
      return await this.dictionary.update(current => changeSearchSynonymDictionary(current, change));
    } catch (error) {
      rethrow(error);
    }
  }

  private async previewResult(query: string, dictionary: SearchSynonymSnapshot): Promise<PreviewResult> {
    const { expandedQuery, products } = await this.search.searchWithDictionary({ query }, dictionary);
    if (!products.length) return { expandedQuery, products: [] };

    const published = await this.getPublishedProduct.execute({ ids: products.map(product => product.id) });
    return {
      expandedQuery,
      products: published.flatMap(product =>
        product ? [{ id: product.id, slug: product.slug, name: product.name }] : []
      ),
    };
  }
}
