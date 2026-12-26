import { magazineInvalidArgs } from '@darun/magazines-domain';
import { AuthRole, type GraphQLContext } from '@darun/utils-apollo-server';
import { Arg, Authorized, Ctx, Field, ID, InputType, Int, Mutation, ObjectType, Query, Resolver } from 'type-graphql';
import { Service } from 'typedi';
import { createHmac } from 'node:crypto';
import { PostgresqlMagazineQuestions } from '../../adapters/PostgresqlMagazineQuestions';

@InputType('SubmitMagazineQuestionInput')
class SubmitMagazineQuestionInput {
  @Field(() => ID) magazineId: string;
  @Field(() => String) requestId: string;
  @Field(() => String) question: string;
}
@InputType('ReviewMagazineQuestionInput')
class ReviewMagazineQuestionInput {
  @Field(() => ID) id: string;
  @Field(() => Int) expectedRevision: number;
  @Field(() => String, { nullable: true }) publicQuestion?: string | null;
  @Field(() => String, { nullable: true }) answerSlug?: string | null;
}
@ObjectType('AdminMagazineQuestion')
class AdminMagazineQuestion {
  @Field(() => ID) id: string;
  @Field(() => Int) revision: number;
  @Field(() => String) question: string;
  @Field(() => String, { nullable: true }) publicQuestion: string | null;
  @Field(() => String, { nullable: true }) answerSlug: string | null;
}
@ObjectType('AdminMagazineQuestionPage')
class AdminMagazineQuestionPage {
  @Field(() => [AdminMagazineQuestion]) items: AdminMagazineQuestion[];
  @Field(() => Boolean) hasMore: boolean;
}
@ObjectType('MagazineAnswer')
class MagazineAnswer {
  @Field(() => String) question: string;
  @Field(() => String) title: string;
  @Field(() => String) slug: string;
}

@Resolver()
@Service()
export class MagazineQuestionsResolver {
  constructor(private readonly questions: PostgresqlMagazineQuestions) {}

  @Mutation(() => Boolean)
  submitMagazineQuestion(
    @Arg('input', () => SubmitMagazineQuestionInput) input: SubmitMagazineQuestionInput,
    @Ctx() context: GraphQLContext & { questionViewer?: string }
  ) {
    const question = input.question.trim();
    const sender = context.questionViewer ?? context.clientIp;
    if (
      !question ||
      question.length > 300 ||
      question.includes('\0') ||
      !sender ||
      !/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(input.requestId)
    )
      throw magazineInvalidArgs('질문을 확인해 주세요.');
    const salt = process.env.VOTE_IP_SALT;
    if (!salt) throw new Error('Missing required env: VOTE_IP_SALT');
    const senderHash = createHmac('sha256', salt).update(`magazine-question:${sender}`).digest('hex');
    return this.questions.submit(input.magazineId, input.requestId, question, senderHash);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => AdminMagazineQuestionPage)
  async adminMagazineQuestions(
    @Arg('magazineId', () => ID) magazineId: string,
    @Arg('before', () => ID, { nullable: true }) before?: string
  ) {
    const rows = await this.questions.list(magazineId, before);
    return { items: rows.slice(0, 20), hasMore: rows.length > 20 };
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean)
  reviewMagazineQuestion(@Arg('input', () => ReviewMagazineQuestionInput) input: ReviewMagazineQuestionInput) {
    const publicQuestion = input.publicQuestion?.trim();
    const answerSlug = input.answerSlug?.trim();
    const unlinks = input.answerSlug === null;
    const clearsQuestion = unlinks && input.publicQuestion === null;
    if (
      (!clearsQuestion && (!publicQuestion || publicQuestion.length > 300)) ||
      (!unlinks && (!answerSlug || answerSlug.length > 150))
    )
      throw magazineInvalidArgs('공개할 질문과 답변 글을 확인해 주세요.');
    return this.questions.review(input.id, input.expectedRevision, publicQuestion ?? null, answerSlug ?? null);
  }

  @Query(() => [MagazineAnswer])
  magazineAnswers(@Arg('magazineId', () => ID) magazineId: string) {
    return this.questions.answers(magazineId);
  }
}
