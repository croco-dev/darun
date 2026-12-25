import { PostgresqlProductTagDictionary } from '@darun/products-datasource';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Field, ID, InputType, Int, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';

@ObjectType('AdminProductTagSearchResult')
class TagSearchResult {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  name: string;

  @Field(() => ID, { nullable: true })
  representativeId: string | null;

  @Field(() => String, { nullable: true })
  representativeName: string | null;
}

@ObjectType('AdminProductTagAlias')
class TagAlias {
  @Field(() => String)
  name: string;

  @Field(() => String)
  representativeName: string;
}

@ObjectType('AdminProductTagLinkedProduct')
class LinkedProduct {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  name: string;

  @Field(() => String)
  slug: string;
}

@ObjectType('AdminProductTagMergePreview')
class MergePreview {
  @Field(() => String)
  representativeName: string;

  @Field(() => String)
  sourceName: string;

  @Field(() => Int)
  representativeCount: number;

  @Field(() => Int)
  sourceCount: number;

  @Field(() => Int)
  overlapCount: number;

  @Field(() => [ID])
  overlappingProductIds: string[];

  @Field(() => [String])
  aliases: string[];

  @Field(() => [LinkedProduct])
  representativeProducts: LinkedProduct[];

  @Field(() => [LinkedProduct])
  sourceProducts: LinkedProduct[];

  @Field(() => String, { nullable: true })
  previewKey: string | null;
}

@InputType('AdminProductTagMergePair')
class MergePair {
  @Field(() => ID)
  representativeId: string;

  @Field(() => ID)
  sourceId: string;
}

function validateText(value: string, max: number) {
  if (Array.from(value).length > max || value.includes('\0')) {
    throw new GraphQLError('태그 검색 또는 통합 입력을 확인해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
  }
}

function validatePair({ representativeId, sourceId }: MergePair) {
  validateText(representativeId, 26);
  validateText(sourceId, 26);
}

@Resolver()
@Service()
export class AdminProductTagsResolver {
  constructor(private readonly tags: PostgresqlProductTagDictionary) {}

  @Authorized([AuthRole.Admin])
  @Query(() => [TagSearchResult], { name: 'adminProductTagSearch' })
  async search(@Arg('query', () => String) query: string): Promise<TagSearchResult[]> {
    validateText(query, 100);
    return this.tags.search(query.normalize('NFC').trim());
  }

  @Authorized([AuthRole.Admin])
  @Query(() => [TagAlias], { name: 'adminProductTagAliases' })
  async aliases(@Arg('names', () => [String]) names: string[]): Promise<TagAlias[]> {
    if (names.length > 100) {
      throw new GraphQLError('한 번에 태그 이름 100개까지 확인할 수 있습니다.', {
        extensions: { code: 'BAD_USER_INPUT' },
      });
    }
    for (const name of names) validateText(name, 100);
    return this.tags.findAliases(names);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => MergePreview, { name: 'adminProductTagMergePreview' })
  async preview(@Arg('pair', () => MergePair) pair: MergePair): Promise<MergePreview> {
    validatePair(pair);
    return this.tags.preview(pair.representativeId, pair.sourceId);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Int, { name: 'mergeAdminProductTags' })
  async merge(@Arg('pair', () => MergePair) pair: MergePair, @Arg('previewKey', () => String) previewKey: string) {
    validatePair(pair);
    if (!/^[0-9a-f]{64}$/.test(previewKey)) {
      throw new GraphQLError('통합 내용을 먼저 확인해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
    }
    return this.tags.merge(pair.representativeId, pair.sourceId, previewKey);
  }
}
