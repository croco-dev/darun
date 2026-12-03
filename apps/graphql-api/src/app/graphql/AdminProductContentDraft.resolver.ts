import { PostgresqlProductContentDraft } from '@darun/products-datasource';
import { Product } from '@darun/products-feature/server';
import { AuthRole } from '@darun/utils-apollo-server';
import { GraphQLError } from 'graphql';
import { Arg, Authorized, Ctx, Field, ID, InputType, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import type { GraphQLContext } from '../../functions/context';

@ObjectType('AdminProductEditableContent')
class EditableContent {
  @Field(() => String)
  name: string;

  @Field(() => String)
  summary: string;

  @Field(() => String, { nullable: true })
  description: string | null;

  @Field(() => String)
  usageConditionsHtml: string;
}

@ObjectType('AdminProductContentDraft')
class ContentDraft extends EditableContent {
  @Field(() => String)
  baseRevision: string;

  @Field(() => ID)
  draftVersion: string;

  @Field(() => ID)
  editorId: string;

  @Field(() => Date)
  updatedAt: Date;

  @Field(() => Boolean)
  usageConditionsChanged: boolean;
}

@ObjectType('AdminProductContentDraftState')
class DraftState {
  @Field(() => ID)
  productId: string;

  @Field(() => Boolean)
  enabled: boolean;

  @Field(() => String)
  revision: string;

  @Field(() => EditableContent)
  current: EditableContent;

  @Field(() => ContentDraft, { nullable: true })
  draft: ContentDraft | null;
}

@InputType('AdminProductContentDraftTargetInput')
class DraftTargetInput {
  @Field(() => ID)
  productId: string;

  @Field(() => ID, { nullable: true })
  expectedDraftVersion?: string | null;
}

@InputType('AdminProductContentDraftRevisionInput')
class DraftRevisionInput extends DraftTargetInput {
  @Field(() => String)
  expectedRevision: string;
}

@InputType('SaveAdminProductContentDraftInput')
class SaveDraftInput extends DraftRevisionInput {
  @Field(() => String)
  name: string;

  @Field(() => String)
  summary: string;

  @Field(() => String, { nullable: true })
  description?: string | null;
}

@InputType('ImportAdminProductContentCandidateInput')
class ImportCandidateInput extends DraftRevisionInput {
  @Field(() => ID)
  jobId: string;
}

function target(input: DraftTargetInput) {
  const { productId, expectedDraftVersion = null } = input;
  if (
    !productId ||
    productId.length > 26 ||
    productId.includes('\0') ||
    (expectedDraftVersion !== null && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(expectedDraftVersion))
  ) {
    throw new GraphQLError('유효한 상품과 수정본을 선택해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
  }
  return { productId, expectedDraftVersion };
}

function revision(input: DraftRevisionInput) {
  if (
    !/^(0|[1-9][0-9]{0,18})$/.test(input.expectedRevision) ||
    BigInt(input.expectedRevision) > BigInt('9223372036854775807')
  ) {
    throw new GraphQLError('유효한 상품 콘텐츠 버전을 입력해 주세요.', { extensions: { code: 'BAD_USER_INPUT' } });
  }
  return { ...target(input), expectedRevision: BigInt(input.expectedRevision) };
}

function toDraft(draft: Awaited<ReturnType<PostgresqlProductContentDraft['save']>>): ContentDraft {
  return { ...draft, baseRevision: draft.baseRevision.toString() };
}

@Resolver()
@Service()
export class AdminProductContentDraftResolver {
  constructor(private readonly drafts: PostgresqlProductContentDraft) {}

  @Authorized([AuthRole.Admin])
  @Query(() => DraftState, { name: 'adminProductContentDraft', nullable: true })
  async read(@Arg('slug', () => String) slug: string): Promise<DraftState | null> {
    const state = await this.drafts.get(slug);
    if (!state) return null;
    return { ...state, revision: state.revision.toString(), draft: state.draft ? toDraft(state.draft) : null };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => ContentDraft, { name: 'saveAdminProductContentDraft' })
  async save(@Arg('input', () => SaveDraftInput) input: SaveDraftInput, @Ctx() context: GraphQLContext) {
    return toDraft(
      await this.drafts.save(
        { ...revision(input), editorId: await context.getUserIdOrThrow() },
        { name: input.name, summary: input.summary, description: input.description ?? null }
      )
    );
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => ContentDraft, { name: 'importAdminProductContentCandidate' })
  async importCandidate(
    @Arg('input', () => ImportCandidateInput) input: ImportCandidateInput,
    @Ctx() context: GraphQLContext
  ) {
    try {
      return toDraft(
        await this.drafts.importCandidate({
          ...revision(input),
          editorId: await context.getUserIdOrThrow(),
          jobId: input.jobId,
        })
      );
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'STALE_CANDIDATE') {
        throw new GraphQLError(error.message, { extensions: { code: 'STALE_CANDIDATE' } });
      }
      throw error;
    }
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean, { name: 'discardAdminProductContentDraft' })
  async discard(@Arg('input', () => DraftTargetInput) input: DraftTargetInput, @Ctx() context: GraphQLContext) {
    await context.getUserIdOrThrow();
    return this.drafts.discard(target(input));
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Product, { name: 'publishAdminProductContentDraft' })
  async publish(@Arg('input', () => DraftRevisionInput) input: DraftRevisionInput, @Ctx() context: GraphQLContext) {
    return this.drafts.publish({ ...revision(input), editorId: await context.getUserIdOrThrow() });
  }
}
