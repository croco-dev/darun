import {
  MagazineRepositoryToken,
  type MagazineRepository,
  magazineNotFound,
  magazineRevisionConflict,
} from '@darun/magazines-domain';
import { AuthRole } from '@darun/utils-apollo-server';
import { Arg, Authorized, Field, ID, Int, Mutation, ObjectType, Resolver } from 'type-graphql';
import { Inject, Service } from 'typedi';
import { MagazineParagraphReviewer, type MagazineParagraphSuggestion } from '../../adapters/MagazineParagraphReviewer';

@ObjectType('MagazineParagraphSuggestion')
class MagazineParagraphSuggestionGraph implements MagazineParagraphSuggestion {
  @Field(() => Int) start: number;
  @Field(() => String) sourceHtml: string;
  @Field(() => String) replacementHtml: string;
  @Field(() => String) original: string;
  @Field(() => String) rationale: string;
  @Field(() => String) proposed: string;
}

@ObjectType('MagazineReviewPayload')
class MagazineReviewPayload {
  @Field(() => Boolean) stale: boolean;
  @Field(() => [MagazineParagraphSuggestionGraph]) suggestions: MagazineParagraphSuggestionGraph[];
}

@Resolver()
@Service()
export class MagazineReviewResolver {
  constructor(
    @Inject(MagazineRepositoryToken) private readonly magazines: MagazineRepository,
    private readonly reviewer: MagazineParagraphReviewer
  ) {}

  @Authorized([AuthRole.Admin])
  @Mutation(() => MagazineReviewPayload)
  async reviewMagazine(
    @Arg('id', () => ID) id: string,
    @Arg('expectedRevision', () => Int) expectedRevision: number
  ): Promise<MagazineReviewPayload> {
    const saved = await this.magazines.findOneById(id);
    if (!saved) throw magazineNotFound();
    if (saved.revision !== expectedRevision) throw magazineRevisionConflict();
    const [[citations], [prerequisites]] = await Promise.all([
      this.magazines.findCitations([id]),
      this.magazines.findPrerequisites([id]),
    ]);
    if ((await this.magazines.findRevisionById(id)) !== expectedRevision) throw magazineRevisionConflict();

    let suggestions: MagazineParagraphSuggestion[];
    try {
      suggestions = await this.reviewer.review({
        title: saved.title,
        content: saved.content ?? '',
        usageRecord: saved.usageRecord,
        citations: citations.map(({ title, url }) => ({ title, url })),
        prerequisites: prerequisites.map(({ concept, title, slug }) => ({ concept, title, slug })),
      });
    } catch {
      throw new Error('매거진 AI 검토를 완료하지 못했습니다.');
    }
    return { suggestions, stale: (await this.magazines.findRevisionById(id)) !== expectedRevision };
  }
}
